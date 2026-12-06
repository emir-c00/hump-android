import { Coffee } from 'lucide-react';
import type { AppState, GoalType, Profile } from '../../types';
import type { DerivedView } from '../../lib/derive';
import { plannedEta } from '../../lib/analytics';
import { addDays, formatDayMonth, formatLong } from '../../lib/date';
import { explainTarget } from '../../lib/explain';
import { energyBreakdown } from '../../lib/formulas';
import { RATE_LIMITS } from '../../lib/targets';
import { endDietBreak, setDietBreakWeeks, startDietBreak } from '../../lib/state';
import { setState, showToast } from '../../store/store';
import { LiveNumber } from '../ui/Field';
import { CalcList } from '../ui/Calc';
import { Card, InfoNote, Segmented, Toggle } from '../ui/primitives';
import { GoalTypePicker, RateSlider } from '../settings/GoalControls';
import { completeProfile, type SetupChange, type SetupModel } from './model';

/** Hedef tipi, diyet arası, agresiflik, kalori tabanı ve canlı kalori hesabı */
export function GoalSetupCard({
  model,
  onChange,
  state,
  view,
  today,
}: {
  model: SetupModel;
  onChange: (c: SetupChange) => void;
  state: AppState;
  view: DerivedView | null;
  today: string;
}) {
  const g = model.goal;
  const p = model.profile;
  const live = !!view;
  const weightKg = live ? view.currentWeight : p.startWeightKg;
  const complete = completeProfile(p);

  const formulaTdee = complete ? energyBreakdown(complete, complete.startWeightKg).tdee : null;
  const tdee = live ? (view.plan?.tdee ?? view.result.today.tdee) : formulaTdee;
  const tdeeLabel = live && view.result.today.phase !== 'calibrating' ? 'adaptif TDEE' : 'başlangıç TDEE';
  const breakActive = live && view.dietBreakActive;
  const effectiveType: GoalType = breakActive ? 'maintain' : g.goalType;

  const setType = (goalType: GoalType) => {
    const lim = goalType === 'maintain' ? null : RATE_LIMITS[goalType];
    const ratePct = lim ? Math.min(lim.max, Math.max(lim.min, goalType === 'bulk' && g.goalType !== 'bulk' ? 0.25 : g.ratePct)) : g.ratePct;
    onChange({ kind: 'goal', patch: { goalType, ratePct } });
  };

  const explained =
    tdee != null && weightKg != null
      ? explainTarget({ tdee, tdeeLabel, goalType: effectiveType, ratePct: g.ratePct, weightKg, floor: g.calorieFloor })
      : null;

  const etaProfile: Profile | null = complete ? { ...complete, startDate: state.profile?.startDate ?? today } : null;
  const eta =
    etaProfile && tdee != null && weightKg != null
      ? plannedEta({
          profile: etaProfile,
          goalType: g.goalType,
          ratePct: g.ratePct,
          calorieFloor: g.calorieFloor,
          tdee,
          currentWeight: weightKg,
          today,
          dietBreak: breakActive ? state.dietBreak : null,
        })
      : null;
  const etaText = !eta
    ? null
    : eta.status === 'ok' && eta.date
      ? `${formatLong(eta.date)} (${Math.max(1, Math.round((eta.days ?? 0) / 7))} hafta)`
      : eta.status === 'reached'
        ? 'Hedef kiloya ulaşıldı'
        : eta.status === 'maintain'
          ? 'Koruma modunda tarih yok'
          : 'Bu ayarla ulaşılamıyor';

  return (
    <Card id="hedef" title="Hedef ve agresiflik" subtitle="Hedef tipi, haftalık hız ve güvenlik sınırı">
      <div className="space-y-4">
        <GoalTypePicker value={g.goalType} onChange={setType} />

        {live && g.goalType !== 'maintain' && (
          <div className="rounded-2xl bg-raised p-3.5">
            <Toggle
              checked={breakActive}
              onChange={(on) => {
                setState((s) => (on ? startDietBreak(s, 2, today) : endDietBreak(s, today)));
                showToast(on ? 'Diyet arası başladı: koruma kalorisi' : 'Diyete geri dönüldü');
              }}
              label={
                <span className="inline-flex items-center gap-1.5">
                  <Coffee size={16} aria-hidden="true" className="text-ink-3" /> Diyet arası
                </span>
              }
              description="Koruma kalorisinde mola. TDEE geçmişin silinmez; süre bitince diyet kaldığı yerden devam eder."
            />
            {breakActive && state.dietBreak && (
              <div className="mt-3 space-y-2">
                <Segmented
                  label="Diyet arası süresi"
                  size="sm"
                  value={state.dietBreak.weeks}
                  onChange={(weeks) => setState((s) => setDietBreakWeeks(s, weeks, today))}
                  options={[
                    { value: 1, label: '1 hafta' },
                    { value: 2, label: '2 hafta' },
                  ]}
                />
                <p className="text-[13px] text-ink-2">
                  {formatDayMonth(state.dietBreak.startDate)} – {formatDayMonth(addDays(state.dietBreak.endDate, -1))} arası koruma.{' '}
                  {formatDayMonth(state.dietBreak.endDate)} sabahı diyet otomatik devam eder.
                </p>
              </div>
            )}
          </div>
        )}

        {g.goalType !== 'maintain' ? (
          <RateSlider
            goalType={g.goalType}
            value={g.ratePct}
            onChange={(ratePct) => onChange({ kind: 'goal', patch: { ratePct } })}
            weightKg={weightKg ?? 80}
          />
        ) : (
          <InfoNote>Koruma modunda günlük hedef TDEE’ye eşittir; kilo trendi sabit kalacak şekilde check-in’lerde güncellenir.</InfoNote>
        )}

        <LiveNumber
          label="Kalori tabanı"
          unit="kcal"
          kcal
          value={g.calorieFloor}
          min={800}
          max={4000}
          onCommit={(v) => v != null && onChange({ kind: 'goal', patch: { calorieFloor: v } })}
          hint="Güvenlik kilidi: algoritma günlük hedefi bunun altına indirmez. Varsayılan 1.500 kcal."
        />

        {explained ? (
          <>
            <CalcList lines={explained.lines} sources={g.goalType === 'maintain' ? undefined : ['kcalPerKg', 'helms']} />
            {breakActive && <InfoNote>Diyet arasındasın: hedef geçici olarak koruma kalorisi.</InfoNote>}
            {explained.floorActive && (
              <InfoNote>
                Kalori tabanı devrede. Seçtiğin hız yerine gerçekleşecek değişim haftada yaklaşık {Math.abs(explained.kgPerWeek).toFixed(2).replace('.', ',')} kg.
              </InfoNote>
            )}
            {etaText && (
              <div className="flex items-baseline justify-between gap-3 rounded-2xl bg-raised px-3.5 py-3">
                <span className="text-[13.5px] text-ink-2">Planlanan hıza göre hedef tarih</span>
                <span className="num text-right text-[15px] font-semibold text-ink">{etaText}</span>
              </div>
            )}
          </>
        ) : (
          <InfoNote>Profil alanları dolunca günlük kalori hedefi burada hesaplanır.</InfoNote>
        )}
      </div>
    </Card>
  );
}
