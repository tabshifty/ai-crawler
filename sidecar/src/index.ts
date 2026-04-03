import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { chromium, type Page } from "playwright";
import type { RpcRequest, RunStartPayload, WorkflowBranchLabel } from "./protocol.js";
import type { RunState } from "./rpcRuntime.js";
import { createRpcRuntime } from "./rpcRuntime.js";
import { buildContextAuth, buildInitScript } from "./auth.js";

const log = (data: unknown) => {
  const message = JSON.stringify(data);
  process.stdout.write(`${message}\n`);
};

const MAX_NODE_RETRIES = 2;
const MAX_TOTAL_STEPS = 2000;

const now = (): string => new Date().toISOString();

const appendLog = (
  run: RunState,
  level: "info" | "error",
  message: string,
  nodeId?: string
) => {
  run.logs.push({
    at: now(),
    level,
    message,
    nodeId
  });
};

const getStringParam = (params: Record<string, unknown>, key: string, nodeId: string): string => {
  const value = params[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Node ${nodeId} requires non-empty string param: ${key}`);
  }
  return value;
};

const getNumberParam = (params: Record<string, unknown>, key: string, nodeId: string): number => {
  const value = params[key];
  if (typeof value !== "number" || Number.isNaN(value) || value < 0) {
    throw new Error(`Node ${nodeId} requires non-negative number param: ${key}`);
  }
  return value;
};

const normalizeFileName = (name: string): string =>
  name
    .trim()
    .replace(/[<>:"/\\|?*]/g, "_")
    .replace(/\s+/g, " ")
    .slice(0, 120) || "download.bin";

const resolveUniquePath = async (targetPath: string): Promise<string> => {
  let candidate = targetPath;
  const ext = path.extname(targetPath);
  const base = ext.length > 0 ? targetPath.slice(0, -ext.length) : targetPath;
  let index = 1;

  while (true) {
    try {
      await fs.access(candidate);
      candidate = `${base} (${index})${ext}`;
      index += 1;
    } catch {
      return candidate;
    }
  }
};

const executeLoopPagination = async (
  run: RunState,
  step: RunStartPayload["plan"]["steps"][number],
  page: Page
) => {
  const nextSelector = getStringParam(step.params, "nextSelector", step.nodeId);
  const extractSelector = getStringParam(step.params, "extractSelector", step.nodeId);
  const field = getStringParam(step.params, "field", step.nodeId);
  const rawMaxPages = step.params.maxPages;
  const rawWaitMs = step.params.waitMs;
  const maxPages =
    typeof rawMaxPages === "number" && rawMaxPages > 0 ? Math.floor(rawMaxPages) : 1;
  const waitMs = typeof rawWaitMs === "number" && rawWaitMs >= 0 ? rawWaitMs : 0;

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex += 1) {
    if (run.stopRequested) {
      return;
    }

    const records = await page.$$eval(
      extractSelector,
      (elements, key) =>
        elements.map((element) => ({
          [key]: (element.textContent ?? "").trim()
        })),
      field
    );
    run.records.push(...records);
    appendLog(
      run,
      "info",
      `pagination page ${pageIndex + 1} extracted ${records.length} records`,
      step.nodeId
    );

    if (pageIndex === maxPages - 1) {
      break;
    }

    try {
      await page.click(nextSelector);
      if (waitMs > 0) {
        await page.waitForTimeout(waitMs);
      }
    } catch {
      appendLog(run, "info", "pagination stop: next page selector not clickable", step.nodeId);
      break;
    }
  }
};

const executeDownload = async (
  run: RunState,
  step: RunStartPayload["plan"]["steps"][number],
  page: Page
) => {
  const selector = getStringParam(step.params, "selector", step.nodeId);
  const baseFileName = typeof step.params.fileName === "string" ? step.params.fileName : "";
  const downloadsDir = path.join(os.homedir(), "Downloads");
  await fs.mkdir(downloadsDir, { recursive: true });

  const downloadPromise = page.waitForEvent("download", { timeout: 30000 });
  await page.click(selector);
  const download = await downloadPromise;

  const suggested = normalizeFileName(download.suggestedFilename());
  const preferred = baseFileName.trim().length > 0 ? normalizeFileName(baseFileName) : suggested;
  const target = await resolveUniquePath(path.join(downloadsDir, preferred));
  await download.saveAs(target);
  appendLog(run, "info", `downloaded file to ${target}`, step.nodeId);
};

const parseComparable = (value: unknown): string | number => {
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return "";
    }
    const asNumber = Number(trimmed);
    if (!Number.isNaN(asNumber)) {
      return asNumber;
    }
    return trimmed;
  }
  return "";
};

const evaluateIf = (
  run: RunState,
  step: RunStartPayload["plan"]["steps"][number]
): WorkflowBranchLabel => {
  const leftField = getStringParam(step.params, "leftField", step.nodeId);
  const operator = getStringParam(step.params, "operator", step.nodeId);
  const latestRecord = run.records[run.records.length - 1] ?? {};
  const left = parseComparable(latestRecord[leftField]);
  const right = parseComparable(step.params.rightValue);

  const match = (() => {
    switch (operator) {
      case "eq":
        return left === right;
      case "ne":
        return left !== right;
      case "contains":
        return String(left).includes(String(right));
      case "gt":
        return Number(left) > Number(right);
      case "gte":
        return Number(left) >= Number(right);
      case "lt":
        return Number(left) < Number(right);
      case "lte":
        return Number(left) <= Number(right);
      default:
        throw new Error(`Unsupported If operator: ${operator}`);
    }
  })();

  const branch: WorkflowBranchLabel = match ? "true" : "false";
  appendLog(run, "info", `if condition result: ${branch}`, step.nodeId);
  return branch;
};

const executeStepWithRetry = async (
  run: RunState,
  step: RunStartPayload["plan"]["steps"][number],
  page: Page
): Promise<{ branch?: WorkflowBranchLabel }> => {
  for (let attempt = 0; attempt <= MAX_NODE_RETRIES; attempt += 1) {
    try {
      switch (step.type) {
        case "OpenPage": {
          const url = getStringParam(step.params, "url", step.nodeId);
          await page.goto(url, { waitUntil: "domcontentloaded" });
          return {};
        }
        case "Click": {
          const selector = getStringParam(step.params, "selector", step.nodeId);
          await page.click(selector);
          return {};
        }
        case "Wait": {
          const ms = getNumberParam(step.params, "ms", step.nodeId);
          await page.waitForTimeout(ms);
          return {};
        }
        case "Extract": {
          const selector = getStringParam(step.params, "selector", step.nodeId);
          const field = getStringParam(step.params, "field", step.nodeId);
          const records = await page.$$eval(
            selector,
            (elements, key) =>
              elements.map((element) => ({
                [key]: (element.textContent ?? "").trim()
              })),
            field
          );
          run.records.push(...records);
          appendLog(run, "info", `extracted ${records.length} records`, step.nodeId);
          return {};
        }
        case "LoopPagination": {
          await executeLoopPagination(run, step, page);
          return {};
        }
        case "Download": {
          await executeDownload(run, step, page);
          return {};
        }
        case "If": {
          const branch = evaluateIf(run, step);
          return { branch };
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown step error";
      if (attempt >= MAX_NODE_RETRIES) {
        throw new Error(`Node ${step.nodeId} failed after retries: ${message}`);
      }
      appendLog(
        run,
        "error",
        `node ${step.nodeId} failed (attempt ${attempt + 1}), retrying: ${message}`,
        step.nodeId
      );
    }
  }

  return {};
};

const executeRun = async (run: RunState, payload: RunStartPayload): Promise<void> => {
  run.status = "running";
  run.startedAt = now();
  appendLog(run, "info", `run ${run.runId} started`);

  const stepById = new Map(payload.plan.steps.map((step) => [step.nodeId, step]));
  const browser = await chromium.launch({ headless: true });
  try {
    const contextAuth = buildContextAuth(payload.auth);
    const context = await browser.newContext({
      acceptDownloads: true,
      extraHTTPHeaders: contextAuth.headers
    });
    if (contextAuth.cookies.length > 0) {
      await context.addCookies(contextAuth.cookies);
      appendLog(run, "info", `auth cookies applied: ${contextAuth.cookies.length}`);
    }
    const initScript = buildInitScript(payload.auth);
    if (initScript) {
      await context.addInitScript(initScript);
      appendLog(run, "info", "auth localStorage init script applied");
    }
    const page = await context.newPage();
    let currentNodeId: string | null = payload.plan.startNodeId;
    let executedSteps = 0;

    while (currentNodeId) {
      if (run.stopRequested) {
        run.status = "stopped";
        run.endedAt = now();
        appendLog(run, "info", "run stopped by user");
        return;
      }

      if (executedSteps >= MAX_TOTAL_STEPS) {
        throw new Error("Run exceeded max allowed step count; possible infinite loop.");
      }
      executedSteps += 1;

      const step = stepById.get(currentNodeId);
      if (!step) {
        // Reaching a non-executable terminal node (for example End) is considered success.
        break;
      }

      appendLog(run, "info", `executing ${step.type}`, step.nodeId);
      const result = await executeStepWithRetry(run, step, page);

      let nextTransition: (typeof step.next)[number] | undefined = step.next[0];
      if (step.type === "If") {
        nextTransition = step.next.find((transition) => transition.branch === result.branch);
      }

      currentNodeId = nextTransition?.to ?? null;
    }

    run.status = "completed";
    run.endedAt = now();
    appendLog(run, "info", `run completed with ${run.records.length} records`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    run.status = "failed";
    run.error = message;
    run.endedAt = now();
    appendLog(run, "error", message);
  } finally {
    await browser.close();
  }
};

const runtime = createRpcRuntime({
  executeRun
});

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: false
});

rl.on("line", async (line) => {
  try {
    const request = JSON.parse(line) as RpcRequest;
    const response = await runtime.handleRpc(request);
    log(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    log({
      id: "invalid",
      ok: false,
      error: message
    });
  }
});
