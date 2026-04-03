import { describe, expect, it } from "vitest";
import type { RunStartPayload } from "../protocol.js";
import { createRpcRuntime, type RunState } from "../rpcRuntime.js";

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const createPayload = (runId: string): RunStartPayload => ({
  runId,
  plan: {
    workflowId: "wf-test",
    startNodeId: "start-1",
    steps: []
  }
});

describe("rpc runtime", () => {
  it("supports start -> status/logs/resultChunk lifecycle", async () => {
    const runtime = createRpcRuntime({
      executeRun: async (run: RunState) => {
        run.status = "running";
        run.startedAt = new Date().toISOString();
        run.logs.push({
          at: run.startedAt,
          level: "info",
          message: "run started"
        });
        await delay(20);
        run.records.push({ title: "item-1" });
        run.status = "completed";
        run.endedAt = new Date().toISOString();
        run.logs.push({
          at: run.endedAt,
          level: "info",
          message: "run completed"
        });
      }
    });

    const start = await runtime.handleRpc({
      id: "1",
      method: "run.start",
      payload: createPayload("run-1")
    });
    expect(start.ok).toBe(true);

    const statusRunning = await runtime.handleRpc({
      id: "2",
      method: "run.status",
      payload: { runId: "run-1" }
    });
    expect(statusRunning.ok).toBe(true);
    expect((statusRunning.payload as { status: string }).status).toBe("running");

    await delay(40);

    const statusDone = await runtime.handleRpc({
      id: "3",
      method: "run.status",
      payload: { runId: "run-1" }
    });
    expect(statusDone.ok).toBe(true);
    expect((statusDone.payload as { status: string }).status).toBe("completed");

    const logs = await runtime.handleRpc({
      id: "4",
      method: "run.logs",
      payload: { runId: "run-1", offset: 0 }
    });
    expect(logs.ok).toBe(true);
    expect(((logs.payload as { logs: unknown[] }).logs ?? []).length).toBeGreaterThan(0);

    const chunk = await runtime.handleRpc({
      id: "5",
      method: "run.resultChunk",
      payload: { runId: "run-1", offset: 0 }
    });
    expect(chunk.ok).toBe(true);
    expect((chunk.payload as { done: boolean }).done).toBe(true);
    expect((chunk.payload as { records: unknown[] }).records).toHaveLength(1);
  });

  it("supports stop during running task", async () => {
    const runtime = createRpcRuntime({
      executeRun: async (run: RunState) => {
        run.status = "running";
        run.startedAt = new Date().toISOString();
        for (let i = 0; i < 10; i += 1) {
          if (run.stopRequested) {
            run.status = "stopped";
            run.endedAt = new Date().toISOString();
            run.logs.push({
              at: run.endedAt,
              level: "info",
              message: "run stopped by test"
            });
            return;
          }
          await delay(10);
        }
        run.status = "completed";
        run.endedAt = new Date().toISOString();
      }
    });

    await runtime.handleRpc({
      id: "1",
      method: "run.start",
      payload: createPayload("run-2")
    });
    await delay(15);
    const stop = await runtime.handleRpc({
      id: "2",
      method: "run.stop",
      payload: { runId: "run-2" }
    });
    expect(stop.ok).toBe(true);

    await delay(30);
    const status = await runtime.handleRpc({
      id: "3",
      method: "run.status",
      payload: { runId: "run-2" }
    });
    expect(status.ok).toBe(true);
    expect((status.payload as { status: string }).status).toBe("stopped");
  });
});
