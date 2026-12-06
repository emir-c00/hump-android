import { useMemo } from 'react';
import { TriangleAlert } from 'lucide-react';
import type { AppState, ISODate } from '../../types';
import type { DerivedView } from '../../lib/derive';
import { estimateBodyComp, fatBurnedSince } from '../../lib/bodyComp';
import { explainBodyComp } from '../../lib/explain';
import { formatDayMonth } from '../../lib/date';
import { fmtKcal, fmtKg, fmtPctPoss } from '../../lib/format';
import { CalcList } from '../ui/Calc';
import { Card } from '../ui/primitives';
import { MACRO_COLOR } from './macroColors';

const FAT = MACRO_COLOR.fat;

/** 95 → "95", 92,5 → "92,5" */
const kgText = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : fmtKg(v));

/** "%21–23" ya da tek değer "%22" */
function pctRange(a: number, b: number): string {
  const lo = Math.round(Math.min(a, b));
  const hi = Math.round(Math.max(a, b));
  return lo === hi ? `%${lo}` : `%${lo}–${hi}`;
}

/**
 * Strateji'nin en üstündeki küçük motivasyon kartı (kilo verme hedefinde): şimdiye kadar yakılan
 * tahmini yağ, yakılacak yağın ne kadarının tamamlandığı, hedef kilona kalan ve hedef kilodaki tahmini
 * yağ oranı tek cümleyle. Hesabın tamamı açılır dökümde.
 */
export function ProgressCard({ view, state, today }: { view: DerivedView; state: AppState; today: ISODate }) {
  const profile = state.profile;
  const cut = state.goal.goalType === 'cut';
  const goalWeight = profile?.goalWeightKg ?? 0;
  const est = useMemo(
    () => (profile && cut ? estimateBodyComp(profile, view.result, view.currentWeight, { type: 'cut', weightKg: goalWeight }) : null),
    [profile, cut, view.result, view.currentWeight, goalWeight],
  );
  const since = view.goal?.startDate ?? profile?.startDate ?? today;
  const burned = useMemo(() => (est ? fatBurnedSince(view.result, est.anchor, since, today) : null), [est, view.result, since, today]);
  if (!profile || !est || !burned) return null;

  const remainingKg = view.currentWeight - goalWeight;
  const reached = remainingKg <= 0.05;
  const g = reached ? null : est.goal;
  const fat = Math.max(0, burned.fatKg);
  const goalFat = g ? (g.high.fatKg + g.low.fatKg) / 2 : null;
  const toBurn = goalFat != null ? Math.max(0, burned.fatMass0 - goalFat) : 0;
  const pct = toBurn > 0 ? Math.min(100, (fat / toBurn) * 100) : 0;
  const band = g && est.goalBand ? est.goalBand : est.currentBand;
  const calc = explainBodyComp({ est, burned, anchorDate: formatDayMonth(est.anchor.date) });

  const caption =
    burned.days === 0
      ? 'Makrolarını girdikçe burada birikir.'
      : burned.fatKg > 0
        ? `${burned.days} kayıtlı günde ${fmtKcal(burned.totalDeficit)} kcal açık.`
        : `${burned.days} kayıtlı günde net ${fmtKcal(-burned.totalDeficit)} kcal fazla; şimdilik yağ kaybı yok.`;

  return (
    <Card id="ilerleme-karti" title="İlerlemen" aside={`${formatDayMonth(since)} – bugün`}>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="num text-[30px] font-semibold leading-none text-ink">
            {fmtKg(fat, 2)}
            <span className="ml-1 text-[15px] font-medium text-ink-2">kg</span>
          </p>
          <p className="mt-1 text-[13px] text-ink-2">yağ yaktın</p>
        </div>
        <div className="text-right">
          <p className="num text-[30px] font-semibold leading-none text-ink">
            {reached ? '0' : fmtKg(remainingKg)}
            <span className="ml-1 text-[15px] font-medium text-ink-2">kg</span>
          </p>
          <p className="mt-1 text-[13px] text-ink-2">{reached ? 'hedef kilona ulaştın' : 'hedef kilona kaldı'}</p>
        </div>
      </div>

      {toBurn > 0 && (
        <div className="mt-3">
          <div
            role="progressbar"
            aria-label="Yakılacak yağın tamamlanan kısmı"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(pct)}
            className="h-2 w-full overflow-hidden rounded-full bg-hover"
          >
            <div className="h-full rounded-full" style={{ width: `${pct}%`, minWidth: fat > 0 ? 4 : 0, background: FAT }} />
          </div>
          <p className="mt-1.5 text-[12.5px] text-ink-3">
            Yakılacak ≈{Math.round(toBurn)} kg yağın <span className="num text-ink-2">{fmtPctPoss(pct, 0)}</span> tamam. {caption}
          </p>
        </div>
      )}
      {toBurn <= 0 && <p className="mt-2 text-[12.5px] text-ink-3">{caption}</p>}

      <p className="mt-3 border-t border-line pt-3 text-[14px] leading-snug text-ink-2">
        {g ? (
          <>
            {kgText(g.weightKg)} kg’da tahmini yağ oranın{' '}
            <span className="num font-semibold text-ink">{pctRange(g.low.bodyFatPct, g.high.bodyFatPct)}</span>
          </>
        ) : (
          <>
            Tahmini yağ oranın <span className="num font-semibold text-ink">{pctRange(est.current.bodyFatPct, est.current.bodyFatPct)}</span>
          </>
        )}
        {est.anchor.source === 'bmi' ? ' (BMI’den kaba tahmin)' : ''}: {band.summary}
      </p>
      {band.belowHealthy && (
        <p className="mt-2 flex gap-2 text-[13px] leading-snug text-ink">
          <TriangleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-warning" />
          Bu oran sağlıklı kabul edilen aralığın altında; hedef kilonu bir hekim ya da diyetisyenle değerlendir.
        </p>
      )}
      <div className="mt-3">
        <CalcList title="Nasıl hesaplandı?" lines={calc.lines} sources={calc.sources} defaultOpen={false} />
      </div>
    </Card>
  );
}
