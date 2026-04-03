import type {
  ExtractRecord,
  RpcRequest,
  RpcResponse,
  RunLogItem,
  RunLogsPayload,
  RunResultChunkPayload,
  RunStartPayload,
  RunStatus,
  RunStatusPayload
} from "./protocol.js";

export interface RunState {
  runId: string;
  status: RunStatus;
  records: ExtractRecord[];
  logs: RunLogItem[];
  startedAt?: string;
  endedAt?: string;
  error?: string;
  stopRequested: boolean;
  activeTask?: Promise<void>;
}

export interface RpcRuntimeDeps {
  executeRun: (run: RunState, payload: RunStartPayload) => Promise<void>;
}

const ok = <T>(id: string, payload?: T): RpcResponse<T> => ({
  id,
  ok: true,
  payload
});

const fail = (id: string, error: string): RpcResponse => ({
  id,
  ok: false,
  error
});

const getRunStatus = (run: RunState): RunStatusPayload => ({
  runId: run.runId,
  status: run.status,
  records: run.records.length,
  startedAt: run.startedAt,
  endedAt: run.endedAt,
  error: run.error
});

export const createRpcRuntime = (deps: RpcRuntimeDeps) => {
  const runs = new Map<string, RunState>();

  const handleRpc = async (request: RpcRequest): Promise<RpcResponse> => {
    const { id, method, payload } = request;
    switch (method) {
      case "run.start": {
        const input = payload as RunStartPayload | undefined;
        if (!input?.runId || !input.plan || !Array.isArray(input.plan.steps)) {
          return fail(id, "runId and plan.steps are required");
        }

        const existing = runs.get(input.runId);
        if (existing?.status === "running") {
          return fail(id, "run is already running");
        }

        const run: RunState = {
          runId: input.runId,
          status: "idle",
          records: [],
          logs: [],
          stopRequested: false
        };
        runs.set(input.runId, run);

        run.activeTask = deps.executeRun(run, input).finally(() => {
          run.activeTask = undefined;
        });
        return ok(id, {
          runId: run.runId,
          status: "running"
        });
      }
      case "run.stop": {
        const input = payload as { runId?: string } | undefined;
        if (!input?.runId) {
          return fail(id, "runId is required");
        }

        const run = runs.get(input.runId);
        if (!run) {
          return fail(id, "run not found");
        }

        run.stopRequested = true;
        if (run.status === "idle") {
          run.status = "stopped";
          run.endedAt = new Date().toISOString();
          run.logs.push({
            at: run.endedAt,
            level: "info",
            message: "run stopped before execution"
          });
        }
        return ok(id, getRunStatus(run));
      }
      case "run.status": {
        const input = payload as { runId?: string } | undefined;
        if (!input?.runId) {
          return fail(id, "runId is required");
        }

        const run = runs.get(input.runId);
        if (!run) {
          const fallback: RunStatusPayload = {
            runId: input.runId,
            status: "idle",
            records: 0
          };
          return ok(id, fallback);
        }

        return ok(id, getRunStatus(run));
      }
      case "run.logs": {
        const input = payload as RunLogsPayload | undefined;
        if (!input?.runId) {
          return fail(id, "runId is required");
        }

        const run = runs.get(input.runId);
        if (!run) {
          return fail(id, "run not found");
        }

        const offset = typeof input.offset === "number" && input.offset >= 0 ? input.offset : 0;
        return ok(id, {
          runId: input.runId,
          offset,
          logs: run.logs.slice(offset)
        });
      }
      case "run.resultChunk": {
        const input = payload as RunResultChunkPayload | undefined;
        if (!input?.runId) {
          return fail(id, "runId is required");
        }

        const run = runs.get(input.runId);
        if (!run) {
          return fail(id, "run not found");
        }

        const offset = typeof input.offset === "number" && input.offset >= 0 ? input.offset : 0;
        return ok(id, {
          runId: input.runId,
          offset,
          records: run.records.slice(offset),
          done: run.status === "completed" || run.status === "failed" || run.status === "stopped"
        });
      }
      default:
        return fail(id, `unknown method: ${method}`);
    }
  };

  return {
    handleRpc,
    getRun: (runId: string) => runs.get(runId)
  };
};
