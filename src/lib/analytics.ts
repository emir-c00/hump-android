/**
 * Panel için türetilmiş metrikler: dönemsel değişim, enerji dengesi, haftalık uyum, hedef tarihi.
 */
import type { DietBreak, GoalType, ISODate, PlanEntry, Profile } from '../types';
import { addDays, diffDays } from './date';
import type { EngineDay, EngineResult } from './engine';
import { KCAL_PER_KG, formulaBmr } from './formulas';
import { computeCalorieTarget } from './targets';

export interface Change {
  kg: number;
  pct: number;
  fromDate: ISODate;
  toDate: ISODate;
  /** Gerçekte karşılaştırılan gün sayısı (veri istenen süreden kısaysa daha az olabilir) */
  spanDays: number;
}

/** Trend kilonun son N gündeki net değişimi (veri en az N·0,8 gün kapsıyorsa ilk günden itibaren) */
export function trendChange(result: EngineResult, days: number): Change | null {
  const end = result.today;
  if (result.firstWeighInIndex < 0 || end.trend == null) return null;
  let startIndex = end.index - days;
  if (startIndex < result.firstWeighInIndex) {
    const available = end.index - result.firstWeighInIndex;
    if (available < 2 || available < Math.ceil(days * 0.8)) return null;
    startIndex = result.firstWeighInIndex;
  }
  const from = result.days[startIndex];
  if (from.trend == null) return null;
  const kg = end.trend - from.trend;
  return { kg, pct: (kg / from.trend) * 100, fromDate: from.date, toDate: end.date, spanDays: end.index - startIndex };
}

/**
 * Ölçülen kilonun son N gündeki değişimi: son tartı ile ~N gün önceki en yakın tartı karşılaştırılır.
 * Tartılar seyrek olduğu için tolerans: ±max(1, N·0,3) gün.
 */
export function scaleChange(result: EngineResult, days: number): Change | null {
  const lastIndex = result.lastWeighInIndex;
  if (lastIndex < 0) return null;
  const last = result.days[lastIndex];
  const targetIndex = lastIndex - days;
  const tolerance = Math.max(1, Math.round(days * 0.3));
  let best: EngineDay | null = null;
  let bestGap = Infinity;
  for (let i = Math.max(0, targetIndex - tolerance); i <= Math.min(lastIndex - 1, targetIndex + tolerance); i++) {
    const d = result.days[i];
    if (d.scale == null) continue;
    const gap = Math.abs(i - targetIndex) + (i > targetIndex ? 0.1 : 0);
    if (gap < bestGap) {
      best = d;
      bestGap = gap;
    }
  }
  if (!best || best.scale == null || last.scale == null) return null;
  const kg = last.scale - best.scale;
  return { kg, pct: (kg / best.scale) * 100, fromDate: best.date, toDate: last.date, spanDays: lastIndex - best.index };
}

/** Plana göre N günde beklenen değişim (kg) — check-in'deki etkin hız üzerinden */
export function plannedChange(entry: PlanEntry | null, days: number): number {
  if (!entry) return 0;
  return (entry.effectiveKgPerWeek * days) / 7;
}

export interface EnergyBalance {
  /** Günlük ortalama açık (−) / fazla (+), kcal */
  avgDelta: number;
  kgPerWeek: number;
  daysCounted: number;
  avgIntake: number;
  avgTdee: number;
}

/** Son N tam günde (dün dahil) alınan kalori ile adaptif TDEE arasındaki ortalama fark */
export function energyBalance(result: EngineResult, days: number): EnergyBalance | null {
  const endIndex = result.today.index - 1;
  let sumDelta = 0;
  let sumIntake = 0;
  let sumTdee = 0;
  let count = 0;
  for (let i = Math.max(0, endIndex - days + 1); i <= endIndex; i++) {
    const d = result.days[i];
    if (d.intake == null) continue;
    sumDelta += d.intake - d.tdeeBest;
    sumIntake += d.intake;
    sumTdee += d.tdeeBest;
    count++;
  }
  if (!count) return null;
  const avgDelta = sumDelta / count;
  return {
    avgDelta,
    kgPerWeek: (avgDelta * 7) / KCAL_PER_KG,
    daysCounted: count,
    avgIntake: sumIntake / count,
    avgTdee: sumTdee / count,
  };
}

