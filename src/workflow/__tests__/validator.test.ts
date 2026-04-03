import { describe, expect, it } from "vitest";
import { validateWorkflow } from "../validator";
import type { WorkflowDefinition } from "../types";

const baseWorkflow = (): WorkflowDefinition => ({
  id: "wf-1",
  name: "basic",
  entryNode: "start-1",
  nodes: [
    { id: "start-1", type: "Start", data: {} },
    { id: "open-1", type: "OpenPage", data: { url: "https://example.com" } },
    { id: "extract-1", type: "Extract", data: { selector: ".item", field: "title" } },
    { id: "end-1", type: "End", data: {} }
  ],
  edges: [
    { id: "e1", source: "start-1", target: "open-1" },
    { id: "e2", source: "open-1", target: "extract-1" },
    { id: "e3", source: "extract-1", target: "end-1" }
  ]
});

describe("validateWorkflow", () => {
  it("accepts a valid linear workflow", () => {
    const result = validateWorkflow(baseWorkflow());
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("rejects missing entry node", () => {
    const wf = baseWorkflow();
    wf.entryNode = "unknown";
    const result = validateWorkflow(wf);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("entryNode must exist in nodes.");
  });

  it("rejects isolated nodes", () => {
    const wf = baseWorkflow();
    wf.nodes.push({ id: "wait-1", type: "Wait", data: { ms: 1000 } });
    const result = validateWorkflow(wf);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Node wait-1 is isolated.");
  });

  it("rejects self-loop on non-loop node", () => {
    const wf = baseWorkflow();
    wf.edges.push({ id: "bad-loop", source: "extract-1", target: "extract-1" });
    const result = validateWorkflow(wf);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Only LoopPagination can create self-loops.");
  });

  it("validates if-node branch edges", () => {
    const wf: WorkflowDefinition = {
      id: "wf-if",
      name: "if-flow",
      entryNode: "start-1",
      nodes: [
        { id: "start-1", type: "Start", data: {} },
        { id: "if-1", type: "If", data: { leftField: "price", operator: "gt", rightValue: "10" } },
        { id: "extract-1", type: "Extract", data: { selector: ".a", field: "title" } },
        { id: "wait-1", type: "Wait", data: { ms: 100 } },
        { id: "end-1", type: "End", data: {} }
      ],
      edges: [
        { id: "e1", source: "start-1", target: "if-1" },
        { id: "e2", source: "if-1", target: "extract-1", branch: "true" },
        { id: "e3", source: "if-1", target: "wait-1", branch: "false" },
        { id: "e4", source: "extract-1", target: "end-1" },
        { id: "e5", source: "wait-1", target: "end-1" }
      ]
    };

    const validResult = validateWorkflow(wf);
    expect(validResult.valid).toBe(true);

    const invalid = structuredClone(wf);
    invalid.edges = invalid.edges.filter((edge) => edge.id !== "e3");
    const invalidResult = validateWorkflow(invalid);
    expect(invalidResult.valid).toBe(false);
    expect(
      invalidResult.errors.some((error) => error.includes("must have exactly one 'true' and one 'false'"))
    ).toBe(true);
  });
});
