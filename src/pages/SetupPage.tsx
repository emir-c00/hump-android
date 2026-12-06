import { useEffect, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { replaceState, setState, showToast, useView } from '../store/store';
import { navigate, scrollToSection, takePendingFocus } from '../store/router';
import { completeOnboarding } from '../lib/state';
import { buildSampleState } from '../lib/sample';
import { energyBreakdown, hasBodyFat, leanMass } from '../lib/formulas';
import { computeCalorieTarget } from '../lib/targets';
import { BodyFatCard } from '../components/setup/BodyFatCard';
import { ProfileCard } from '../components/setup/ProfileCard';
import { GoalSetupCard } from '../components/setup/GoalSetupCard';
import { ProgramChart } from '../components/strategy/ProgramChart';
import { ProgramSetupCard } from '../components/setup/ProgramSetupCard';
import { applyChange, applyToModel, completeProfile, emptyModel, modelFromState, type SetupChange, type SetupModel } from '../components/setup/model';
import { SourceList } from '../components/ui/Calc';
import { Button, Card, PageHeader } from '../components/ui/primitives';

/** İlk kurulumda hedef tipi, başlangıç ve hedef kilodan tahmin edilir (kullanıcı seçene kadar) */
function inferGoalType(m: SetupModel): SetupModel {
  const { startWeightKg: s, goalWeightKg: g } = m.profile;
  if (s == null || g == null) return m;
  const goalType = g < s - 0.5 ? 'cut' : g > s + 0.5 ? 'bulk' : 'maintain';
  if (goalType === m.goal.goalType) return m;
  return { ...m, goal: { ...m.goal, goalType, ratePct: goalType === 'bulk' ? 0.25 : goalType === 'cut' ? Math.max(0.5, m.goal.ratePct) : m.goal.ratePct } };
}

export function SetupPage() {
  const { state, view, today } = useView();
  const live = !!state.profile && !!view;
  const [draft, setDraft] = useState<SetupModel>(emptyModel);
  const [goalTouched, setGoalTouched] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const model = live ? (modelFromState(state) as SetupModel) : draft;

  useEffect(() => {
    const id = takePendingFocus();
    if (id) scrollToSection(id);
  }, []);

  const onChange = (c: SetupChange) => {
    if (live) {
      setState((s) => applyChange(s, c, today));
      return;
    }
    if (c.kind === 'goal' && c.patch.goalType) setGoalTouched(true);
    setDraft((m) => {
      const next = applyToModel(m, c);
      return goalTouched || (c.kind === 'goal' && c.patch.goalType) ? next : inferGoalType(next);
    });
  };

  const p = model.profile;
  const weightKg = live ? view.currentWeight : p.startWeightKg;
  const complete = completeProfile(p);
  const avgCalories = live
    ? (view.plan?.calories ?? 2000)
    : complete
      ? computeCalorieTarget({
          tdee: energyBreakdown(complete, complete.startWeightKg).tdee,
          goalType: model.goal.goalType,
          ratePct: model.goal.ratePct,
          weightKg: complete.startWeightKg,
          floor: model.goal.calorieFloor,
        }).target
      : 2000;
  const refs = {
    current: weightKg ?? 80,
    goal: p.goalWeightKg,
    lean: hasBodyFat(p) && weightKg ? leanMass(weightKg, p.bodyFatPct as number) : null,
  };

  const create = () => {
    setAttempted(true);
    const profile = completeProfile(draft.profile);
    if (!profile) {
      scrollToSection('profil');
      showToast('Profilde eksik ya da hatalı alan var', 'error');
      return;
    }
    setState((s) => completeOnboarding(s, { profile, goal: draft.goal, macros: draft.macros, checkInDay: draft.checkInDay }, today));
    showToast('Planın hazır');
    navigate('strateji');
  };

  return (
    <div className={live ? undefined : 'pb-20'}>
      {live ? (
        <PageHeader title="Hedef ve kurulum" subtitle="Değişiklikler anında uygulanır; Strateji ve Takip sekmeleri aynı anda güncellenir." />
      ) : (
        <PageHeader
          title="Planını kuralım"
          subtitle="Yemek veritabanı yok: gün sonunda toplam kaloriyi (istersen makroları) girersin. Algoritma tartı ve kaloriden gerçek harcamanı öğrenir."
          actions={
            <Button
              onClick={() => {
                replaceState(buildSampleState(today));
                showToast('Örnek 30 günlük veri yüklendi');
                navigate('strateji');
              }}
            >
              <FlaskConical size={17} aria-hidden="true" /> Örnek 30 günlük veriyle dene
            </Button>
          }
        />
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <BodyFatCard state={state} model={model} onChange={onChange} weightKg={weightKg} />
          <ProfileCard model={model} onChange={onChange} showRequired={attempted} adaptiveTdee={live ? (view.plan?.tdee ?? null) : null} />
        </div>
        <div className="min-w-0 space-y-4">
          <GoalSetupCard model={model} onChange={onChange} state={state} view={live ? view : null} today={today} />
          <ProgramSetupCard
            model={model}
            onChange={onChange}
            calories={avgCalories}
            refs={refs}
            preview={live && view.week ? <ProgramChart week={view.week} selected={today} compact /> : undefined}
          />
          <Card id="kaynaklar" title="Hesap yöntemi ve kaynaklar">
            <p className="mb-3 text-[13.5px] text-ink-2">
              Başlangıç değerleri aşağıdaki denklemlerden gelir. 14 günden sonra hedefler, MacroFactor’un yaklaşımıyla aynı ilkeye dayanan adaptif
              TDEE ile güncellenir: alınan kalori − trend kilo değişiminin enerji karşılığı.
            </p>
            <SourceList ids={['navy', 'katch', 'mifflin', 'activity', 'frankenfield', 'kcalPerKg', 'helms', 'morton', 'macrofactor']} />
          </Card>
        </div>
      </div>

      {!live && (
        <div className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-night/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center gap-3">
            <p className="hidden flex-1 text-[13.5px] text-ink-2 sm:block">Tüm ayarları daha sonra bu sekmeden değiştirebilirsin.</p>
            <Button variant="primary" className="flex-1 sm:flex-none sm:px-8" onClick={create}>
              Planı oluştur
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