export interface Adherence {
  avgIntake: number;
  avgTarget: number;
  ratio: number;
  loggedDays: number;
  totalDays: number;
}

/** Son 7 gün (bugün dahil): yalnızca kalori girilen günler üzerinden ortalama alım ve ortalama hedef */
export function weeklyAdherence(
  result: EngineResult,
  targetFor: (date: ISODate) => number | null,
  days = 7,
): Adherence | null {
  const end = result.today.index;
  let sumIntake = 0;
  let sumTarget = 0;
  let count = 0;
  for (let i = Math.max(0, end - days + 1); i <= end; i++) {
    const d = result.days[i];
    if (d.intake == null) continue;
    const target = targetFor(d.date);
    if (target == null) continue;
    sumIntake += d.intake;
    sumTarget += target;
    count++;
  }
  if (!count) return null;
  return {
    avgIntake: sumIntake / count,
    avgTarget: sumTarget / count,
    ratio: sumIntake / sumTarget,
    loggedDays: count,
    totalDays: days,
  };
}

export interface Eta {
  status: 'ok' | 'reached' | 'maintain' | 'unreachable' | 'insufficient';
  date: ISODate | null;
  days: number | null;
  /** kg/hafta (işaretli) */
  rateKgPerWeek: number | null;
}

const MAX_SIM_DAYS = 365 * 5;

/**
 * Planlanan hıza göre hedef tarihi. Hız vücut ağırlığının yüzdesi olduğu için kilo düştükçe kg/hafta
 * da küçülür; TDEE de formülün kiloya duyarlılığıyla birlikte azalır, kalori tabanı her gün uygulanır.
 * Diyet arasının kalan günleri tarihe eklenir.
 */
export function plannedEta(params: {
  profile: Profile;
  goalType: GoalType;
  ratePct: number;
  calorieFloor: number;
  tdee: number;
  currentWeight: number;
  today: ISODate;
  dietBreak: DietBreak | null;
}): Eta {
  const { profile, goalType, ratePct, calorieFloor, tdee, currentWeight, today, dietBreak } = params;
  const goal = profile.goalWeightKg;
  if (goalType === 'maintain') return { status: 'maintain', date: null, days: null, rateKgPerWeek: 0 };
  const dir = goalType === 'cut' ? -1 : 1;
  if ((dir < 0 && currentWeight <= goal) || (dir > 0 && currentWeight >= goal)) {
    return { status: 'reached', date: today, days: 0, rateKgPerWeek: null };
  }
  const breakDaysLeft = dietBreak && dietBreak.endDate > today ? diffDays(today, dietBreak.endDate) : 0;
  const bmr0 = formulaBmr(profile, currentWeight);
  const first = computeCalorieTarget({ tdee, goalType, ratePct, weightKg: currentWeight, floor: calorieFloor });
  let w = currentWeight;
  let day = 0;
  while (day < MAX_SIM_DAYS) {
    const tdeeW = (tdee * formulaBmr(profile, w)) / bmr0;
    const t = computeCalorieTarget({ tdee: tdeeW, goalType, ratePct, weightKg: w, floor: calorieFloor });
    const deltaKg = (t.target - tdeeW) / KCAL_PER_KG;
    if (dir * deltaKg <= 1e-5) return { status: 'unreachable', date: null, days: null, rateKgPerWeek: first.effectiveKgPerWeek };
    w += deltaKg;
    day++;
    if ((dir < 0 && w <= goal) || (dir > 0 && w >= goal)) break;
  }
  if (day >= MAX_SIM_DAYS) return { status: 'unreachable', date: null, days: null, rateKgPerWeek: first.effectiveKgPerWeek };
  const total = day + breakDaysLeft;
  return { status: 'ok', date: addDays(today, total), days: total, rateKgPerWeek: first.effectiveKgPerWeek };
}

