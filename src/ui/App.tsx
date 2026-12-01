import { useMemo, useState } from 'react';
import { compareVariants, parseBundle, toJsonReport, toMarkdownReport } from '../engine/evaluator';
import { DIMENSIONS, type Bundle, type CaseResult } from '../engine/types';
import { PRESETS } from '../presets';
import { DeltaBars, Legend, ScoreBreakdown } from './Charts';

const pretty = (b: Bundle) => JSON.stringify(b, null, 2);

function download(name: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function CasePanel({ title, res, output }: { title: string; res: CaseResult; output: string }) {
  return (
    <div className="panel casepanel">
      <h4>
        {title} <span className={res.passed ? 'pill pass' : 'pill fail'}>{res.passed ? 'PASS' : 'FAIL'} · {res.score}</span>
      </h4>
      <div className="chips">
        {DIMENSIONS.map((d) => {
          const x = res.dimensions[d];
          return (
            <span key={d} className={`chip ${!x.applicable ? 'na' : x.passed ? 'ok' : 'bad'}`}>
              {d} {x.applicable ? Math.round(x.score * 100) : 'n/a'}
            </span>
          );
        })}
      </div>
      <pre className="output">{output || '(no output)'}</pre>
      {res.failures.length > 0 ? (
        <ul className="failures">{res.failures.map((f, i) => <li key={i}>{f}</li>)}</ul>
      ) : (
        <p className="muted">No failures.</p>
      )}
    </div>
  );
}

export default function App() {
  const [presetIdx, setPresetIdx] = useState(0);
  const [text, setText] = useState(() => pretty(PRESETS[0]));
  const [bundle, setBundle] = useState<Bundle>(PRESETS[0]);
  const [errors, setErrors] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [copied, setCopied] = useState('');

  const cmp = useMemo(() => compareVariants(bundle), [bundle]);
  const markdown = useMemo(() => toMarkdownReport(bundle, cmp), [bundle, cmp]);
  const json = useMemo(() => toJsonReport(bundle, cmp), [bundle, cmp]);

  const firstFail = cmp.diffs.find((d) => d.flip === 'regression')?.caseId ?? cmp.diffs.find((d) => !cmp.b.cases.find((c) => c.caseId === d.caseId)!.passed)?.caseId ?? cmp.diffs[0]?.caseId;
  const activeId = selected && cmp.diffs.some((d) => d.caseId === selected) ? selected : firstFail;
  const idx = cmp.diffs.findIndex((d) => d.caseId === activeId);

  const loadPreset = (i: number) => {
    setPresetIdx(i);
    setText(pretty(PRESETS[i]));
    setBundle(PRESETS[i]);
    setErrors([]);
    setSelected(null);
  };
  const run = () => {
    const res = parseBundle(text);
    if (res.ok) {
      setBundle(res.bundle);
      setErrors([]);
      setSelected(null);
    } else setErrors(res.errors);
  };
  const copy = async (label: string, s: string) => {
    try {
      await navigator.clipboard.writeText(s);
      setCopied(label);
      setTimeout(() => setCopied(''), 1500);
    } catch {
      setCopied('clipboard unavailable');
    }
  };

  return (
    <div className="app">
      <header>
        <div>
          <h1>⚒ EvalForge</h1>
          <p className="muted">Offline-first prompt, schema &amp; grounding regression suite · deterministic · zero API calls</p>
        </div>
        <div className="presets" role="tablist" aria-label="Presets">
          {PRESETS.map((p, i) => (
            <button key={p.name} role="tab" aria-selected={i === presetIdx} className={i === presetIdx ? 'active' : ''} onClick={() => loadPreset(i)}>
              {p.name}
            </button>
          ))}
        </div>
      </header>

      <section className={`verdict ${cmp.verdict.toLowerCase()}`} aria-live="polite">
        <strong>{cmp.verdict === 'BLOCK' ? '⛔ BLOCK — regressions detected' : cmp.verdict === 'IMPROVED' ? '✅ IMPROVED — safe to ship' : '➖ NEUTRAL — no change'}</strong>
        <span>
          {bundle.name}: {cmp.regressions.length} regression(s) · {cmp.fixes.length} fix(es) · overall {cmp.a.score} → {cmp.b.score} ({cmp.scoreDelta > 0 ? '+' : ''}{cmp.scoreDelta})
        </span>
      </section>

      <div className="grid">
        <section className="panel">
          <h3>Score breakdown</h3>
          <Legend a={cmp.a.name} b={cmp.b.name} />
          <ScoreBreakdown cmp={cmp} />
        </section>
        <section className="panel">
          <h3>Regression delta (B − A)</h3>
          <DeltaBars cmp={cmp} />
          <p className="muted">Pass rate: A {Math.round(cmp.a.passRate * 100)}% → B {Math.round(cmp.b.passRate * 100)}%</p>
        </section>
      </div>

      <section className="panel">
        <h3>Cases</h3>
        <table>
          <thead>
            <tr><th>Case</th><th>A</th><th>B</th><th>Δ</th><th>Flip</th></tr>
          </thead>
          <tbody>
            {cmp.diffs.map((d, i) => (
              <tr key={d.caseId} className={d.caseId === activeId ? 'sel' : ''} onClick={() => setSelected(d.caseId)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSelected(d.caseId)}>
                <td><code>{d.caseId}</code><br /><span className="muted">{d.name}</span></td>
                <td><span className={cmp.a.cases[i].passed ? 'pill pass' : 'pill fail'}>{cmp.a.cases[i].score}</span></td>
                <td><span className={cmp.b.cases[i].passed ? 'pill pass' : 'pill fail'}>{cmp.b.cases[i].score}</span></td>
                <td className={d.scoreDelta < 0 ? 'neg' : d.scoreDelta > 0 ? 'pos' : ''}>{d.scoreDelta > 0 ? '+' : ''}{d.scoreDelta}</td>
                <td><span className={`flip ${d.flip}`}>{d.flip}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {idx >= 0 && (
        <section>
          <h3>Failure-case inspector · <code>{activeId}</code></h3>
          <div className="panel">
            <p><b>Input:</b> {bundle.cases[idx].input || '—'}</p>
            {bundle.cases[idx].context?.map((c, i) => <p key={i} className="muted">[{i + 1}] {c}</p>)}
            {cmp.diffs[idx].newFailures.length > 0 && (
              <p className="neg"><b>New in B:</b> {cmp.diffs[idx].newFailures.length} failure(s) · <b>Resolved:</b> {cmp.diffs[idx].resolvedFailures.length}</p>
            )}
          </div>
          <div className="grid">
            <CasePanel title={`A · ${cmp.a.name}`} res={cmp.a.cases[idx]} output={bundle.variants.A.responses[activeId!]?.output ?? ''} />
            <CasePanel title={`B · ${cmp.b.name}`} res={cmp.b.cases[idx]} output={bundle.variants.B.responses[activeId!]?.output ?? ''} />
          </div>
        </section>
      )}

      <section className="panel">
        <h3>Export report</h3>
        <div className="row">
          <button onClick={() => download('evalforge-report.md', markdown, 'text/markdown')}>Download Markdown</button>
          <button onClick={() => download('evalforge-report.json', json, 'application/json')}>Download JSON</button>
          <button onClick={() => copy('Markdown copied', markdown)}>Copy Markdown</button>
          <span className="muted" aria-live="polite">{copied}</span>
        </div>
      </section>

      <section className="panel">
        <h3>Custom test-case editor</h3>
        <p className="muted">
          Edit the JSON bundle (<code>cases</code> + <code>variants.A/B.responses</code>) or paste your own model outputs, then run. Everything stays in your browser.
        </p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label="Test bundle JSON" />
        <div className="row">
          <button className="primary" onClick={run}>▶ Run evaluation</button>
          <button onClick={() => loadPreset(presetIdx)}>Reset preset</button>
        </div>
        {errors.length > 0 && (
          <ul className="errors" role="alert">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        )}
      </section>

      <footer className="muted">MIT · EvalForge runs 100% client-side. Scores are heuristics, not ground truth — see README failure modes.</footer>
    </div>
  );
}
