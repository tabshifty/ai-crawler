import { isTauri } from "@tauri-apps/api/core";
import { Child, Command } from "@tauri-apps/plugin-shell";
import type { CompiledWorkflow } from "../workflow/compiler";
import type { AuthContextPayload } from "./authContext";

interface RpcResponse<T = unknown> {
  id: string;
  ok: boolean;
  payload?: T;
  error?: string;
}

interface RunStatusPayload {
  runId: string;
  status: "idle" | "running" | "completed" | "failed" | "stopped";
  records: number;
  error?: string;
}

interface RunLogItem {
  at: string;
  level: "info" | "error";
  message: string;
  nodeId?: string;
}

interface RunLogsResponse {
  runId: string;
  offset: number;
  logs: RunLogItem[];
}

interface RunResultChunkResponse {
  runId: string;
  offset: number;
  records: Record<string, string>[];
  done: boolean;
}

interface SidecarStreams {
  status: RunStatusPayload;
  logs: RunLogItem[];
  records: Record<string, string>[];
}

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
};

export class SidecarClient {
  private child: Child | null = null;
  private pending = new Map<string, PendingRequest>();
  private stdoutBuffer = "";
  private rpcId = 0;

  async connect(): Promise<void> {
    if (!isTauri()) {
      throw new Error("sidecar is only available in Tauri runtime.");
    }
    if (this.child) {
      return;
    }

    const command = Command.create("sidecar-node", ["sidecar/dist/index.js"], {
      cwd: ".."
    });

    command.stdout.on("data", (chunk) => this.onStdoutChunk(chunk));
    command.stderr.on("data", (chunk) => {
      const message = typeof chunk === "string" ? chunk.trim() : String(chunk);
      if (message.length > 0) {
        // keep stderr visible in devtools for troubleshooting sidecar startup/runtime errors
        console.error("[sidecar:stderr]", message);
      }
    });
    command.on("close", () => {
      this.child = null;
    });
    command.on("error", (error) => {
      console.error("[sidecar:error]", error);
    });

    this.child = await command.spawn();
  }

  async close(): Promise<void> {
    if (!this.child) {
      return;
    }
    await this.child.kill();
    this.child = null;
    for (const [, pending] of this.pending) {
      pending.reject(new Error("sidecar closed"));
    }
    this.pending.clear();
  }

  async startRun(runId: string, plan: CompiledWorkflow, auth?: AuthContextPayload): Promise<void> {
    await this.connect();
    await this.rpc("run.start", { runId, plan, auth });
  }

  async stopRun(runId: string): Promise<void> {
    await this.rpc("run.stop", { runId });
  }

  async streamRun(runId: string, onUpdate: (streams: SidecarStreams) => void): Promise<RunStatusPayload> {
    let logOffset = 0;
    let recordOffset = 0;
    const logs: RunLogItem[] = [];
    const records: Record<string, string>[] = [];
    let status = (await this.rpc<RunStatusPayload>("run.status", { runId })) as RunStatusPayload;
    onUpdate({ status, logs: [...logs], records: [...records] });

    while (status.status === "running" || status.status === "idle") {
      const logsResp = (await this.rpc<RunLogsResponse>("run.logs", {
        runId,
        offset: logOffset
      })) as RunLogsResponse;
      if (logsResp.logs.length > 0) {
        logs.push(...logsResp.logs);
        logOffset += logsResp.logs.length;
      }

      const recordsResp = (await this.rpc<RunResultChunkResponse>("run.resultChunk", {
        runId,
        offset: recordOffset
      })) as RunResultChunkResponse;
      if (recordsResp.records.length > 0) {
        records.push(...recordsResp.records);
        recordOffset += recordsResp.records.length;
      }

      status = (await this.rpc<RunStatusPayload>("run.status", { runId })) as RunStatusPayload;
      onUpdate({ status, logs: [...logs], records: [...records] });

      if (status.status !== "running" && status.status !== "idle") {
        return status;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }

    return status;
  }

  private onStdoutChunk(chunk: string) {
    this.stdoutBuffer += chunk;
    const lines = this.stdoutBuffer.split(/\r?\n/);
    this.stdoutBuffer = lines.pop() ?? "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line.length === 0) {
        continue;
      }
      try {
        const response = JSON.parse(line) as RpcResponse;
        const pending = this.pending.get(response.id);
        if (!pending) {
          continue;
        }
        this.pending.delete(response.id);
        if (!response.ok) {
          pending.reject(new Error(response.error ?? "unknown rpc error"));
          continue;
        }
        pending.resolve(response.payload);
      } catch (error) {
        console.error("[sidecar:stdout-parse-error]", error);
      }
    }
  }

  private async rpc<T>(method: string, payload?: unknown): Promise<T> {
    if (!this.child) {
      throw new Error("sidecar is not connected");
    }
    const id = `rpc-${++this.rpcId}`;
    const request = JSON.stringify({
      id,
      method,
      payload
    });
    const responsePromise = new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject
      });
      setTimeout(() => {
        if (!this.pending.has(id)) {
          return;
        }
        this.pending.delete(id);
        reject(new Error(`rpc timeout: ${method}`));
      }, 30000);
    });

    await this.child.write(`${request}\n`);
    return responsePromise;
  }
}
