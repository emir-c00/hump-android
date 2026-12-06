/**
 * Kalori hedefi, kalori tabanı, makrolar ve haftalık kalori döngüsü.
 */
import type {
  GoalSettings,
  GoalType,
  ISODate,
  MacroGrams,
  MacroSettings,
  PlanEntry,
  PlanReason,
  Profile,
} from '../types';
import { KCAL_PER_KG, hasBodyFat, leanMass } from './formulas';
import { round5 } from './format';

/** Agresiflik aralıkları (haftalık vücut ağırlığı yüzdesi) */
export const RATE_LIMITS: Record<Exclude<GoalType, 'maintain'>, { min: number; max: number; step: number }> = {
  cut: { min: 0.25, max: 1.5, step: 0.05 },
  bulk: { min: 0.1, max: 1.0, step: 0.05 },
};

export type RateZoneId = 'slow' | 'recommended' | 'aggressive' | 'veryAggressive';

export interface RateZone {
  id: RateZoneId;
  label: string;
  from: number;
  to: number;
}

export const RATE_ZONES: Record<Exclude<GoalType, 'maintain'>, RateZone[]> = {
  cut: [
    { id: 'slow', label: 'Yavaş', from: 0.25, to: 0.5 },
    { id: 'recommended', label: 'Önerilen', from: 0.5, to: 1.0 },
    { id: 'aggressive', label: 'Agresif', from: 1.0, to: 1.25 },
    { id: 'veryAggressive', label: 'Çok Agresif / Kas Kaybı Riski', from: 1.25, to: 1.5 },
  ],
  bulk: [
    { id: 'slow', label: 'Yavaş', from: 0.1, to: 0.25 },
    { id: 'recommended', label: 'Önerilen', from: 0.25, to: 0.5 },
    { id: 'aggressive', label: 'Agresif', from: 0.5, to: 0.75 },
    { id: 'veryAggressive', label: 'Çok Agresif / Yağlanma Riski', from: 0.75, to: 1.0 },
  ],
};

/** Sınırlar: %0,5 ve %1,0 "Önerilen"e, %1,25 "Agresif"e dahildir. */
export function rateZone(goalType: GoalType, ratePct: number): RateZone | null {
  if (goalType === 'maintain') return null;
  const zones = RATE_ZONES[goalType];
  const eps = 1e-9;
  if (ratePct < zones[1].from - eps) return zones[0];
  if (ratePct <= zones[1].to + eps) return zones[1];
  if (ratePct <= zones[2].to + eps) return zones[2];
  return zones[3];
}

export interface CalorieTarget {
  /** Taban uygulanmış hedef */
  target: number;
  /** Taban öncesi ham hedef */
  raw: number;
  floorActive: boolean;
  plannedKgPerWeek: number;
  effectiveKgPerWeek: number;
}

export function computeCalorieTarget(params: {
  tdee: number;
  goalType: GoalType;
  ratePct: number;
  weightKg: number;
  floor: number;
}): CalorieTarget {
  const { tdee, goalType, ratePct, weightKg, floor } = params;
  const weekly = (ratePct / 100) * weightKg;
  const plannedKgPerWeek = goalType === 'cut' ? -weekly : goalType === 'bulk' ? weekly : 0;
  const raw = tdee + (plannedKgPerWeek * KCAL_PER_KG) / 7;
  const target = Math.max(round5(raw), floor);
  const floorActive = raw < floor - 0.5;
  return {
    target,
    raw: Math.round(raw),
    floorActive,
    plannedKgPerWeek,
    effectiveKgPerWeek: ((target - tdee) * 7) / KCAL_PER_KG,
  };
}

export interface MacroResult extends MacroGrams {
  warnings: string[];
}

export function proteinGrams(settings: MacroSettings, refWeightKg: number): number {
  return settings.proteinMode === 'fixed' ? settings.proteinFixedG : settings.proteinPerKg * refWeightKg;
}

/**
 * Protein sabitlendikten sonra kalan kalorinin karbonhidrata giden payı (kcal yüzdesi).
 * Kalan kısım yağa gider. Ön ayarlar ve kaydırıcı bu tek değeri değiştirir.
 */
export const CARB_SHARE_LIMITS = { min: 5, max: 95 } as const;

export interface CarbFatPreset {
  id: 'balanced' | 'lowFat' | 'lowCarb' | 'keto';
  name: string;
  carbPct: number;
}

export const CARB_FAT_PRESETS: readonly CarbFatPreset[] = [
  { id: 'balanced', name: 'Dengeli', carbPct: 50 },
  { id: 'lowFat', name: 'Düşük yağ / yüksek karb', carbPct: 70 },
  { id: 'lowCarb', name: 'Düşük karb / yüksek yağ', carbPct: 30 },
  { id: 'keto', name: 'Ketojenik', carbPct: 10 },
];

export function clampCarbShare(pct: number): number {
  if (!Number.isFinite(pct)) return 50;
  return Math.min(CARB_SHARE_LIMITS.max, Math.max(CARB_SHARE_LIMITS.min, Math.round(pct)));
}

export function presetFor(carbPct: number): CarbFatPreset | null {
  return CARB_FAT_PRESETS.find((p) => p.carbPct === Math.round(carbPct)) ?? null;
}

/** Yağ için güvenlik alt sınırları: vücut ağırlığı başına 0,5 g ve toplam kalorinin %15'i */
export const FAT_MIN_G_PER_KG = 0.5;
export const FAT_MIN_PCT = 15;

