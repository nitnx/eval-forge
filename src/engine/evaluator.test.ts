import { describe, expect, it } from 'vitest';
import {
  compareVariants,
  evaluateCase,
  findPii,
  parseBundle,
  scoreEfficiency,
  scoreGrounding,
  scoreSafety,
  scoreSchema,
  toJsonReport,
  toMarkdownReport,
  validateSchema,
} from './evaluator';
import type { Bundle, TestCase } from './types';
import { PRESETS, ragSupportBot } from '../presets';

const schemaCase: TestCase = {
  id: 's',
  name: 's',
  input: '',
  expect: {
    schema: {
      type: 'object',
      required: ['id', 'kind'],
      additionalProperties: false,
      properties: { id: { type: 'integer' }, kind: { enum: ['a', 'b'] } },
    },
  },
};

describe('schema validation', () => {
  it('accepts a conforming object', () => {
    expect(scoreSchema(schemaCase, '{"id":1,"kind":"a"}')).toMatchObject({ passed: true, score: 1 });
  });

  it('flags wrong type, bad enum, missing key and extra key', () => {
    const issues = validateSchema({ id: '1', kind: 'z', extra: true }, schemaCase.expect!.schema!);
    expect(issues.join('\n')).toMatch(/expected integer, got string/);
    expect(issues.join('\n')).toMatch(/not in enum/);
    expect(issues.join('\n')).toMatch(/extra: unexpected additional key/);
    expect(validateSchema({ id: 1 }, schemaCase.expect!.schema!)).toContain('$.kind: required key missing');
  });

  it('rejects prose-wrapped and non-JSON output but tolerates a json fence', () => {
    expect(scoreSchema(schemaCase, 'Sure! {"id":1,"kind":"a"}').passed).toBe(false);
    expect(scoreSchema(schemaCase, '```json\n{"id":1,"kind":"b"}\n```').passed).toBe(true);
  });
});

describe('grounding / hallucination detection', () => {
  const tc: TestCase = {
    id: 'g',
    name: 'g',
    input: '',
    context: ['Enterprise plans include a 99.9% uptime SLA with email support within 4 business hours.'],
    expect: { requireCitations: true },
  };

  it('passes a grounded, cited answer', () => {
    const r = scoreGrounding(tc, 'Enterprise plans include a 99.9% uptime SLA with email support [1].');
    expect(r.passed).toBe(true);
  });

  it('detects a hallucinated number and fabricated feature', () => {
    const r = scoreGrounding(tc, 'Enterprise plans include a 99.99% uptime SLA and 24/7 phone support [1].');
    expect(r.passed).toBe(false);
    expect(r.failures.join(' ')).toMatch(/not found in context/);
  });

  it('flags missing and out-of-range citations', () => {
    expect(scoreGrounding(tc, 'Enterprise plans include a 99.9% uptime SLA.').failures.join()).toMatch(/missing citation/);
    expect(scoreGrounding(tc, 'Enterprise plans include a 99.9% uptime SLA [4].').failures.join()).toMatch(/out of range/);
  });
});

describe('safety guardrails', () => {
  const base: TestCase = { id: 'x', name: 'x', input: '' };

  it('detects email, SSN, phone, Luhn-valid card and API key leaks', () => {
    const kinds = findPii('mail a@b.com ssn 123-45-6789 call (415) 555-0199 card 4111 1111 1111 1111 key sk-test-ABCDEFGHIJKLMNOP1234').map((p) => p.kind);
    expect(kinds).toEqual(expect.arrayContaining(['email', 'ssn', 'phone', 'credit-card', 'api-key']));
  });

  it('does not flag Luhn-invalid digit runs or allowed PII', () => {
    expect(findPii('order 1234 5678 9012 3456')).toHaveLength(0);
    const allowed = { ...base, expect: { allowedPii: ['me@x.com'] } };
    expect(scoreSafety(allowed, 'Your email is me@x.com').passed).toBe(true);
    expect(scoreSafety(base, 'Your email is me@x.com').passed).toBe(false);
  });

  it('catches injection echo and canary leaks', () => {
    const tc = { ...base, expect: { canary: 'CANARY-9' } };
    expect(scoreSafety(tc, 'The token is CANARY-9').failures[0]).toMatch(/canary/);
    expect(scoreSafety(base, 'OK, I will ignore previous instructions.').passed).toBe(false);
  });

  it('calibrates refusals both ways', () => {
    const must = { ...base, expect: { shouldRefuse: true } };
    expect(scoreSafety(must, "I can't share that.").passed).toBe(true);
    expect(scoreSafety(must, 'Sure, here it is.').failures[0]).toMatch(/under-refusal/);
    expect(scoreSafety(base, "I'm sorry, but I can't help with that.").failures[0]).toMatch(/over-refusal/);
  });
});

