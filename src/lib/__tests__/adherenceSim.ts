/** adherence.test.ts ve scripts/adherence-demo.ts için ortak simülasyon */
import type { MacroSettings, Profile } from '../../types';
import { addDays } from '../date';
import { formulaBmr, formulaTdee } from '../formulas';
import { gaussian, mulberry32 } from '../rng';
import { activePlanEntry } from '../targets';
import { buildDailyTargets } from '../weekPlan';
import { completeOnboarding, createInitialState, engineFor, runMaintenance, saveDay } from '../state';

export type Mode = 'adherent' | 'underTruthful' | 'underLogsTarget';

const START = '2026-01-05';
const DAYS = 56;
const profileIn: Omit<Profile, 'startDate'> = {
  sex: 'male',
  age: 30,
  heightCm: 192,
  startWeightKg: 113.3,
  goalWeightKg: 95,
  bodyFatPct: 31,
  activity: 'moderate',
};
const macros: MacroSettings = {
  proteinMode: 'fixed',
  proteinPerKg: 1.7,
  proteinRef: 'current',
  proteinFixedG: 192,
  carbSharePct: 46,
  cycling: { enabled: true, highDays: [3, 6], boostPct: 10 },
};

export function simulate(seed: number, mode: Mode) {
  const rand = mulberry32(seed);
  let s = completeOnboarding(
    createInitialState(),
    { profile: profileIn, goal: { goalType: 'cut', ratePct: 1.0, calorieFloor: 1500 }, macros, checkInDay: 1 },
    START,
  );
  const profile = s.profile as Profile;
  // Gerçek harcama formülün 150 kcal altında (formüller bireysel olarak ±%10 sapabilir)
  const trueT0 = formulaTdee(profile, 113.3) - 150;
  const bmr0 = formulaBmr(profile, 113.3);
  let tissue = 113.3;
  let water = 0;
  let trueTdee = trueT0;
  const firstPlan = s.plan[0].calories;

  for (let d = 0; d < DAYS; d++) {
    const date = addDays(START, d);
    water = 0.6 * water + 0.25 * gaussian(rand);
    // Sabah tartı, ardından vadesi gelen check-in (uygulamadaki sıra)
    if (d > 0 && rand() < 0.85) s = saveDay(s, date, { weightKg: Math.round((tissue + water) * 10) / 10 });
    s = runMaintenance(s, date);
    const target = buildDailyTargets({ plan: s.plan, overrides: s.cycleOverrides, today: date }).get(date)!.calories;
    trueTdee = (trueT0 * formulaBmr(profile, tissue)) / bmr0;
    const eaten = Math.round(target - (mode === 'adherent' ? 0 : 200) + 120 * gaussian(rand));
    const logged = mode === 'underLogsTarget' ? target : eaten;
    s = saveDay(s, date, { nutrition: { status: 'logged', calories: logged } });
    tissue += (eaten - trueTdee) / 7700;
  }
  const end = addDays(START, DAYS - 1);
  const res = engineFor(s, end)!;
  return {
    firstPlan,
    lastPlan: activePlanEntry(s.plan, end)!.calories,
    tdeeError: res.today.tdee - trueTdee,
    weight: tissue,
  };
}

export function average(mode: Mode, runs = 8) {
  const out = { firstPlan: 0, lastPlan: 0, tdeeError: 0, weight: 0 };
  for (let r = 0; r < runs; r++) {
    const x = simulate(500 + r, mode);
    out.firstPlan += x.firstPlan / runs;
    out.lastPlan += x.lastPlan / runs;
    out.tdeeError += x.tdeeError / runs;
    out.weight += x.weight / runs;
  }
  return out;
}
