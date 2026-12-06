import { useMemo, useState } from 'react';
import { PenLine } from 'lucide-react';
import type { AppState, ISODate } from '../../types';
import type { DerivedView } from '../../lib/derive';
import { buildNutritionLog, type NutritionLogDay } from '../../lib/nutritionLog';
import { diffDays, formatShort, WEEKDAYS_SHORT, weekday } from '../../lib/date';
import { fmtKcal } from '../../lib/format';
import { openSheet } from '../../store/store';
import { MACRO_COLOR } from '../strategy/macroColors';
import { Card, KeyGlyph } from '../ui/primitives';

const PAGE = 14;

function dayLabel(date: ISODate, today: ISODate): { main: string; sub: string } {
  const d = diffDays(date, today);
  const sub = WEEKDAYS_SHORT[weekday(date)];
  if (d === 0) return { main: 'Bugün', sub };
  if (d === 1) return { main: 'Dün', sub };
  return { main: formatShort(date), sub };
}

const g = (v: number | null) => (v == null ? '–' : String(Math.round(v)));

function DeficitCell({ day }: { day: NutritionLogDay }) {
  if (day.deficit == null) return <span className="text-ink-3">–</span>;
  if (day.inProgress) return <span className="text-[12.5px] text-ink-3">sürüyor</span>;
  const r = Math.round(day.deficit);
  if (r < 0) return <span className="text-ink-2">fazla {fmtKcal(-r)}</span>;
  return <span className="text-ink">{fmtKcal(r)}</span>;
}

/**
 * Takip sekmesindeki beslenme günlüğü: her gün girilen protein, yağ, karbonhidrat, kalorisi ve tahmini
 * açık. Satıra dokununca o günün kaydı açılır. Açık yargılanmaz; yalnızca enerji dengesini gösterir.
 */
export function NutritionLogCard({ view, state, today }: { view: DerivedView; state: AppState; today: ISODate }) {
  const log = useMemo(() => buildNutritionLog(state.logs, view.result, today), [state.logs, view.result, today]);
  const [limit, setLimit] = useState(PAGE);
  const shown = log.days.slice(0, limit);
  const w = log.last7;

  return (
    <Card id="beslenme-gunlugu" title="Beslenme günlüğü" subtitle="Girdiğin makrolar ve tahmini kalori açığı">
      {log.days.length === 0 ? (
        <div className="rounded-2xl bg-raised px-3.5 py-3">
          <p className="text-[14px] text-ink">Henüz makro girilmedi.</p>
          <p className="mt-0.5 text-[13px] text-ink-2">Protein, yağ ve karbonhidratı girdikçe her gün burada birikir.</p>
          <button
            type="button"
            onClick={() => openSheet('entry', today, 'nutrition')}
            className="mt-2.5 inline-flex h-9 items-center gap-1.5 rounded-full bg-lavender px-3.5 text-[14px] font-medium text-on-lavender hover:bg-lavender-strong"
          >
            <PenLine size={15} aria-hidden="true" />
            Bugünü gir
          </button>
        </div>
      ) : (
        <>
          <table className="num w-full table-fixed text-[13.5px]">
            <colgroup>
              <col />
              <col className="w-[40px]" />
              <col className="w-[34px]" />
              <col className="w-[40px]" />
              <col className="w-[54px]" />
              <col className="w-[68px]" />
            </colgroup>
            <thead>
              <tr className="text-[12px] text-ink-3">
                <th scope="col" className="pb-1.5 text-left font-normal">
                  Gün
                </th>
                {(['protein', 'fat', 'carbs'] as const).map((k) => (
                  <th key={k} scope="col" className="pb-1.5 text-right font-normal">
                    <span className="inline-flex items-center gap-1">
                      <KeyGlyph kind="square" color={MACRO_COLOR[k]} />
                      {k === 'protein' ? 'P' : k === 'fat' ? 'Y' : 'K'}
                    </span>
                  </th>
                ))}
                <th scope="col" className="pb-1.5 text-right font-normal">
                  kcal
                </th>
                <th scope="col" className="pb-1.5 text-right font-normal">
                  Açık
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line border-t border-line">
              {shown.map((d) => {
                const label = dayLabel(d.date, today);
                const skipped = d.status === 'skipped';
                return (
                  <tr key={d.date} onClick={() => openSheet('entry', d.date, 'nutrition')} className="cursor-pointer hover:bg-raised">
                    <td className="py-2.5 pr-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openSheet('entry', d.date, 'nutrition');
                        }}
                        aria-label={`${label.main} kaydını düzenle`}
                        className="text-left"
                      >
                        <span className="text-ink">{label.main}</span> <span className="text-[12px] text-ink-3">{label.sub}</span>
                      </button>
                    </td>
                    {skipped ? (
                      <td colSpan={4} className="py-2.5 text-right text-[12.5px] text-ink-3">
                        eksik sayıldı
                      </td>
                    ) : (
                      <>
                        <td className="py-2.5 text-right text-ink">{g(d.protein)}</td>
                        <td className="py-2.5 text-right text-ink">{g(d.fat)}</td>
                        <td className="py-2.5 text-right text-ink">{g(d.carbs)}</td>
                        <td className="py-2.5 text-right font-semibold text-ink">
                          {d.calories != null ? `${d.status === 'estimated' ? '~' : ''}${fmtKcal(d.calories)}` : '–'}
                        </td>
                      </>
                    )}
                    <td className="py-2.5 text-right">
                      <DeficitCell day={d} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {log.days.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((l) => l + PAGE)}
              className="mt-2 h-10 w-full rounded-full bg-raised text-[14px] text-ink hover:bg-hover"
            >
              Daha eski günler ({log.days.length - limit})
            </button>
          )}
          <p className="mt-3 text-[12.5px] leading-snug text-ink-3">
            {w ? (
              <>
                Son 7 günde ortalama <span className="num text-ink-2">{fmtKcal(Math.abs(w.avgDeficit))} kcal</span>{' '}
                {w.avgDeficit >= 0 ? 'açık' : 'fazla'}, toplam <span className="num text-ink-2">{fmtKcal(Math.abs(w.totalDeficit))} kcal</span>.{' '}
              </>
            ) : null}
            Açık = o günün tahmini harcaması − yediğin. Bugün, gün bitmediği için toplama katılmaz.
          </p>
        </>
      )}
    </Card>
  );
}
