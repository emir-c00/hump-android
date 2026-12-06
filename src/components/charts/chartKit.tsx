import type { ReactNode } from 'react';
import { KeyGlyph } from '../ui/primitives';

/**
 * Grafik renkleri (antrasit kart yüzeyi #141416 için doğrulandı: tartı = koyu mor, trend = açık mor,
 * tahmini gerçek = kehribar; tüm komşu çiftlerde renk körlüğü ΔE ≥ 17, yüzeye karşıtlık ≥ 3:1).
 */
export const C = {
  surface: '#141416',
  grid: 'rgba(255,255,255,0.07)',
  axis: 'rgba(255,255,255,0.16)',
  tick: '#8a8a94',
  scale: '#6a42c8',
  trend: '#9f84ee',
  energy: '#dc831e',
  lavender: '#9c81f7',
  neutral: '#8a8a94',
  avg: '#0e9e73',
};

export const tickStyle = {
  fill: C.tick,
  fontSize: 12,
  fontFamily: '"Barlow Semi Condensed", Barlow, system-ui, sans-serif',
};

/** Okunaklı eksen adımları (1, 2, 2,5, 5 × 10ⁿ) */
export function niceTicks(min: number, max: number, target = 4): { domain: [number, number]; ticks: number[]; step: number } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { domain: [0, 1], ticks: [0, 1], step: 1 };
  let lo = min;
  let hi = max;
  if (hi - lo < 1e-6) {
    lo -= 1;
    hi += 1;
  }
  const raw = (hi - lo) / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Number(v.toFixed(6)));
  return { domain: [start, end], ticks, step };
}

export interface TooltipRow {
  kind: Parameters<typeof KeyGlyph>[0]['kind'];
  color: string;
  label: string;
  value: string;
}

/** Değer önde (güçlü), etiket arkada; satırlar çizgi anahtarıyla */
export function TooltipBox({ title, rows, footer }: { title: string; rows: TooltipRow[]; footer?: ReactNode }) {
  return (
    <div className="pointer-events-none min-w-[168px] rounded-xl border border-line-strong bg-[#101820]/95 px-3 py-2.5 shadow-lg">
      <p className="mb-1.5 text-[12.5px] text-ink-2">{title}</p>
      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-2">
            <KeyGlyph kind={r.kind} color={r.color} />
            <span className="num text-[16px] font-semibold text-ink">{r.value}</span>
            <span className="text-[12.5px] text-ink-2">{r.label}</span>
          </li>
        ))}
      </ul>
      {footer && <div className="mt-2 border-t border-line pt-2 text-[12.5px] text-ink-2">{footer}</div>}
    </div>
  );
}

/** Recharts tooltip içeriğinden satır verisini güvenle al */
export function rowFromPayload<T>(payload: unknown): T | null {
  if (!Array.isArray(payload) || payload.length === 0) return null;
  const first = payload[0] as { payload?: T } | undefined;
  return first?.payload ?? null;
}

export function ChartEmpty({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-line px-6 text-center text-[14px] text-ink-3">
      {children}
    </div>
  );
}
