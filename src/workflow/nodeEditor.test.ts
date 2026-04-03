import { describe, expect, test } from "vitest";
import { getNodeById, updateNodeData } from "./nodeEditor";
import type { WorkflowDefinition } from "./types";

const workflow: WorkflowDefinition = {
  id: "wf-1",
  name: "demo",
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
};

describe("getNodeById", () => {
  test("returns matching node", () => {
    const node = getNodeById(workflow, "open-1");
    expect(node?.type).toBe("OpenPage");
  });

  test("returns undefined when node id not found", () => {
    const node = getNodeById(workflow, "missing");
    expect(node).toBeUndefined();
  });
});

describe("updateNodeData", () => {
  test("updates node data immutably", () => {
    const next = updateNodeData(workflow, "open-1", { url: "https://news.ycombinator.com" });
    expect(next).not.toBe(workflow);
    expect(next.nodes[1].data).toEqual({ url: "https://news.ycombinator.com" });
    expect(workflow.nodes[1].data).toEqual({ url: "https://example.com" });
  });

  test("returns original workflow when node id not found", () => {
    const next = updateNodeData(workflow, "missing", { value: 1 });
    expect(next).toBe(workflow);
  });
});
