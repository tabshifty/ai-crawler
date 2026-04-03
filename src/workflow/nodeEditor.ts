import type { WorkflowDefinition, WorkflowNode } from "./types";

export const getNodeById = (
  workflow: WorkflowDefinition,
  nodeId: string
): WorkflowNode | undefined => workflow.nodes.find((node) => node.id === nodeId);

export const updateNodeData = (
  workflow: WorkflowDefinition,
  nodeId: string,
  data: Record<string, unknown>
): WorkflowDefinition => {
  let changed = false;
  const nodes = workflow.nodes.map((node) => {
    if (node.id !== nodeId) {
      return node;
    }
    changed = true;
    return {
      ...node,
      data
    };
  });

  if (!changed) {
    return workflow;
  }

  return {
    ...workflow,
    nodes
  };
};
