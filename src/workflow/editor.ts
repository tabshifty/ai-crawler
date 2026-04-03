import type { Edge, Node } from "reactflow";
import type {
  WorkflowBranchLabel,
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNodeType
} from "./types";

export interface WorkflowParseResult {
  workflow?: WorkflowDefinition;
  error?: string;
}

const hasRequiredShape = (value: unknown): value is WorkflowDefinition => {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<WorkflowDefinition>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.name === "string" &&
    typeof candidate.entryNode === "string" &&
    Array.isArray(candidate.nodes) &&
    Array.isArray(candidate.edges)
  );
};

const isBranchLabel = (value: unknown): value is WorkflowBranchLabel =>
  value === "true" || value === "false";

export const parseWorkflowText = (text: string): WorkflowParseResult => {
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!hasRequiredShape(parsed)) {
      return {
        error: "Workflow JSON must include: id, name, entryNode, nodes[], edges[]."
      };
    }

    const workflow = parsed as WorkflowDefinition;
    const sanitizedEdges = workflow.edges.map((edge) => ({
      ...edge,
      branch: isBranchLabel(edge.branch) ? edge.branch : undefined
    }));

    return {
      workflow: {
        ...workflow,
        edges: sanitizedEdges
      }
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown parse error";
    return { error: `Invalid workflow JSON: ${message}` };
  }
};

const toReactFlowType = (nodeType: WorkflowNodeType): Node["type"] => {
  if (nodeType === "Start") {
    return "input";
  }
  if (nodeType === "End") {
    return "output";
  }
  return undefined;
};

export const buildFlowGraph = (
  workflow: WorkflowDefinition
): { nodes: Node[]; edges: Edge[] } => {
  const nodes: Node[] = workflow.nodes.map((node, index) => ({
    id: node.id,
    position: node.position ?? { x: 40 + index * 220, y: 80 },
    data: { label: node.type, nodeType: node.type },
    type: toReactFlowType(node.type)
  }));

  const edges: Edge[] = workflow.edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    label: edge.branch
  }));

  return { nodes, edges };
};

export const buildWorkflowFromFlow = (
  workflow: WorkflowDefinition,
  nodes: Node[],
  edges: Edge[]
): WorkflowDefinition => {
  const nodeTypeById = new Map(workflow.nodes.map((node) => [node.id, node.type]));
  const nodeDataById = new Map(workflow.nodes.map((node) => [node.id, node.data]));

  const nextNodes = nodes.map((node) => ({
    // nodeType is stored in ReactFlow node data for round-trip safety.
    type:
      (typeof (node.data as { nodeType?: unknown } | undefined)?.nodeType === "string"
        ? (node.data as { nodeType: WorkflowNodeType }).nodeType
        : nodeTypeById.get(node.id)) ?? "Extract",
    id: node.id,
    data: nodeDataById.get(node.id) ?? {},
    position: node.position
  }));

  const nextEdges: WorkflowEdge[] = edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    branch: isBranchLabel(edge.label) ? edge.label : undefined
  }));

  const hasEntry = nextNodes.some((node) => node.id === workflow.entryNode);
  const startNode = nextNodes.find((node) => node.type === "Start");

  return {
    ...workflow,
    entryNode: hasEntry ? workflow.entryNode : startNode?.id ?? workflow.entryNode,
    nodes: nextNodes,
    edges: nextEdges
  };
};
