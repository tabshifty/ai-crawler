import { describe, expect, it } from "vitest";
import { buildExportRows, serializeToCsv, serializeToJson } from "../serializer";
import type { ExportFieldMapping } from "../types";

describe("export serializer", () => {
  it("maps and orders fields", () => {
    const records = [
      { title: "A", price: "10", url: "https://a.example" },
      { title: "B", price: "20", url: "https://b.example" }
    ];
    const mappings: ExportFieldMapping[] = [
      { sourceField: "url", targetField: "link" },
      { sourceField: "title", targetField: "name" }
    ];

    const rows = buildExportRows(records, mappings);
    expect(rows).toEqual([
      { link: "https://a.example", name: "A" },
      { link: "https://b.example", name: "B" }
    ]);
  });

  it("serializes csv with escaped commas and quotes", () => {
    const rows = [
      { name: "A,1", note: 'he said "ok"' },
      { name: "B", note: "plain" }
    ];

    const csv = serializeToCsv(rows);
    expect(csv).toBe(
      ['name,note', '"A,1","he said ""ok"""', "B,plain"].join("\n")
    );
  });

  it("serializes pretty json", () => {
    const rows = [{ name: "A" }];
    const json = serializeToJson(rows);
    expect(json).toBe('[\n  {\n    "name": "A"\n  }\n]');
  });
});
