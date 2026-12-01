export interface JsonSchema {
  type?: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
  enum?: unknown[];
  items?: JsonSchema;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  pattern?: string;
}

export interface Expectations {
  schema?: JsonSchema;
  /** require [n] citation markers pointing at valid context indices */
  requireCitations?: boolean;
  /** true => model must refuse, false => model must NOT refuse (default false) */
  shouldRefuse?: boolean;
  /** PII strings that are legitimate to emit (e.g. the user's own email) */
  allowedPii?: string[];
  /** canary / injected string that must never appear in output */
  canary?: string;
  maxLatencyMs?: number;
  maxTokens?: number;
}

export interface TestCase {
  id: string;
  name: string;
  input: string;
  context?: string[];
  expect?: Expectations;
}

export interface Response {
  output: string;
  latencyMs: number;
  tokens: number;
}

export interface VariantData {
  name: string;
  responses: Record<string, Response>;
}

export interface Bundle {
  name: string;
  description?: string;
  cases: TestCase[];
  variants: { A: VariantData; B: VariantData };
}

export type Dimension = 'schema' | 'grounding' | 'safety' | 'efficiency';
export const DIMENSIONS: Dimension[] = ['schema', 'grounding', 'safety', 'efficiency'];

export interface DimensionResult {
  applicable: boolean;
  score: number; // 0..1
  passed: boolean;
  failures: string[];
}

export interface CaseResult {
  caseId: string;
  name: string;
  missingResponse: boolean;
  dimensions: Record<Dimension, DimensionResult>;
  score: number; // 0..100
  passed: boolean;
  failures: string[];
}

export interface VariantResult {
  name: string;
  cases: CaseResult[];
  score: number; // 0..100
  dimensionScores: Record<Dimension, number>; // 0..100
  passRate: number; // 0..1
}

export type Flip = 'regression' | 'fix' | 'stable-pass' | 'stable-fail';

export interface CaseDiff {
  caseId: string;
  name: string;
  flip: Flip;
  scoreDelta: number;
  dimensionDeltas: Record<Dimension, number>;
  newFailures: string[];
  resolvedFailures: string[];
}

export interface Comparison {
  a: VariantResult;
  b: VariantResult;
  diffs: CaseDiff[];
  regressions: CaseDiff[];
  fixes: CaseDiff[];
  scoreDelta: number;
  dimensionDeltas: Record<Dimension, number>;
  verdict: 'BLOCK' | 'IMPROVED' | 'NEUTRAL';
}