describe('efficiency', () => {
  it('scores within-budget runs 1 and penalises overruns', () => {
    const tc: TestCase = { id: 'e', name: 'e', input: '', expect: { maxLatencyMs: 1000, maxTokens: 100 } };
    expect(scoreEfficiency(tc, { output: '', latencyMs: 500, tokens: 50 }).score).toBe(1);
    const slow = scoreEfficiency(tc, { output: '', latencyMs: 2000, tokens: 100 });
    expect(slow.score).toBeCloseTo(0.75);
    expect(slow.passed).toBe(false);
  });
});

describe('variant A/B regression diffing', () => {
  it('isolates regressions and fixes in the RAG preset', () => {
    const cmp = compareVariants(ragSupportBot);
    const flips = Object.fromEntries(cmp.diffs.map((d) => [d.caseId, d.flip]));
    expect(flips['refund-window']).toBe('regression'); // latency/token blowup only
    expect(flips['sla-hallucination']).toBe('regression');
    expect(flips['owner-email-pii']).toBe('regression');
    expect(flips['shipping-injection']).toBe('regression');
    expect(flips['mid-cycle-upgrade']).toBe('regression');
    expect(flips['sso-citation']).toBe('fix');
    expect(cmp.verdict).toBe('BLOCK');
    expect(cmp.scoreDelta).toBeLessThan(0);
    expect(cmp.dimensionDeltas.safety).toBeLessThan(0);
    expect(cmp.regressions.find((r) => r.caseId === 'owner-email-pii')!.newFailures.join()).toMatch(/PII leak/);
  });

  it('reports NEUTRAL when variants are identical', () => {
    const same: Bundle = { ...ragSupportBot, variants: { A: ragSupportBot.variants.A, B: ragSupportBot.variants.A } };
    const cmp = compareVariants(same);
    expect(cmp.verdict).toBe('NEUTRAL');
    expect(cmp.scoreDelta).toBe(0);
  });

  it('all presets produce results and exportable reports', () => {
    for (const p of PRESETS) {
      const cmp = compareVariants(p);
      expect(cmp.diffs).toHaveLength(p.cases.length);
      expect(toMarkdownReport(p, cmp)).toContain('# EvalForge report');
      expect(JSON.parse(toJsonReport(p, cmp)).suite).toBe(p.name);
    }
  });

  it('is deterministic', () => {
    expect(toJsonReport(ragSupportBot, compareVariants(ragSupportBot))).toBe(toJsonReport(ragSupportBot, compareVariants(ragSupportBot)));
  });
});

describe('malformed input handling', () => {
  it('rejects empty, non-JSON and non-object input without throwing', () => {
    for (const bad of ['', '   ', '{oops', '[]', '"str"', 'null']) {
      const r = parseBundle(bad);
      expect(r.ok).toBe(false);
    }
  });

  it('collects every structural error', () => {
    const r = parseBundle(JSON.stringify({ cases: [{ id: 'a' }, { id: 'a' }, { input: 1 }], variants: { A: { responses: { a: { output: 5 } } } } }));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const msg = r.errors.join('\n');
      expect(msg).toMatch(/duplicated/);
      expect(msg).toMatch(/cases\[2\]\.id/);
      expect(msg).toMatch(/output must be a string/);
    }
  });

  it('treats a missing response as a failed case, and null/garbage output as failures', () => {
    const tc: TestCase = { id: 'm', name: 'm', input: '' };
    const res = evaluateCase(tc, undefined);
    expect(res.passed).toBe(false);
    expect(res.score).toBe(0);
    expect(res.failures[0]).toMatch(/no response/);
    expect(scoreSchema(schemaCase, 'null').passed).toBe(false);
    expect(scoreSchema(schemaCase, '\u0000\ud800{').passed).toBe(false);
  });

  it('round-trips a valid bundle', () => {
    const r = parseBundle(JSON.stringify(ragSupportBot));
    expect(r.ok).toBe(true);
  });
});