export interface FatCheck {
  /** Vücut ağırlığı başına yağ (g/kg); kilo bilinmiyorsa null */
  gPerKg: number | null;
  /** Yağın toplam kaloriye oranı (%) */
  pct: number;
  lowPerKg: boolean;
  lowPct: boolean;
  low: boolean;
}

export function fatCheck(fatG: number, calories: number, bodyWeightKg: number | null): FatCheck {
  const gPerKg = bodyWeightKg && bodyWeightKg > 0 ? fatG / bodyWeightKg : null;
  const pct = calories > 0 ? ((fatG * 9) / calories) * 100 : 0;
  const lowPerKg = gPerKg != null && gPerKg < FAT_MIN_G_PER_KG;
  const lowPct = calories > 0 && pct < FAT_MIN_PCT;
  return { gPerKg, pct, lowPerKg, lowPct, low: lowPerKg || lowPct };
}

/**
 * Protein önce ayrılır (g × 4 kcal); kalan kalori karbonhidrat (4 kcal/g) ve yağ (9 kcal/g) arasında
 * kalan kalorinin karbonhidrat payına göre bölünür. Kalori döngüsünde her gün kendi kalorisiyle
 * çağrıldığı için protein her gün aynı kalır, değişen kalori karb ve yağa aynı oranla dağılır.
 */
export function computeMacros(calories: number, settings: MacroSettings, refWeightKg: number): MacroResult {
  const warnings: string[] = [];
  const protein = Math.max(0, proteinGrams(settings, refWeightKg));
  const proteinKcal = protein * 4;
  const remaining = calories - proteinKcal;
  if (remaining < 0) warnings.push('Protein hedefi tek başına kalori hedefini aşıyor; protein miktarını düşür.');
  const rest = Math.max(0, remaining);
  const carbShare = Math.min(100, Math.max(0, settings.carbSharePct)) / 100;
  const carbs = (rest * carbShare) / 4;
  const fat = (rest * (1 - carbShare)) / 9;
  return { protein: Math.round(protein), carbs: Math.round(carbs), fat: Math.round(fat), warnings };
}

export interface CycleSplit {
  high: number;
  low: number;
  active: boolean;
}

/**
 * Haftalık kalori döngüsü (MacroFactor kuralı): yüksek günler normal günlerin (1 + X) katını alır,
 * haftalık toplam 7 × ortalama sabit kalır. h yüksek gün için: normal = 7·ort / (7 + h·X).
 * Normal günler kalori tabanının altına inmez; taban devreye girerse fark yüksek günlerden düşülür.
 */
export function cycleCalories(avg: number, cycling: MacroSettings['cycling'], floor: number): CycleSplit {
  const h = cycling.highDays.length;
  if (!cycling.enabled || h === 0 || h >= 7 || cycling.boostPct <= 0) return { high: avg, low: avg, active: false };
  const b = cycling.boostPct / 100;
  let low = (7 * avg) / (7 + h * b);
  let high = low * (1 + b);
  if (low < floor) {
    low = floor;
    high = Math.max(floor, (7 * avg - (7 - h) * low) / h);
  }
  const active = high - low > 1;
  return { high: round5(high), low: round5(low), active };
}

/** Protein g/kg hesabında kullanılan kilo: güncel, hedef ya da (yağ oranı varsa) yağsız kütle */
export function proteinReferenceKg(
  macros: Pick<MacroSettings, 'proteinRef'>,
  profile: Pick<Profile, 'goalWeightKg' | 'bodyFatPct'>,
  weightKg: number,
): number {
  if (macros.proteinRef === 'goal') return profile.goalWeightKg;
  if (macros.proteinRef === 'lean' && hasBodyFat(profile)) return leanMass(weightKg, profile.bodyFatPct as number);
  return weightKg;
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function buildPlanEntry(params: {
  date: ISODate;
  reason: PlanReason;
  tdee: number;
  weightKg: number;
  goal: GoalSettings;
  macros: MacroSettings;
  profile: Profile;
  dietBreakActive: boolean;
}): PlanEntry {
  const { date, reason, tdee, weightKg, goal, macros, profile, dietBreakActive } = params;
  const goalType: GoalType = dietBreakActive ? 'maintain' : goal.goalType;
  const t = computeCalorieTarget({ tdee, goalType, ratePct: goal.ratePct, weightKg, floor: goal.calorieFloor });
  const proteinRefKg = proteinReferenceKg(macros, profile, weightKg);
  const m = computeMacros(t.target, macros, proteinRefKg);
  return {
    id: newId(),
    date,
    reason,
    createdAt: Date.now(),
    tdee: Math.round(tdee),
    weightKg,
    goalType,
    ratePct: goal.ratePct,
    calorieFloor: goal.calorieFloor,
    calories: t.target,
    floorActive: t.floorActive,
    plannedKgPerWeek: t.plannedKgPerWeek,
    effectiveKgPerWeek: t.effectiveKgPerWeek,
    macroSettings: structuredCloneSafe(macros),
    proteinRefKg,
    macros: { protein: m.protein, carbs: m.carbs, fat: m.fat },
  };
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Tarihi o güne eşit ya da önce olan en son plan kaydı */
export function activePlanEntry(plan: PlanEntry[], date: ISODate): PlanEntry | null {
  let found: PlanEntry | null = null;
  for (const entry of plan) {
    if (entry.date <= date) found = entry;
    else break;
  }
  return found ?? plan[0] ?? null;
}

/** Aynı tarihteki kaydı değiştirir, listeyi tarihe göre sıralı tutar */
export function upsertPlanEntry(plan: PlanEntry[], entry: PlanEntry): PlanEntry[] {
  const next = plan.filter((p) => p.date !== entry.date);
  next.push(entry);
  next.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt));
  return next;
}
