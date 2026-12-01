import { DIMENSIONS, type Comparison } from '../engine/types';

const COLOR_A = '#6ea8fe';
const COLOR_B = '#f6a94b';

/** Grouped bars: Variant A vs B score (0-100) for overall + each dimension. */
export function ScoreBreakdown({ cmp }: { cmp: Comparison }) {
  const rows = [
    { label: 'overall', a: cmp.a.score, b: cmp.b.score },
    ...DIMENSIONS.map((d) => ({ label: d, a: cmp.a.dimensionScores[d], b: cmp.b.dimensionScores[d] })),
  ];
  const W = 560;
  const left = 90;
  const bw = W - left - 50;
  const rowH = 46;
  return (
    <svg viewBox={`0 0 ${W} ${rows.length * rowH + 30}`} role="img" aria-label="Score breakdown for variant A versus variant B" className="chart">
      {[0, 25, 50, 75, 100].map((t) => (
        <g key={t}>
          <line x1={left + (t / 100) * bw} x2={left + (t / 100) * bw} y1={4} y2={rows.length * rowH + 6} stroke="#2b3342" />
          <text x={left + (t / 100) * bw} y={rows.length * rowH + 22} fill="#7d8aa0" fontSize="10" textAnchor="middle">{t}</text>
        </g>
      ))}
      {rows.map((r, i) => {
        const y = 10 + i * rowH;
        return (
          <g key={r.label}>
            <text x={left - 10} y={y + 20} fill="#c9d3e3" fontSize="12" textAnchor="end">{r.label}</text>
            <rect x={left} y={y} width={(r.a / 100) * bw} height={14} rx={3} fill={COLOR_A} />
            <text x={left + (r.a / 100) * bw + 5} y={y + 11} fill="#c9d3e3" fontSize="10">{r.a}</text>
            <rect x={left} y={y + 17} width={(r.b / 100) * bw} height={14} rx={3} fill={COLOR_B} />
            <text x={left + (r.b / 100) * bw + 5} y={y + 28} fill="#c9d3e3" fontSize="10">{r.b}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Diverging bars: B minus A. Red = regression, green = improvement. */
export function DeltaBars({ cmp }: { cmp: Comparison }) {
  const rows = [
    { label: 'overall', v: cmp.scoreDelta },
    ...DIMENSIONS.map((d) => ({ label: d, v: cmp.dimensionDeltas[d] })),
  ];
  const max = Math.max(10, ...rows.map((r) => Math.abs(r.v)));
  const W = 560;
  const mid = 90 + (W - 90 - 40) / 2;
  const half = (W - 90 - 40) / 2;
  const rowH = 34;
  return (
    <svg viewBox={`0 0 ${W} ${rows.length * rowH + 14}`} role="img" aria-label="Regression delta bars, B minus A" className="chart">
      <line x1={mid} x2={mid} y1={0} y2={rows.length * rowH + 6} stroke="#7d8aa0" />
      {rows.map((r, i) => {
        const y = 8 + i * rowH;
        const w = (Math.abs(r.v) / max) * half;
        const color = r.v < 0 ? '#ef5b6b' : r.v > 0 ? '#4cc38a' : '#7d8aa0';
        return (
          <g key={r.label}>
            <text x={80} y={y + 16} fill="#c9d3e3" fontSize="12" textAnchor="end">{r.label}</text>
            <rect x={r.v < 0 ? mid - w : mid} y={y + 2} width={Math.max(w, 1.5)} height={18} rx={3} fill={color} />
            <text x={r.v < 0 ? mid - w - 5 : mid + w + 5} y={y + 16} fill="#c9d3e3" fontSize="11" textAnchor={r.v < 0 ? 'end' : 'start'}>
              {r.v > 0 ? `+${r.v}` : r.v}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export const Legend = ({ a, b }: { a: string; b: string }) => (
  <div className="legend">
    <span><i style={{ background: COLOR_A }} /> A · {a}</span>
    <span><i style={{ background: COLOR_B }} /> B · {b}</span>
  </div>
);
