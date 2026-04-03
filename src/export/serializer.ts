import type { ExportFieldMapping } from "./types";

const escapeCsvCell = (value: string): string => {
  if (!value.includes(",") && !value.includes('"') && !value.includes("\n")) {
    return value;
  }
  return `"${value.replaceAll('"', '""')}"`;
};

export const buildExportRows = (
  records: Record<string, string>[],
  mappings: ExportFieldMapping[]
): Record<string, string>[] => {
  if (mappings.length === 0) {
    return records;
  }

  return records.map((record) => {
    const row: Record<string, string> = {};
    for (const mapping of mappings) {
      row[mapping.targetField] = record[mapping.sourceField] ?? "";
    }
    return row;
  });
};

export const serializeToCsv = (rows: Record<string, string>[]): string => {
  if (rows.length === 0) {
    return "";
  }
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(",")];
  for (const row of rows) {
    const cells = headers.map((header) => escapeCsvCell(row[header] ?? ""));
    lines.push(cells.join(","));
  }
  return lines.join("\n");
};

export const serializeToJson = (rows: Record<string, string>[]): string => JSON.stringify(rows, null, 2);
