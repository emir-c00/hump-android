/**
 * Arayüzün ihtiyaç duyduğu tüm türetilmiş değerler tek yerde hesaplanır (useMemo ile önbelleklenir).
 */
import type { AppState, CheckInRecord, DayLog, GoalRecord, ISODate, PlanEntry } from '../types';
import { addDays, diffDays } from './date';
import { KCAL_PER_KG } from './formulas';
import type { EngineResult } from './engine';
import {
  energyBalance,
  plannedChange,
  plannedEta,
  scaleChange,
  trendChange,
  trendEta,
  trendRate,
  weeklyAdherence,
  weightInsight,
  type Adherence,
  type Change,
  type EnergyBalance,
  type Eta,
  type WeightInsight,
} from './analytics';
import { currentGoalRecord, engineFor, isDietBreakActive, programStartDate, upcomingCheckIn } from './state';
import { activePlanEntry } from './targets';
import { buildDailyTargets, currentWeekPlan, type PlannedDay, type WeekPlan } from './weekPlan';

export interface PeriodChanges {
  days: number;
  trend: Change | null;
  scale: Change | null;
  planned: number;
}

export interface DerivedView {
  today: ISODate;
  result: EngineResult;
  plan: PlanEntry | null;
  /** Bugünün hedefi (haftalık döngü dengelemesi uygulanmış) */
  targets: PlannedDay | null;
  /** Her günün hedefi: geçmiş günler o gün bilinenlerle, bu haftanın kalanı bugünün planıyla */
  targetsByDate: Map<ISODate, PlannedDay>;
  /** Bu haftanın (Pazartesi–Pazar) planı */
  week: WeekPlan | null;
  /** Aktif programın başlangıç günü */
  programStart: ISODate | null;
  /** Aktif hedef kaydı */
  goal: GoalRecord | null;
  /** Son 3 haftanın ortalama trend hızı (kg/hafta) */
  weeklyRate: number | null;
  /** Bu hıza karşılık gelen günlük enerji açığı (+) / fazlası (−), kcal */
  energyDeficit: number | null;
  /** Bu hızla 30 gün sonraki tahmini trend kilo */
  projection30: { date: ISODate; kg: number } | null;
  change30: Change | null;
  change90: Change | null;
  targetFor: (date: ISODate) => number | null;
  todayLog: DayLog | undefined;
  currentWeight: number;
  adherence: Adherence | null;
  balance7: EnergyBalance | null;
  balance30: EnergyBalance | null;
  periods: PeriodChanges[];
  etaPlanned: Eta;
  etaTrend: Eta;
  insight: WeightInsight | null;
  nextCheckIn: ISODate | null;
  dietBreakActive: boolean;
  dietBreakDaysLeft: number;
  pendingCheckIn: CheckInRecord | null;
  tdeeChange7: number | null;
  progress: { start: number; goal: number; current: number; pct: number; remaining: number };
}

export function deriveView(state: AppState, today: ISODate): DerivedView | null {
  const profile = state.profile;
  if (!profile) return null;
  const result = engineFor(state, today);
  if (!result) return null;
  const plan = activePlanEntry(state.plan, today);
  const ctx = { plan: state.plan, overrides: state.cycleOverrides, today };
  const targetsByDate = buildDailyTargets(ctx);
  const targets = targetsByDate.get(today) ?? null;
  const week = currentWeekPlan(ctx, targetsByDate);
  const targetFor = (date: ISODate) => {
    const hit = targetsByDate.get(date);
    if (hit) return hit.calories;
    return activePlanEntry(state.plan, date)?.calories ?? null;
  };
  const currentWeight = result.today.trend ?? profile.startWeightKg;
  const dietBreakActive = isDietBreakActive(state.dietBreak, today);
  const goalType = state.goal.goalType;

  const periods: PeriodChanges[] = [3, 7, 30].map((days) => ({
    days,
    trend: trendChange(result, days),
    scale: scaleChange(result, days),
    planned: plannedChange(plan, days),
  }));

  const etaPlanned = plannedEta({
    profile,
    goalType,
    ratePct: state.goal.ratePct,
    calorieFloor: state.goal.calorieFloor,
    tdee: plan?.tdee ?? result.today.tdee,
    currentWeight,
    today,
    dietBreak: dietBreakActive ? state.dietBreak : null,
  });
  const etaTrend = trendEta(result, profile, goalType);

  const weekAgo = result.days[result.today.index - 7];
  const start = profile.startWeightKg;
  const goal = profile.goalWeightKg;

  const pending = [...state.checkIns].reverse().find((c) => !c.acknowledged) ?? null;
  const goalRec = currentGoalRecord(state);
  const progressStart = goalRec?.startWeightKg ?? start;
  const progressSpan = goal - progressStart;
  const progressPct =
    progressSpan === 0 ? 100 : Math.max(0, Math.min(100, ((currentWeight - progressStart) / progressSpan) * 100));
  const weeklyRate = trendRate(result, 21);

  return {
    today,
    result,
    plan,
    targets,
    targetsByDate,
    week,
    programStart: programStartDate(state),
    goal: goalRec,
    weeklyRate,
    energyDeficit: weeklyRate != null ? (-weeklyRate * KCAL_PER_KG) / 7 : null,
    projection30:
      weeklyRate != null && result.today.trend != null
        ? { date: addDays(today, 30), kg: result.today.trend + (weeklyRate / 7) * 30 }
        : null,
    change30: trendChange(result, 30),
    change90: trendChange(result, 90),
    targetFor,
    todayLog: state.logs[today],
    currentWeight,
    adherence: weeklyAdherence(result, targetFor),
    balance7: energyBalance(result, 7),
    balance30: energyBalance(result, 30),
    periods,
    etaPlanned,
    etaTrend,
    insight: weightInsight(result),
    nextCheckIn: upcomingCheckIn(state),
    dietBreakActive,
    dietBreakDaysLeft: dietBreakActive && state.dietBreak ? diffDays(today, state.dietBreak.endDate) : 0,
    pendingCheckIn: pending,
    tdeeChange7: weekAgo ? result.today.tdee - weekAgo.tdee : null,
    progress: { start: progressStart, goal, current: currentWeight, pct: progressPct, remaining: goal - currentWeight },
  };
}
