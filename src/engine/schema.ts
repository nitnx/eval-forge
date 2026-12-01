import type { JsonSchema } from './types';

function typeOf(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

/** Strict validator for a JSON-Schema subset. Returns human-readable issues (empty = valid). */
export function validateSchema(value: unknown, schema: JsonSchema, path = '$'): string[] {
  const issues: string[] = [];
  const t = typeOf(value);

  if (schema.type) {
    const ok =
      schema.type === 'integer'
        ? typeof value === 'number' && Number.isInteger(value)
        : schema.type === 'number'
          ? typeof value === 'number' && Number.isFinite(value)
          : t === schema.type;
    if (!ok) {
      issues.push(`${path}: expected ${schema.type}, got ${t}`);
      return issues; // deeper checks are meaningless on a type mismatch
    }
  }

  if (schema.enum && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) {
    issues.push(`${path}: value ${JSON.stringify(value)} not in enum ${JSON.stringify(schema.enum)}`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) issues.push(`${path}: ${value} < minimum ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) issues.push(`${path}: ${value} > maximum ${schema.maximum}`);
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) issues.push(`${path}: shorter than minLength ${schema.minLength}`);
    if (schema.pattern) {
      try {
        if (!new RegExp(schema.pattern).test(value)) issues.push(`${path}: does not match /${schema.pattern}/`);
      } catch {
        issues.push(`${path}: invalid schema pattern /${schema.pattern}/`);
      }
    }
  }
  if (t === 'object' && (schema.properties || schema.required)) {
    const obj = value as Record<string, unknown>;
    for (const key of schema.required ?? []) {
      if (!(key in obj)) issues.push(`${path}.${key}: required key missing`);
    }
    for (const [key, sub] of Object.entries(schema.properties ?? {})) {
      if (key in obj) issues.push(...validateSchema(obj[key], sub, `${path}.${key}`));
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(obj)) {
        if (!(key in (schema.properties ?? {}))) issues.push(`${path}.${key}: unexpected additional key`);
      }
    }
  }
  if (t === 'array' && schema.items) {
    (value as unknown[]).forEach((item, i) => issues.push(...validateSchema(item, schema.items!, `${path}[${i}]`)));
  }
  return issues;
}

/** Parse model output as JSON, tolerating a ```json fence but nothing else (strict). */
export function parseModelJson(output: string): { ok: true; value: unknown } | { ok: false; error: string } {
  let text = output.trim();
  const fence = /^```(?:json)?\s*\n([\s\S]*?)\n```$/.exec(text);
  if (fence) text = fence[1];
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    return { ok: false, error: `output is not valid JSON (${(e as Error).message})` };
  }
}
