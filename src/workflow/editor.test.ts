import { describe, expect, test } from "vitest";
import { buildFlowGraph, parseWorkflowText } from "./editor";

const validWorkflowText = JSON.stringify({
  id: "wf-1",
  name: "test",
  entryNode: "start-1",
  nodes: [
    { id: "start-1", type: "Start", data: {} },
    { id: "open-1", type: "OpenPage", data: { url: "https://example.com" } },
    { id: "end-1", type: "End", data: {} }
  ],
  edges: [
    { id: "e1", source: "start-1", target: "open-1" },
    { id: "e2", source: "open-1", target: "end-1" }
  ]
});

describe("parseWorkflowText", () => {
  test("returns workflow when workflow json is valid", () => {
    const result = parseWorkflowText(validWorkflowText);
    expect(result.error).toBeUndefined();
    expect(result.workflow?.nodes).toHaveLength(3);
  });

  test("returns parse error when json is invalid", () => {
    const result = parseWorkflowText("{invalid");
    expect(result.workflow).toBeUndefined();
    expect(result.error).toContain("Invalid workflow JSON");
  });

  test("returns shape error when required fields are missing", () => {
    const result = parseWorkflowText(JSON.stringify({ id: "wf-1" }));
    expect(result.workflow).toBeUndefined();
    expect(result.error).toContain("Workflow JSON must include");
  });
});

describe("buildFlowGraph", () => {
  test("maps workflow nodes and edges to react-flow graph data", () => {
    const parsed = parseWorkflowText(validWorkflowText);
    if (!parsed.workflow) {
      throw new Error("workflow should be valid");
    }
    const graph = buildFlowGraph(parsed.workflow);

    expect(graph.nodes.map((node) => node.id)).toEqual(["start-1", "open-1", "end-1"]);
    expect(graph.nodes[0].type).toBe("input");
    expect(graph.nodes[2].type).toBe("output");
    expect(graph.edges).toHaveLength(2);
  });
});
