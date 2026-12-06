import { useId } from 'react';
import { TriangleAlert } from 'lucide-react';
import { CARB_FAT_PRESETS, CARB_SHARE_LIMITS, clampCarbShare, fatCheck, FAT_MIN_G_PER_KG, FAT_MIN_PCT, presetFor } from '../../lib/targets';
import { fmtKcal, fmtPct, fmtPctPoss } from '../../lib/format';
import { cx, KeyGlyph } from '../ui/primitives';
import { MACRO_COLOR } from '../strategy/macroColors';

export interface DayType {
  /** "Ortalama gün", "Normal gün", "Yüksek gün" */
  label: string;
  calories: number;
  /** Haftada kaç gün (döngüde) */
  count?: number;
}

interface Split {
  type: DayType;
  rest: number;
  carbs: number;
  fat: number;
}

const g1 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });

/**
 * Protein sabitlendikten sonra kalan kalorinin karbonhidrat ve yağ arasında paylaşımı.
 * Solda yağ (sarı), sağda karbonhidrat (yeşil); kaydırıcı sağa gittikçe karbonhidrat artar.
 * Kalori döngüsünde her gün tipi kendi kalan kalorisini aynı oranla böler, protein sabit kalır.
 */
export function CarbFatSplit({
  value,
  onChange,
  proteinG,
  average,
  dayTypes,
  bodyWeightKg,
}: {
  /** Kalan kalorinin karbonhidrata giden yüzdesi */
  value: number;
  onChange: (carbSharePct: number) => void;
  proteinG: number;
  /** Ortalama gün (kaydırıcının yanındaki değerler bu güne göre) */
  average: DayType;
  /** Döngü açıksa normal ve yüksek gün; kapalıysa boş */
  dayTypes: DayType[];
  bodyWeightKg: number | null;
}) {
  const id = useId();
  const carbPct = clampCarbShare(value);
  const fatPct = 100 - carbPct;
  const proteinKcal = proteinG * 4;
  const split = (type: DayType): Split => {
    const rest = Math.max(0, type.calories - proteinKcal);
    return { type, rest, carbs: Math.round((rest * carbPct) / 100 / 4), fat: Math.round((rest * fatPct) / 100 / 9) };
  };
  const avg = split(average);
  const rows = dayTypes.map(split);
  // Güvenlik kontrolü en az yağ alınan gün tipine göre
  const lowest = [avg, ...rows].reduce((a, b) => (b.fat < a.fat ? b : a));
  const check = fatCheck(lowest.fat, lowest.type.calories, bodyWeightKg);
  const maxCarbs = Math.max(avg.carbs, ...rows.map((r) => r.carbs));
  const active = presetFor(carbPct);

  return (
    <div className="space-y-3" role="group" aria-labelledby={`${id}-title`}>
      <div>
        <h3 id={`${id}-title`} className="text-[15px] font-semibold text-ink">
          Karbonhidrat ve yağ dağılımı
        </h3>
        <p className="mt-0.5 text-[13px] leading-snug text-ink-2">
          Protein sabit: <span className="num text-ink">{Math.round(proteinG)} g</span> ({fmtKcal(proteinKcal)} kcal). Kalan{' '}
          <span className="num text-ink">{fmtKcal(avg.rest)} kcal</span> karbonhidrat (4 kcal/g) ve yağ (9 kcal/g) arasında bölünür.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Hazır dağılımlar">
        {CARB_FAT_PRESETS.map((p) => {
          const on = active?.id === p.id;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(p.carbPct)}
              className={cx(
                'rounded-2xl border px-3 py-2.5 text-left transition-colors',
                on ? 'border-lavender/70 bg-lavender-soft' : 'border-line bg-raised hover:bg-hover',
              )}
            >
              <span className="block text-[14px] font-semibold leading-tight text-ink">{p.name}</span>
              <span className="num mt-0.5 block text-[12.5px] text-ink-2">
                Karb {fmtPct(p.carbPct, 0)}, yağ {fmtPct(100 - p.carbPct, 0)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="rounded-2xl bg-raised px-3.5 pb-3 pt-3">
        <div className="flex items-end justify-between gap-3" aria-live="polite">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: MACRO_COLOR.fat }}>
              <KeyGlyph kind="square" color={MACRO_COLOR.fat} /> Yağ
            </p>
            <p className="num text-[26px] font-semibold leading-tight" style={{ color: MACRO_COLOR.fat }}>
              {fmtPct(fatPct, 0)}
            </p>
            <p className="num text-[14px] text-ink">{avg.fat} g</p>
          </div>
          <p className="pb-1 text-center text-[12px] leading-tight text-ink-3">
            {average.label}
            <span className="num block">{fmtKcal(average.calories)} kcal</span>
          </p>
          <div className="text-right">
            <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: MACRO_COLOR.carbs }}>
              Karbonhidrat <KeyGlyph kind="square" color={MACRO_COLOR.carbs} />
            </p>
            <p className="num text-[26px] font-semibold leading-tight" style={{ color: MACRO_COLOR.carbs }}>
              {fmtPct(carbPct, 0)}
            </p>
            <p className="num text-[14px] text-ink">{avg.carbs} g</p>
          </div>
        </div>

        <input
          id={`${id}-range`}
          type="range"
          className="range mt-1"
          min={CARB_SHARE_LIMITS.min}
          max={CARB_SHARE_LIMITS.max}
          step={1}
          value={carbPct}
          onChange={(e) => onChange(clampCarbShare(Number(e.target.value)))}
          aria-label="Karbonhidrat ve yağ oranı: sağa kaydırdıkça karbonhidrat artar"
          aria-valuetext={`Karbonhidrat yüzde ${carbPct}, ${avg.carbs} gram; yağ yüzde ${fatPct}, ${avg.fat} gram`}
          style={{
            background: `linear-gradient(to right, ${MACRO_COLOR.fat}, ${MACRO_COLOR.carbs}) center / 100% 6px no-repeat`,
            borderRadius: 999,
          }}
        />
        <div className="relative h-3" aria-hidden="true">
          {CARB_FAT_PRESETS.map((p) => (
            <span
              key={p.id}
              className={cx('absolute top-0 h-2 w-0.5 -translate-x-1/2 rounded-full', active?.id === p.id ? 'bg-ink' : 'bg-line-strong')}
              style={{ left: `calc(13px + (100% - 26px) * ${(p.carbPct - CARB_SHARE_LIMITS.min) / (CARB_SHARE_LIMITS.max - CARB_SHARE_LIMITS.min)})` }}
            />
          ))}
        </div>
        <div className="flex justify-between text-[12px] text-ink-3">
          <span>Sola: daha çok yağ</span>
          <span>Sağa: daha çok karbonhidrat</span>
        </div>
      </div>

      {check.low && (
        <div role="status" className="flex items-start gap-2.5 rounded-2xl border border-warning/35 bg-warning/10 px-3.5 py-3">
          <TriangleAlert size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-warning" />
          <p className="text-[13.5px] leading-snug text-ink">
            Hormonal sağlık için yağ oranını çok düşük tutmaman önerilir.
            <span className="mt-1 block text-[12.5px] text-ink-2">
              {lowest.type.label}de {lowest.fat} g yağ var:{' '}
              {check.gPerKg != null && (
                <span className={check.lowPerKg ? 'text-ink' : undefined}>kilo başına {g1.format(check.gPerKg)} g</span>
              )}
              {check.gPerKg != null && ', '}
              <span className={check.lowPct ? 'text-ink' : undefined}>kalorinin {fmtPctPoss(check.pct, 0)}</span>. Önerilen alt sınır kilo başına{' '}
              {g1.format(FAT_MIN_G_PER_KG)} g ve kalorinin {fmtPctPoss(FAT_MIN_PCT, 0)} (Helms ve ark. 2014: yağ kalorinin %15–30’u).
            </span>
          </p>
        </div>
      )}
      {carbPct <= 10 && maxCarbs > 50 && (
        <p className="text-[12.5px] leading-snug text-ink-2">
          Ketozis için genellikle günde 50 g’ın altında karbonhidrat hedeflenir; bu planda en yüksek gün {maxCarbs} g. Gerekirse kaydırıcıyı biraz daha sola al.
        </p>
      )}

      {rows.length > 0 && (
        <table className="w-full text-[13.5px]">
          <caption className="mb-1 text-left text-[13px] text-ink-2">Döngüde her gün kendi kalan kalorisini aynı oranla böler; protein sabit kalır.</caption>
          <thead>
            <tr className="text-[12px] text-ink-3">
              <th scope="col" className="py-1 text-left font-medium">Gün</th>
              <th scope="col" className="py-1 text-right font-medium">kcal</th>
              <th scope="col" className="py-1 text-right font-medium">
                <span className="inline-flex items-center gap-1">
                  <KeyGlyph kind="square" color={MACRO_COLOR.protein} /> P
                </span>
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                <span className="inline-flex items-center gap-1">
                  <KeyGlyph kind="square" color={MACRO_COLOR.fat} /> Y
                </span>
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                <span className="inline-flex items-center gap-1">
                  <KeyGlyph kind="square" color={MACRO_COLOR.carbs} /> K
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.type.label} className="border-t border-line">
                <th scope="row" className="py-1.5 text-left font-normal text-ink-2">
                  {r.type.label}
                  {r.type.count != null && <span className="text-ink-3"> ×{r.type.count}</span>}
                </th>
                <td className="num py-1.5 text-right text-ink">{fmtKcal(r.type.calories)}</td>
                <td className="num py-1.5 text-right text-ink">{Math.round(proteinG)} g</td>
                <td className="num py-1.5 text-right text-ink">{r.fat} g</td>
                <td className="num py-1.5 text-right text-ink">{r.carbs} g</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