/** Trend kilonun son N gündeki eğimi (kg/hafta) */
export function trendRate(result: EngineResult, days = 14): number | null {
  const ch = trendChange(result, days);
  if (ch && ch.spanDays !== days) return (ch.kg / ch.spanDays) * 7;
  if (!ch) {
    // Veri 14 günden kısaysa mevcut en uzun aralık (en az 7 gün)
    const available = result.firstWeighInIndex >= 0 ? result.today.index - result.firstWeighInIndex : 0;
    if (available < 7) return null;
    const c2 = trendChange(result, available);
    return c2 ? (c2.kg / available) * 7 : null;
  }
  return (ch.kg / days) * 7;
}

/** Gerçekleşen trend hızına göre (doğrusal) hedef tarihi */
export function trendEta(result: EngineResult, profile: Profile, goalType: GoalType): Eta {
  const current = result.today.trend;
  if (current == null) return { status: 'insufficient', date: null, days: null, rateKgPerWeek: null };
  const goal = profile.goalWeightKg;
  const rate = trendRate(result);
  if (rate == null) return { status: 'insufficient', date: null, days: null, rateKgPerWeek: null };
  const remaining = goal - current;
  if (goalType === 'maintain') return { status: 'maintain', date: null, days: null, rateKgPerWeek: rate };
  if ((goalType === 'cut' && remaining >= 0) || (goalType === 'bulk' && remaining <= 0)) {
    return { status: 'reached', date: result.asOf, days: 0, rateKgPerWeek: rate };
  }
  const perDay = rate / 7;
  if (Math.abs(rate) < 0.02 || Math.sign(perDay) !== Math.sign(remaining)) {
    return { status: 'unreachable', date: null, days: null, rateKgPerWeek: rate };
  }
  const days = Math.ceil(remaining / perDay);
  if (days > MAX_SIM_DAYS) return { status: 'unreachable', date: null, days: null, rateKgPerWeek: rate };
  return { status: 'ok', date: addDays(result.asOf, days), days, rateKgPerWeek: rate };
}

export interface WeightInsight {
  scale: number;
  scaleDate: ISODate;
  implied: number;
  diff: number;
  tags: EngineDay['tags'];
  calibrating: boolean;
}

/** Son tartı ile aynı günün tahmini gerçek kilosunu karşılaştırır */
export function weightInsight(result: EngineResult): WeightInsight | null {
  if (result.lastWeighInIndex < 0) return null;
  const day = result.days[result.lastWeighInIndex];
  if (day.scale == null || day.implied == null) return null;
  if (day.index === result.firstWeighInIndex) return null;
  return {
    scale: day.scale,
    scaleDate: day.date,
    implied: day.implied,
    diff: day.scale - day.implied,
    tags: day.tags,
    calibrating: result.calibrationDaysLeft > 0,
  };
}

/** Son 7 tam günde (check-in özeti) ortalama alım, kayıtlı gün ve tartı sayısı */
export function lastWeekSummary(result: EngineResult, date: ISODate) {
  const day = result.byDate.get(date) ?? result.today;
  let sum = 0;
  let logged = 0;
  for (let i = Math.max(0, day.index - 7); i <= day.index - 1; i++) {
    const v = result.days[i].intake;
    if (v != null) {
      sum += v;
      logged++;
    }
  }
  let weighIns = 0;
  for (let i = Math.max(0, day.index - 6); i <= day.index; i++) if (result.days[i].scale != null) weighIns++;
  const weekAgo = result.days[day.index - 7];
  const trendChange7 = day.trend != null && weekAgo?.trend != null ? day.trend - weekAgo.trend : null;
  return { avgIntake: logged ? sum / logged : null, loggedDays: logged, weighIns, trendChange7 };
}
