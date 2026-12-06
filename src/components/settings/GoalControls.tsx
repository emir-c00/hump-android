import { CircleCheck, OctagonAlert, Snail, TriangleAlert } from 'lucide-react';
import type { GoalType } from '../../types';
import { RATE_LIMITS, RATE_ZONES, rateZone, type RateZoneId } from '../../lib/targets';
import { fmtKg, fmtPct } from '../../lib/format';
import { GOAL_SHORT } from '../../lib/labels';
import { Segmented, cx } from '../ui/primitives';

export const ZONE_COLOR: Record<RateZoneId, string> = {
  slow: '#7d97ad',
  recommended: '#0aac23',
  aggressive: '#fbb315',
  veryAggressive: '#dc3c3d',
};

const ZONE_SHORT: Record<RateZoneId, string> = {
  slow: 'Yavaş',
  recommended: 'Önerilen',
  aggressive: 'Agresif',
  veryAggressive: 'Çok agresif',
};

export function ZoneIcon({ id }: { id: RateZoneId }) {
  const props = { size: 16, 'aria-hidden': true, color: ZONE_COLOR[id] };
  if (id === 'slow') return <Snail {...props} />;
  if (id === 'recommended') return <CircleCheck {...props} />;
  if (id === 'aggressive') return <TriangleAlert {...props} />;
  return <OctagonAlert {...props} />;
}

export function GoalTypePicker({ value, onChange }: { value: GoalType; onChange: (v: GoalType) => void }) {
  return (
    <Segmented
      label="Hedef tipi"
      value={value}
      onChange={onChange}
      options={(['cut', 'maintain', 'bulk'] as GoalType[]).map((g) => ({ value: g, label: GOAL_SHORT[g] }))}
    />
  );
}

/** Agresiflik kaydırıcısı: renkli bölgeler, anlık bölge etiketi */
export function RateSlider({
  goalType,
  value,
  onChange,
  weightKg,
}: {
  goalType: Exclude<GoalType, 'maintain'>;
  value: number;
  onChange: (v: number) => void;
  weightKg: number;
}) {
  const { min, max, step } = RATE_LIMITS[goalType];
  const zones = RATE_ZONES[goalType];
  const zone = rateZone(goalType, value) ?? zones[1];
  const span = max - min;
  const kgPerWeek = (value / 100) * weightKg;

  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <p className="num text-[26px] font-semibold leading-none text-ink">
          {fmtPct(value, 2)}
          <span className="ml-1 text-[15px] font-medium text-ink-2">/ hafta</span>
        </p>
        <p className="num text-[15px] text-ink-2">
          ≈ {goalType === 'cut' ? '−' : '+'}
          {fmtKg(kgPerWeek, 2)} kg / hafta
        </p>
      </div>
      <div className="relative">
        <div className="pointer-events-none absolute left-0 right-0 top-[13px] flex h-1.5 gap-[2px] overflow-hidden rounded-full">
          {zones.map((z) => (
            <div
              key={z.id}
              style={{ width: `${((z.to - z.from) / span) * 100}%`, background: ZONE_COLOR[z.id], opacity: z.id === zone.id ? 1 : 0.38 }}
            />
          ))}
        </div>
        <input
          type="range"
          className="range relative"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label="Diyet agresifliği (haftalık vücut ağırlığı yüzdesi)"
          aria-valuetext={`${fmtPct(value, 2)} haftalık, ${zone.label}`}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </div>
      <div className="mt-0.5 flex text-[11.5px] text-ink-3">
        {zones.map((z) => (
          <span key={z.id} style={{ width: `${((z.to - z.from) / span) * 100}%` }} className={cx('truncate', z.id === zone.id && 'text-ink-2')}>
            {ZONE_SHORT[z.id]}
          </span>
        ))}
      </div>
      <p className="mt-2.5 flex items-center gap-1.5 text-[14px] text-ink">
        <ZoneIcon id={zone.id} />
        {zone.label}
        <span className="text-ink-3">
          ({fmtPct(zone.from, 2)}–{fmtPct(zone.to, 2)})
        </span>
      </p>
    </div>
  );
}
