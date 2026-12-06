import { ArrowUp } from 'lucide-react';
import type { WeekPlan, WeekPlanDay } from '../../lib/weekPlan';
import { formatDayMonth, WEEKDAYS_LONG, WEEKDAYS_SHORT, weekday } from '../../lib/date';
import { fmtKcal } from '../../lib/format';
import { cx } from '../ui/primitives';
import { KCAL_PILL, MACRO_COLOR, MACRO_LETTER, ON_DATA } from './macroColors';
import { blockHeights } from './blockHeights';

const BAR_MAX = { full: 188, compact: 124 } as const;
const GAP = 2;
/** Gram etiketinin sığdığı en küçük blok yüksekliği; daha küçük bloklar bu yüksekliğe büyütülür */
const LABEL_MIN = 16;

type MacroKey = 'protein' | 'fat' | 'carbs';
const ORDER: MacroKey[] = ['protein', 'fat', 'carbs'];

function kcalOf(d: WeekPlanDay, key: MacroKey) {
  return key === 'fat' ? d.fat * 9 : d[key] * 4;
}

function Column({
  day,
  maxKcal,
  barMax,
  selected,
  onSelect,
}: {
  day: WeekPlanDay;
  maxKcal: number;
  barMax: number;
  selected: boolean;
  /** Yoksa sütun yalnızca gösterir (canlı önizleme) */
  onSelect?: () => void;
}) {
  const height = Math.max(48, (barMax * day.calories) / maxKcal);
  const parts = ORDER.map((key) => ({ key, kcal: kcalOf(day, key) })).filter((p) => p.kcal > 0);
  const usable = height - GAP * Math.max(0, parts.length - 1);
  const heights = blockHeights(
    parts.map((p) => p.kcal),
    usable,
    LABEL_MIN,
  );
  const high = day.kind === 'high';
  const Tag = onSelect ? 'button' : 'div';
  const label = `${WEEKDAYS_LONG[weekday(day.date)]} ${formatDayMonth(day.date)}: ${fmtKcal(day.calories)} kcal, protein ${day.protein} g, yağ ${day.fat} g, karbonhidrat ${day.carbs} g${
    high ? ', yüksek kalori günü' : ''
  }${day.isToday ? ', bugün' : ''}`;

  return (
    <Tag
      {...(onSelect ? { type: 'button' as const, onClick: onSelect, 'aria-pressed': selected } : { role: 'img' })}
      aria-label={label}
      className={cx(
        'group flex w-full min-w-0 flex-col items-center rounded-2xl px-0.5 pb-1.5 pt-2 transition-colors',
        onSelect && (selected ? 'bg-raised' : 'hover:bg-raised/60'),
      )}
    >
      <span
        className="num tabnum mb-1.5 rounded-full px-1.5 py-[3px] text-[12px] font-semibold leading-none"
        style={{ background: KCAL_PILL, color: ON_DATA }}
      >
        {fmtKcal(day.calories)}
      </span>
      <span className="flex w-full flex-col justify-end" style={{ height: barMax }} aria-hidden="true">
        <span className="flex w-full flex-col" style={{ height, gap: GAP }}>
          {parts.map((p, i) => {
            const h = heights[i];
            const grams = day[p.key];
            return (
              <span
                key={p.key}
                className={cx(
                  'flex w-full items-center justify-center overflow-hidden transition-[height] duration-150 ease-out motion-reduce:transition-none',
                  i === 0 ? 'rounded-t-[7px] rounded-b-[3px]' : i === parts.length - 1 ? 'rounded-t-[3px] rounded-b-[2px]' : 'rounded-[3px]',
                )}
                style={{ height: h, background: MACRO_COLOR[p.key], color: ON_DATA }}
              >
                {h >= LABEL_MIN && (
                  <span className="num whitespace-nowrap text-[12px] font-semibold leading-none">
                    {grams}
                    <span className="ml-[2px] text-[10.5px] font-medium">{MACRO_LETTER[p.key]}</span>
                  </span>
                )}
              </span>
            );
          })}
        </span>
      </span>
      <span
        className={cx(
          'mt-2 inline-flex h-6 items-center gap-0.5 rounded-full px-1.5 text-[12.5px] font-medium leading-none',
          day.isToday ? 'bg-ink text-night' : selected ? 'text-ink' : 'text-ink-2',
        )}
      >
        {WEEKDAYS_SHORT[weekday(day.date)]}
        {high && <ArrowUp size={11} strokeWidth={2.75} aria-hidden="true" />}
      </span>
    </Tag>
  );
}

/**
 * Haftalık besin stratejisi: Pazartesi'den Pazar'a yığılmış sütunlar. Sütun yüksekliği o günün
 * kalorisiyle orantılı (yüksek günler daha uzun); bloklar makroların kalori payı (P×4, Y×9, K×4).
 * Etiketi sığmayacak kadar küçük bloklar okunabilir en küçük yüksekliğe büyütülür.
 */
export function ProgramChart({
  week,
  selected,
  onSelect,
  compact = false,
}: {
  week: WeekPlan;
  selected: string;
  /** Yoksa grafik yalnızca gösterir */
  onSelect?: (date: string) => void;
  /** Ayar ekranlarındaki canlı önizleme: daha kısa sütunlar, lejantsız */
  compact?: boolean;
}) {
  const maxKcal = Math.max(...week.days.map((d) => d.calories), 1);
  const barMax = compact ? BAR_MAX.compact : BAR_MAX.full;
  return (
    <div>
      <ul className="grid grid-cols-7 gap-1" aria-label="Haftalık program: günlük kalori ve makrolar">
        {week.slots.map((slot) => (
          <li key={slot.date} className="min-w-0">
            {slot.day ? (
              <Column
                day={slot.day}
                maxKcal={maxKcal}
                barMax={barMax}
                selected={selected === slot.date}
                onSelect={onSelect ? () => onSelect(slot.date) : undefined}
              />
            ) : (
              <div className="flex flex-col items-center px-0.5 pb-1.5 pt-2" aria-label={`${WEEKDAYS_LONG[weekday(slot.date)]}: program öncesi`}>
                <span className="mb-1.5 h-[18px] text-[12px] text-ink-3">–</span>
                <span className="flex w-full flex-col justify-end" style={{ height: barMax }}>
                  <span className="h-10 w-full rounded-[7px] border border-dashed border-line-strong" />
                </span>
                <span className="mt-2 inline-flex h-6 items-center px-1.5 text-[12.5px] text-ink-3">{WEEKDAYS_SHORT[weekday(slot.date)]}</span>
              </div>
            )}
          </li>
        ))}
      </ul>
      {!compact && (
      <ul className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-ink-2" aria-label="Lejant">
        {ORDER.map((k) => (
          <li key={k} className="inline-flex items-center gap-1.5">
            <svg width="12" height="12" aria-hidden="true">
              <rect x="1" y="1" width="10" height="10" rx="3" fill={MACRO_COLOR[k]} />
            </svg>
            {k === 'protein' ? 'Protein (P)' : k === 'fat' ? 'Yağ (Y)' : 'Karbonhidrat (K)'}
          </li>
        ))}
        <li className="inline-flex items-center gap-1">
          <ArrowUp size={13} strokeWidth={2.5} aria-hidden="true" /> Yüksek gün
        </li>
      </ul>
      )}
    </div>
  );
}
