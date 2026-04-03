export type WorkflowNodeType =
  | "Start"
  | "OpenPage"
  | "Click"
  | "Wait"
  | "Extract"
  | "LoopPagination"
  | "Download"
  | "If"
  | "Transform"
  | "Export"
  | "End";

export type WorkflowBranchLabel = "true" | "false";

export interface WorkflowNode {
  id: string;
  type: WorkflowNodeType;
  data: Record<string, unknown>;
  position?: {
    x: number;
    y: number;
  };
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  branch?: WorkflowBranchLabel;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  entryNode: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export interface WorkflowValidationResult {
  valid: boolean;
  errors: string[];
}
