import { useEffect, useState } from 'react';
import { ArrowUp, CalendarCheck, Coffee, Lock, PenLine, Pencil, Plus, Target } from 'lucide-react';
import type { AppState, GoalType, MacroSettings } from '../types';
import { openSheet, setState, showToast, useView } from '../store/store';
import { navigate } from '../store/router';
import type { DerivedView } from '../lib/derive';
import type { Eta } from '../lib/analytics';
import type { WeekPlanDay } from '../lib/weekPlan';
import { applyMacros, endDietBreak, setCycleDay, startNewGoal, startNewProgram } from '../lib/state';
import { hasBodyFat, leanMass } from '../lib/formulas';
import { RATE_LIMITS } from '../lib/targets';
import { formatDayMonth, formatLong, formatShort, WEEKDAYS_LONG, weekday } from '../lib/date';
import { fmtKcal, fmtKg, fmtPct, fmtSignedKcal, fmtSignedKg, parseDecimal, toInputValue } from '../lib/format';
import { GOAL_SHORT } from '../lib/labels';
import { ProgramChart } from '../components/strategy/ProgramChart';
import { TodayCard } from '../components/strategy/TodayCard';
import { ProgressCard } from '../components/strategy/ProgressCard';
import { MACRO_COLOR, MACRO_NAME } from '../components/strategy/macroColors';
import { MacroEditor } from '../components/setup/MacroEditor';
import { GoalTypePicker, RateSlider } from '../components/settings/GoalControls';
import { NumberField } from '../components/ui/Field';
import { Sheet } from '../components/ui/Sheet';
import { Button, Card, KeyGlyph, Meter, PageHeader, PillButton } from '../components/ui/primitives';

type MacroKey = 'protein' | 'fat' | 'carbs';
const KEYS: MacroKey[] = ['protein', 'fat', 'carbs'];

