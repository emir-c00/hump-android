import { CONFIDENCE_LABEL } from '../../lib/labels';

function arcPath(cx: number, cy: number, r: number, s1: number, s2: number) {
  const a1 = ((180 - 1.8 * s1) * Math.PI) / 180;
  const a2 = ((180 - 1.8 * s2) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(a1);
  const y1 = cy - r * Math.sin(a1);
  const x2 = cx + r * Math.cos(a2);
  const y2 = cy - r * Math.sin(a2);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export function ConfidenceGauge({ score, level }: { score: number; level: 'low' | 'medium' | 'high' }) {
  const cx = 60;
  const cy = 58;
  const r = 46;
  const segments: { from: number; to: number; id: 'low' | 'medium' | 'high'; opacity: number }[] = [
    { from: 0, to: 55, id: 'low', opacity: 0.35 },
    { from: 55, to: 85, id: 'medium', opacity: 0.6 },
    { from: 85, to: 100, id: 'high', opacity: 1 },
  ];
  const angle = ((180 - 1.8 * Math.max(0, Math.min(100, score))) * Math.PI) / 180;
  const nx = cx + (r - 14) * Math.cos(angle);
  const ny = cy - (r - 14) * Math.sin(angle);
  return (
    <svg width="120" height="70" viewBox="0 0 120 70" role="img" aria-label={`Güven skoru ${score}/100, ${CONFIDENCE_LABEL[level]}`}>
      {segments.map((s) => (
        <path
          key={s.id}
          d={arcPath(cx, cy, r, s.from + (s.from ? 1.2 : 0), s.to - (s.to < 100 ? 1.2 : 0))}
          fill="none"
          stroke="#a99cf6"
          strokeOpacity={s.id === level ? 1 : s.opacity * 0.45}
          strokeWidth={9}
          strokeLinecap="butt"
        />
      ))}
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="#e8edf2" strokeWidth={2.5} strokeLinecap="round" />
      <circle cx={cx} cy={cy} r={4.5} fill="#e8edf2" stroke="#141416" strokeWidth={2} />
    </svg>
  );
}
