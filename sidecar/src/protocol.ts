export interface RpcRequest<T = unknown> {
  id: string;
  method: string;
  payload?: T;
}

export interface RpcResponse<T = unknown> {
  id: string;
  ok: boolean;
  payload?: T;
  error?: string;
}

export interface RunStartPayload {
  runId: string;
  plan: CompiledWorkflow;
  auth?: AuthContextPayload;
}

export interface AuthCookiePayload {
  name: string;
  value: string;
  domain?: string;
  path?: string;
}

export interface AuthContextPayload {
  headers?: Record<string, string>;
  cookies?: AuthCookiePayload[];
  localStorage?: Record<string, string>;
}

export type ExecutionStepType =
  | "OpenPage"
  | "Click"
  | "Wait"
  | "Extract"
  | "LoopPagination"
  | "Download"
  | "If";

export type WorkflowBranchLabel = "true" | "false";

export interface ExecutionTransition {
  to: string;
  branch?: WorkflowBranchLabel;
}

export interface ExecutionStep {
  nodeId: string;
  type: ExecutionStepType;
  params: Record<string, unknown>;
  next: ExecutionTransition[];
}

export interface CompiledWorkflow {
  workflowId: string;
  startNodeId: string;
  steps: ExecutionStep[];
}

export type RunStatus = "idle" | "running" | "completed" | "failed" | "stopped";

export interface RunStatusPayload {
  runId: string;
  status: RunStatus;
  records: number;
  startedAt?: string;
  endedAt?: string;
  error?: string;
}

export interface RunLogsPayload {
  runId: string;
  offset?: number;
}

export interface RunLogItem {
  at: string;
  level: "info" | "error";
  message: string;
  nodeId?: string;
}

export interface RunResultChunkPayload {
  runId: string;
  offset?: number;
}

export type ExtractRecord = Record<string, string>;
