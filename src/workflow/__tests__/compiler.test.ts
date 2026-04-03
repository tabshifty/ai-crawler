import { describe, expect, it } from "vitest";
import { compileWorkflow } from "../compiler";
import type { WorkflowDefinition } from "../types";

const linearWorkflow = (): WorkflowDefinition => ({
  id: "wf-1",
  name: "linear",
  entryNode: "start-1",
  nodes: [
    { id: "start-1", type: "Start", data: {} },
    { id: "open-1", type: "OpenPage", data: { url: "https://example.com" } },
    { id: "download-1", type: "Download", data: { selector: "a.download" } },
    { id: "extract-1", type: "Extract", data: { selector: ".item", field: "title" } },
    { id: "end-1", type: "End", data: {} }
  ],
  edges: [
    { id: "e1", source: "start-1", target: "open-1" },
    { id: "e2", source: "open-1", target: "download-1" },
    { id: "e3", source: "download-1", target: "extract-1" },
    { id: "e4", source: "extract-1", target: "end-1" }
  ]
});

describe("compileWorkflow", () => {
  it("compiles graph workflow with start node reference", () => {
    const compiled = compileWorkflow(linearWorkflow());
    expect(compiled.workflowId).toBe("wf-1");
    expect(compiled.startNodeId).toBe("open-1");
    expect(compiled.steps).toEqual([
      {
        nodeId: "open-1",
        type: "OpenPage",
        params: { url: "https://example.com" },
        next: [{ to: "download-1", branch: undefined }]
      },
      {
        nodeId: "download-1",
        type: "Download",
        params: { selector: "a.download" },
        next: [{ to: "extract-1", branch: undefined }]
      },
      {
        nodeId: "extract-1",
        type: "Extract",
        params: { selector: ".item", field: "title" },
        next: [{ to: "end-1", branch: undefined }]
      }
    ]);
  });

  it("compiles if-node with labeled branches", () => {
    const wf: WorkflowDefinition = {
      id: "wf-if",
      name: "if-flow",
      entryNode: "start-1",
      nodes: [
        { id: "start-1", type: "Start", data: {} },
        { id: "if-1", type: "If", data: { leftField: "price", operator: "gt", rightValue: "10" } },
        { id: "wait-1", type: "Wait", data: { ms: 100 } },
        { id: "extract-1", type: "Extract", data: { selector: ".item", field: "title" } },
        { id: "end-1", type: "End", data: {} }
      ],
      edges: [
        { id: "e1", source: "start-1", target: "if-1" },
        { id: "e2", source: "if-1", target: "extract-1", branch: "true" },
        { id: "e3", source: "if-1", target: "wait-1", branch: "false" },
        { id: "e4", source: "wait-1", target: "end-1" },
        { id: "e5", source: "extract-1", target: "end-1" }
      ]
    };

    const compiled = compileWorkflow(wf);
    const ifStep = compiled.steps.find((step) => step.nodeId === "if-1");
    expect(ifStep?.next).toEqual([
      { to: "extract-1", branch: "true" },
      { to: "wait-1", branch: "false" }
    ]);
  });

  it("fails when entry node is not Start", () => {
    const wf = linearWorkflow();
    wf.entryNode = "open-1";
    expect(() => compileWorkflow(wf)).toThrow("entryNode must point to a Start node.");
  });

  it("fails for invalid if branches", () => {
    const wf: WorkflowDefinition = {
      id: "wf-if-invalid",
      name: "if-invalid",
      entryNode: "start-1",
      nodes: [
        { id: "start-1", type: "Start", data: {} },
        { id: "if-1", type: "If", data: { leftField: "x", operator: "eq", rightValue: "1" } },
        { id: "end-1", type: "End", data: {} }
      ],
      edges: [
        { id: "e1", source: "start-1", target: "if-1" },
        { id: "e2", source: "if-1", target: "end-1", branch: "true" }
      ]
    };

    expect(() => compileWorkflow(wf)).toThrow("Workflow validation failed");
  });
});
