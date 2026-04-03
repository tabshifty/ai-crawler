import { validateWorkflow } from "./validator";
import type { WorkflowBranchLabel, WorkflowDefinition, WorkflowNodeType } from "./types";

export type ExecutionStepType =
  | "OpenPage"
  | "Click"
  | "Wait"
  | "Extract"
  | "LoopPagination"
  | "Download"
  | "If";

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

const supportedStepTypes: ReadonlySet<WorkflowNodeType> = new Set([
  "OpenPage",
  "Click",
  "Wait",
  "Extract",
  "LoopPagination",
  "Download",
  "If"
]);

const isExecutionStepType = (type: WorkflowNodeType): type is ExecutionStepType =>
  supportedStepTypes.has(type);

export const compileWorkflow = (workflow: WorkflowDefinition): CompiledWorkflow => {
  const validation = validateWorkflow(workflow);
  if (!validation.valid) {
    throw new Error(`Workflow validation failed: ${validation.errors.join("; ")}`);
  }

  const nodesById = new Map(workflow.nodes.map((node) => [node.id, node]));
  const outgoing = new Map<string, ExecutionTransition[]>();

  for (const edge of workflow.edges) {
    outgoing.set(edge.source, [
      ...(outgoing.get(edge.source) ?? []),
      { to: edge.target, branch: edge.branch }
    ]);
  }

  const startNode = nodesById.get(workflow.entryNode);
  if (!startNode || startNode.type !== "Start") {
    throw new Error("entryNode must point to a Start node.");
  }

  const startTargets = outgoing.get(startNode.id) ?? [];
  if (startTargets.length !== 1) {
    throw new Error("Start node must have exactly one outgoing edge.");
  }

  const steps = workflow.nodes
    .filter((node) => isExecutionStepType(node.type))
    .map((node) => {
      const next = (outgoing.get(node.id) ?? []).filter((transition) => {
        if (node.type !== "LoopPagination") {
          return true;
        }
        // Runtime handles pagination loop internally; self-loop edge is metadata only.
        return transition.to !== node.id;
      });

      if (node.type === "If") {
        const trueCount = next.filter((transition) => transition.branch === "true").length;
        const falseCount = next.filter((transition) => transition.branch === "false").length;
        if (trueCount !== 1 || falseCount !== 1) {
          throw new Error(`If node ${node.id} must have one true and one false transition.`);
        }
      } else if (next.length > 1) {
        throw new Error(`Node ${node.id} must have at most one forward transition.`);
      }

      return {
        nodeId: node.id,
        type: node.type as ExecutionStepType,
        params: node.data,
        next
      };
    });

  return {
    workflowId: workflow.id,
    startNodeId: startTargets[0].to,
    steps
  };
};
