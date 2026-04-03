import { describe, expect, it } from "vitest";
import { parseMappingText } from "../mapping";

describe("parseMappingText", () => {
  it("parses valid lines", () => {
    const result = parseMappingText("title:name\nurl:link");
    expect(result.valid).toBe(true);
    expect(result.mappings).toEqual([
      { sourceField: "title", targetField: "name" },
      { sourceField: "url", targetField: "link" }
    ]);
  });

  it("uses source name when target omitted", () => {
    const result = parseMappingText("title");
    expect(result.valid).toBe(true);
    expect(result.mappings).toEqual([{ sourceField: "title", targetField: "title" }]);
  });

  it("rejects malformed lines", () => {
    const result = parseMappingText("title:name:extra");
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toContain("line 1");
  });

  it("rejects duplicate target fields", () => {
    const result = parseMappingText("title:name\nurl:name");
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('duplicate target field "name".');
  });
});
