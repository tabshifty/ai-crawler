import type { ExportFieldMapping } from "./types";

export interface MappingParseResult {
  valid: boolean;
  mappings: ExportFieldMapping[];
  errors: string[];
}

export const parseMappingText = (input: string): MappingParseResult => {
  const lines = input
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const mappings: ExportFieldMapping[] = [];
  const errors: string[] = [];

  lines.forEach((line, index) => {
    const parts = line.split(":");
    if (parts.length > 2) {
      errors.push(`line ${index + 1}: invalid format, use "source:target".`);
      return;
    }

    const sourceField = (parts[0] ?? "").trim();
    const targetField = (parts[1] ?? parts[0] ?? "").trim();
    if (!sourceField) {
      errors.push(`line ${index + 1}: source field is required.`);
      return;
    }
    if (!targetField) {
      errors.push(`line ${index + 1}: target field is required.`);
      return;
    }

    mappings.push({ sourceField, targetField });
  });

  const targetFieldSet = new Set<string>();
  for (const mapping of mappings) {
    if (targetFieldSet.has(mapping.targetField)) {
      errors.push(`duplicate target field "${mapping.targetField}".`);
      continue;
    }
    targetFieldSet.add(mapping.targetField);
  }

  return {
    valid: errors.length === 0,
    mappings,
    errors
  };
};