/** Seçili günün ayrıntısı: makro payları, gerçekleşen kayıt, yüksek gün düğmesi */
function DayDetail({ day, state, today }: { day: WeekPlanDay; state: AppState; today: string }) {
  const kcalOf = (k: MacroKey) => (k === 'fat' ? day.fat * 9 : day[k] * 4);
  const total = KEYS.reduce((a, k) => a + kcalOf(k), 0) || 1;
  const log = state.logs[day.date]?.nutrition;
  const actual = log && log.status !== 'skipped' ? log : null;
  const high = day.kind === 'high';
  const editable = day.date >= today;
  const name = WEEKDAYS_LONG[weekday(day.date)];

  return (
    <div className="mt-3 rounded-2xl bg-raised p-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[15px] font-semibold text-ink">
          {name} {formatDayMonth(day.date)}
          {high && <span className="ml-1.5 text-[13px] font-medium text-lavender">yüksek gün</span>}
        </p>
        <p className="num text-[17px] font-semibold text-ink">{fmtKcal(day.calories)} kcal</p>
      </div>
      <table className="mt-2 w-full text-[14px]">
        <thead className="sr-only">
          <tr>
            <th>Makro</th>
            <th>Plan</th>
            <th>Kalori payı</th>
            <th>Gerçekleşen</th>
          </tr>
        </thead>
        <tbody>
          {KEYS.map((k) => {
            const got = actual?.[k];
            return (
              <tr key={k} className="border-t border-line first:border-t-0">
                <td className="py-1.5">
                  <span className="inline-flex items-center gap-1.5 text-ink-2">
                    <KeyGlyph kind="square" color={MACRO_COLOR[k]} />
                    {MACRO_NAME[k]}
                  </span>
                </td>
                <td className="num py-1.5 text-right font-semibold text-ink">{day[k]} g</td>
                <td className="num w-14 py-1.5 text-right text-ink-2">{fmtPct((kcalOf(k) / total) * 100, 0)}</td>
                <td className="num w-24 py-1.5 text-right text-ink-2">{got != null ? `${got} g yendi` : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {actual?.calories != null ? (
        <p className="mt-2 border-t border-line pt-2 text-[13.5px] text-ink-2">
          Gerçekleşen <span className="num font-semibold text-ink">{fmtKcal(actual.calories)} kcal</span>, hedefe göre{' '}
          <span className="num text-ink">{fmtSignedKcal(actual.calories - day.calories)} kcal</span>
          {actual.status === 'estimated' ? ' (tahmini giriş)' : ''}. Fark diğer günlerin hedefini değiştirmez.
        </p>
      ) : log?.status === 'skipped' ? (
        <p className="mt-2 border-t border-line pt-2 text-[13.5px] text-ink-2">Bu gün eksik sayıldı; algoritmaya katılmıyor.</p>
      ) : day.isPast ? (
        <p className="mt-2 border-t border-line pt-2 text-[13.5px] text-ink-2">Bu gün için kalori girilmemiş.</p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {day.date <= today && (
          <button
            type="button"
            onClick={() => openSheet('entry', day.date, 'nutrition')}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-hover px-3.5 text-[14px] text-ink hover:bg-line-strong"
          >
            <PenLine size={15} aria-hidden="true" />
            {log ? 'Kaydı düzenle' : 'Yediklerini gir'}
          </button>
        )}
        {editable ? (
          <button
            type="button"
            onClick={() => {
              setState((s) => setCycleDay(s, day.date, !high, today));
              showToast(high ? `${name} normal güne döndü` : `${name} yüksek gün oldu, diğer günler dengelendi`);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong px-3.5 text-[14px] text-ink hover:bg-hover"
          >
            <ArrowUp size={15} aria-hidden="true" className={high ? 'rotate-180' : undefined} />
            {high ? 'Normal güne çevir' : 'Yüksek gün yap'}
          </button>
        ) : (
          <p className="inline-flex items-center gap-1.5 text-[12.5px] text-ink-3">
            <Lock size={12} aria-hidden="true" /> Geçmiş gün; plan değiştirilemez.
          </p>
        )}
      </div>
    </div>
  );
}

function ProgramCard({
  view,
  state,
  today,
  onNew,
  onEdit,
}: {
  view: DerivedView;
  state: AppState;
  today: string;
  onNew: () => void;
  onEdit: () => void;
}) {
  const week = view.week;
  const [selected, setSelected] = useState(today);
  useEffect(() => setSelected(today), [today]);
  if (!week) return null;
  const day = week.days.find((d) => d.date === selected) ?? week.days.find((d) => d.isToday) ?? null;
  const highCount = week.days.filter((d) => d.kind === 'high').length;
  const avg = week.budget / Math.max(1, week.days.length);

  return (
    <Card
      id="program-karti"
      title="Aktif program"
      subtitle={`${view.programStart ? formatDayMonth(view.programStart) : formatDayMonth(week.start)} – Şimdi`}
      aside={<span className="num">{formatShort(week.start)} – {formatShort(week.end)}</span>}
    >
      <ProgramChart week={week} selected={selected} onSelect={setSelected} />
      {day && <DayDetail day={day} state={state} today={today} />}
      <div className="mt-3 flex items-baseline justify-between gap-3">
        <p className="text-[14px] text-ink-2">
          Haftalık toplam
          <span className="block text-[12.5px] text-ink-3">günlük ortalama {fmtKcal(avg)} kcal</span>
        </p>
        <p className="num text-[20px] font-semibold text-ink">
          {fmtKcal(week.total)} <span className="text-[13px] font-medium text-ink-2">kcal</span>
        </p>
      </div>
      <p className="mt-1 text-[13px] leading-snug text-ink-2">
        {highCount > 0
          ? `Yüksek günler normal günlerden ${fmtPct(week.boostPct, 0)} fazla alır. Hangi günleri seçersen seç haftalık toplam değişmez; fark diğer günlere eşit dağılır.`
          : 'Bu hafta yüksek gün yok; her gün ortalama hedefi alır. Bir güne dokunup yüksek gün yapabilirsin, haftalık toplam yine değişmez.'}
        {week.floorLimited && week.total !== week.budget
          ? ` Kalori tabanı nedeniyle plan hedefin ${fmtSignedKcal(week.total - week.budget)} kcal dışında.`
          : ''}
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <PillButton icon={<Plus size={16} />} onClick={onNew}>
          Yeni program
        </PillButton>
        <PillButton icon={<Pencil size={15} />} onClick={onEdit}>
          Programı düzenle
        </PillButton>
      </div>
    </Card>
  );
}

function etaText(eta: Eta): string {
  if (eta.status === 'ok' && eta.date) return formatLong(eta.date);
  if (eta.status === 'reached') return 'Hedefe ulaşıldı';
  if (eta.status === 'maintain') return 'Koruma modunda tarih yok';
  if (eta.status === 'insufficient') return 'Veri bekleniyor';
  return 'Bu hızla ulaşılamıyor';
}

const GOAL_TITLE: Record<GoalType, string> = { cut: 'Kilo verme hedefi', maintain: 'Koruma hedefi', bulk: 'Kilo alma hedefi' };

function GoalCard({ view, state, onNew }: { view: DerivedView; state: AppState; onNew: () => void }) {
  const profile = state.profile;
  const g = view.goal;
  if (!profile || !g) return null;
  const type = state.goal.goalType;
  const sign = type === 'cut' ? -1 : type === 'bulk' ? 1 : 0;
  const kgWeek = sign * (state.goal.ratePct / 100) * view.currentWeight;
  const p = view.progress;
  const history = [...state.goalHistory].reverse();

  return (
    <Card
      id="hedef-karti"
      title={GOAL_TITLE[type]}
      subtitle={`${formatDayMonth(g.startDate)} – ${view.etaPlanned.date ? formatDayMonth(view.etaPlanned.date) : 'Şimdi'}`}
    >
      <dl className="grid grid-cols-3 gap-2 text-center">
        {[
          { label: 'Hedef kilo', value: fmtKg(profile.goalWeightKg), unit: 'kg' },
          { label: 'Hedef hız', value: type === 'maintain' ? '0' : fmtSignedKg(kgWeek, 2), unit: 'kg/hafta' },
          { label: 'Hedef hız', value: type === 'maintain' ? '0' : `${sign < 0 ? '−' : '+'}${fmtPct(state.goal.ratePct, 2).replace('%', '')}`, unit: '% / hafta' },
        ].map((x, i) => (
          <div key={i} className="rounded-2xl bg-raised px-1 py-3">
            <dt className="text-[12.5px] text-ink-2">{x.label}</dt>
            <dd className="num mt-0.5 text-[24px] font-semibold leading-tight text-ink">{x.value}</dd>
            <dd className="text-[12px] text-ink-3">{x.unit}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <PillButton icon={<Plus size={16} />} onClick={onNew}>
          Yeni hedef
        </PillButton>
        <PillButton icon={<Pencil size={15} />} onClick={() => navigate('kurulum', 'hedef')}>
          Hedefi düzenle
        </PillButton>
      </div>

      {type !== 'maintain' && (
        <div className="mt-4">
          <div className="mb-1.5 flex items-baseline justify-between text-[13px] text-ink-2">
            <span className="num">{fmtKg(p.start)} kg</span>
            <span>
              İlerleme <span className="num font-semibold text-ink">{fmtPct(p.pct, 0)}</span>, kalan{' '}
              <span className="num text-ink">{fmtKg(Math.abs(p.remaining))} kg</span>
            </span>
            <span className="num">{fmtKg(p.goal)} kg</span>
          </div>
          <Meter value={p.pct} label="Hedefe ilerleme" />
        </div>
      )}

      <dl className="mt-4 divide-y divide-line border-t border-line">
        <div className="flex items-baseline justify-between gap-3 py-2.5">
          <dt className="text-[14px] text-ink-2">
            Planlanan hıza göre
            <span className="block text-[12.5px] text-ink-3">
              {view.etaPlanned.rateKgPerWeek != null ? `${fmtSignedKg(view.etaPlanned.rateKgPerWeek, 2)} kg/hafta` : 'seçilen hız'}
            </span>
          </dt>
          <dd className="num text-right text-[16px] font-semibold text-ink">{etaText(view.etaPlanned)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-2.5">
          <dt className="text-[14px] text-ink-2">
            Gerçek trend hızına göre
            <span className="block text-[12.5px] text-ink-3">
              {view.etaTrend.rateKgPerWeek != null ? `${fmtSignedKg(view.etaTrend.rateKgPerWeek, 2)} kg/hafta, son 14 gün` : 'son 14 günün trendi'}
            </span>
          </dt>
          <dd className="num text-right text-[16px] font-semibold text-ink">{etaText(view.etaTrend)}</dd>
        </div>
      </dl>

      {history.length > 0 && (
        <div className="mt-2 border-t border-line pt-3">
          <p className="mb-1.5 text-[15px] font-semibold text-ink">Hedef geçmişi</p>
          <ul className="divide-y divide-line">
            {history.map((r, i) => (
              <li key={r.id} className="flex items-baseline justify-between gap-3 py-2 text-[14px]">
                <span className="text-ink-2">
                  {formatDayMonth(r.startDate)}
                  {i === 0 && <span className="ml-1.5 text-[12.5px] text-lavender">güncel</span>}
                  <span className="block text-[12.5px] text-ink-3">başlangıç {fmtKg(r.startWeightKg)} kg</span>
                </span>
                <span className="num text-right text-ink">
                  {GOAL_SHORT[r.goalType]} → {fmtKg(r.goalWeightKg)} kg
                  <span className="block text-[12.5px] text-ink-3">{r.goalType === 'maintain' ? 'hız yok' : `${fmtPct(r.ratePct, 2)} / hafta`}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function NewProgramSheet({ open, onClose, state, view, today }: { open: boolean; onClose: () => void; state: AppState; view: DerivedView; today: string }) {
  const [macros, setMacros] = useState<MacroSettings>(state.macros);
  useEffect(() => {
    if (open) setMacros(state.macros);
  }, [open, state.macros]);
  const profile = state.profile;
  if (!profile) return null;
  const refs = {
    current: view.currentWeight,
    goal: profile.goalWeightKg,
    lean: hasBodyFat(profile) ? leanMass(view.currentWeight, profile.bodyFatPct as number) : null,
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Yeni program"
      footer={
        <Button
          variant="primary"
          className="w-full"
          onClick={() => {
            setState((s) => startNewProgram(s, macros, today));
            showToast('Yeni program bugünden başladı');
            onClose();
          }}
        >
          Programı bugünden başlat
        </Button>
      }
    >
      <p className="mb-4 text-[14px] text-ink-2">
        Makro dağılımı ve yüksek kalorili günlerle bugünden başlayan yeni bir program. Adaptif TDEE ve check-in düzenin korunur; bu haftanın
        kalan günleri yeniden dengelenir.
      </p>
      <MacroEditor value={macros} onChange={setMacros} calories={view.plan?.calories ?? 2000} refs={refs} floor={state.goal.calorieFloor} />
    </Sheet>
  );
}

/** Mevcut programı yerinde düzenler: her değişiklik bugünden itibaren anında plana yansır */
function EditProgramSheet({ open, onClose, state, view, today }: { open: boolean; onClose: () => void; state: AppState; view: DerivedView; today: string }) {
  const profile = state.profile;
  if (!profile) return null;
  const refs = {
    current: view.currentWeight,
    goal: profile.goalWeightKg,
    lean: hasBodyFat(profile) ? leanMass(view.currentWeight, profile.bodyFatPct as number) : null,
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Programı düzenle"
      footer={
        <Button variant="primary" className="w-full" onClick={onClose}>
          Bitti
        </Button>
      }
    >
      <p className="mb-4 text-[14px] text-ink-2">
        Değişiklikler bugünden itibaren bu haftanın planına anında uygulanır; geçmiş günler kilitli kalır. Aşağıdaki önizleme ve Strateji grafiği birlikte
        güncellenir.
      </p>
      <MacroEditor
        value={state.macros}
        onChange={(m) => setState((s) => applyMacros(s, m, today))}
        calories={view.plan?.calories ?? 2000}
        refs={refs}
        floor={state.goal.calorieFloor}
        preview={view.week ? <ProgramChart week={view.week} selected={today} compact /> : undefined}
      />
    </Sheet>
  );
}

function NewGoalSheet({ open, onClose, state, view, today }: { open: boolean; onClose: () => void; state: AppState; view: DerivedView; today: string }) {
  const [type, setType] = useState<GoalType>(state.goal.goalType);
  const [rate, setRate] = useState(state.goal.ratePct);
  const [weight, setWeight] = useState('');
  useEffect(() => {
    if (!open) return;
    setType(state.goal.goalType);
    setRate(state.goal.ratePct);
    setWeight(toInputValue(state.profile?.goalWeightKg));
  }, [open, state.goal, state.profile?.goalWeightKg]);
  const w = parseDecimal(weight);
  const error = w == null || w < 30 || w > 350 ? '30–350 kg' : null;
  const clampRate = (t: GoalType, r: number) => (t === 'maintain' ? r : Math.min(RATE_LIMITS[t].max, Math.max(RATE_LIMITS[t].min, r)));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Yeni hedef"
      footer={
        <Button
          variant="primary"
          className="w-full"
          disabled={!!error}
          onClick={() => {
            if (w == null) return;
            setState((s) => startNewGoal(s, { goalType: type, ratePct: clampRate(type, rate), goalWeightKg: w }, today));
            showToast('Yeni hedef kaydedildi');
            onClose();
          }}
        >
          Hedefi başlat
        </Button>
      }
    >
      <p className="mb-4 text-[14px] text-ink-2">
        Yeni hedef bugünkü trend kilondan ({fmtKg(view.currentWeight)} kg) başlar ve hedef geçmişine eklenir. Mevcut hedefi değiştirmek için
        “Hedefi düzenle”yi kullan.
      </p>
      <div className="space-y-4">
        <GoalTypePicker
          value={type}
          onChange={(t) => {
            setType(t);
            if (t !== 'maintain') setRate((r) => clampRate(t, t === 'bulk' && type !== 'bulk' ? 0.25 : r));
          }}
        />
        <NumberField label="Hedef kilo" unit="kg" value={weight} onChange={setWeight} error={weight.trim() ? error : null} />
        {type !== 'maintain' && <RateSlider goalType={type} value={rate} onChange={setRate} weightKg={view.currentWeight} />}
      </div>
    </Sheet>
  );
}

export function StrategyPage() {
  const { state, view, today } = useView();
  const [sheet, setSheet] = useState<null | 'program' | 'goal' | 'edit'>(null);
  if (!view || !state.profile) return null;

  return (
    <div>
      <PageHeader
        title="Strateji"
        subtitle="Bu haftanın kalori ve makro planı, hedefin ve tahmini ulaşma tarihleri."
        actions={
          <>
            <PillButton icon={<Target size={16} />} onClick={() => navigate('kurulum', 'hedef')}>
              Hedefi düzenle
            </PillButton>
            <PillButton icon={<CalendarCheck size={16} />} onClick={() => openSheet('checkin')}>
              Haftalık check-in
            </PillButton>
          </>
        }
      />
      {view.dietBreakActive && state.dietBreak && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-lavender/30 bg-lavender-soft px-4 py-3">
          <p className="inline-flex items-center gap-2 text-[14px] text-ink">
            <Coffee size={18} aria-hidden="true" className="shrink-0 text-lavender" />
            Diyet arası: hedef koruma kalorisinde, {formatDayMonth(state.dietBreak.endDate)} tarihinde kaldığın yerden devam edersin.
          </p>
          <Button
            size="sm"
            onClick={() => {
              setState((s) => endDietBreak(s, today));
              showToast('Diyete geri dönüldü');
            }}
          >
            Şimdi diyete dön
          </Button>
        </div>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <ProgressCard view={view} state={state} today={today} />
        <TodayCard view={view} today={today} />
        <ProgramCard view={view} state={state} today={today} onNew={() => setSheet('program')} onEdit={() => setSheet('edit')} />
        <GoalCard view={view} state={state} onNew={() => setSheet('goal')} />
      </div>
      <EditProgramSheet open={sheet === 'edit'} onClose={() => setSheet(null)} state={state} view={view} today={today} />
      <NewProgramSheet open={sheet === 'program'} onClose={() => setSheet(null)} state={state} view={view} today={today} />
      <NewGoalSheet open={sheet === 'goal'} onClose={() => setSheet(null)} state={state} view={view} today={today} />
    </div>
  );
}
