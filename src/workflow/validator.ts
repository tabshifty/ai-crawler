import type {
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
  WorkflowValidationResult
} from "./types";

const findNode = (nodes: WorkflowNode[], id: string): WorkflowNode | undefined =>
  nodes.find((node) => node.id === id);

export const validateWorkflow = (workflow: WorkflowDefinition): WorkflowValidationResult => {
  const errors: string[] = [];
  const nodeIds = new Set(workflow.nodes.map((node) => node.id));
  const edgeOut = new Map<string, WorkflowEdge[]>();
  const edgeInCount = new Map<string, number>();

  if (!nodeIds.has(workflow.entryNode)) {
    errors.push("entryNode must exist in nodes.");
  }

  for (const edge of workflow.edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) {
      errors.push(`Edge ${edge.id} references unknown node.`);
      continue;
    }

    edgeOut.set(edge.source, [...(edgeOut.get(edge.source) ?? []), edge]);
    edgeInCount.set(edge.target, (edgeInCount.get(edge.target) ?? 0) + 1);

    if (edge.source === edge.target) {
      const sourceNode = findNode(workflow.nodes, edge.source);
      if (sourceNode?.type !== "LoopPagination") {
        errors.push("Only LoopPagination can create self-loops.");
      }
    }
  }

  for (const node of workflow.nodes) {
    const hasIn = (edgeInCount.get(node.id) ?? 0) > 0;
    const outgoing = edgeOut.get(node.id) ?? [];
    const hasOut = outgoing.length > 0;

    if (node.type === "Start" && hasIn) {
      errors.push("Start node cannot have incoming edges.");
    }

    if (node.type === "End" && hasOut) {
      errors.push("End node cannot have outgoing edges.");
    }

    if (node.type === "Start" && outgoing.length !== 1) {
      errors.push("Start node must have exactly one outgoing edge.");
    }

    if (node.type === "If") {
      const trueEdges = outgoing.filter((edge) => edge.branch === "true");
      const falseEdges = outgoing.filter((edge) => edge.branch === "false");
      if (trueEdges.length !== 1 || falseEdges.length !== 1) {
        errors.push(`If node ${node.id} must have exactly one 'true' and one 'false' edge.`);
      }
    } else if (node.type === "LoopPagination") {
      const selfLoops = outgoing.filter((edge) => edge.target === node.id);
      const forwardEdges = outgoing.filter((edge) => edge.target !== node.id);
      if (selfLoops.length > 1 || forwardEdges.length > 1) {
        errors.push(`LoopPagination node ${node.id} supports one self-loop and one forward edge.`);
      }
    } else if (node.type !== "End" && outgoing.length > 1) {
      errors.push(`Node ${node.id} cannot have more than one outgoing edge.`);
    }

    if (node.id !== workflow.entryNode && !hasIn && !hasOut) {
      errors.push(`Node ${node.id} is isolated.`);
    }
  }

  for (const node of workflow.nodes) {
    if (node.type !== "Export") {
      continue;
    }

    const targets = workflow.edges
      .filter((edge) => edge.source === node.id)
      .map((edge) => findNode(workflow.nodes, edge.target))
      .filter((target): target is WorkflowNode => Boolean(target));

    const invalidTarget = targets.some((target) => target.type !== "End");
    if (invalidTarget) {
      errors.push("Export node must be at tail section (only followed by End).");
    }
  }

  for (const edge of workflow.edges) {
    const sourceNode = findNode(workflow.nodes, edge.source);
    if (!sourceNode) {
      continue;
    }

    if (sourceNode.type === "If") {
      if (edge.branch !== "true" && edge.branch !== "false") {
        errors.push(`If node edge ${edge.id} must include branch 'true' or 'false'.`);
      }
    } else if (edge.branch) {
      errors.push(`Only If node edges can include branch labels (edge ${edge.id}).`);
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
};
