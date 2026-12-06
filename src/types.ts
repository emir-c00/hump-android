import type { ISODate } from './lib/date';

export type { ISODate };

export type Sex = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'very' | 'athlete';
export type GoalType = 'cut' | 'maintain' | 'bulk';
export type WeightTag = 'salty' | 'poorSleep' | 'hardTraining' | 'lateMeal' | 'highCarb';
/** logged: girildi · estimated: tahmini giriş · skipped: "eksik say", algoritmaya katılmaz */
export type NutritionStatus = 'logged' | 'estimated' | 'skipped';
export type ConfidenceLevel = 'low' | 'medium' | 'high';
/** calibrating: ilk 14 gün formül · adaptive: veriyle güncelleniyor · paused: veri yetersiz, güncelleme durdu */
export type Phase = 'calibrating' | 'adaptive' | 'paused';
/** program: "Yeni program" ile başlatılan program dönemi */
export type PlanReason = 'onboarding' | 'program' | 'checkin' | 'settings' | 'dietBreakStart' | 'dietBreakEnd';

export interface Profile {
  sex: Sex;
  age: number;
  heightCm: number;
  startWeightKg: number;
  goalWeightKg: number;
  /** İsteğe bağlı. Girilirse Katch-McArdle, girilmezse Mifflin-St Jeor kullanılır. */
  bodyFatPct: number | null;
  activity: ActivityLevel;
  startDate: ISODate;
}

export interface GoalSettings {
  goalType: GoalType;
  /** Haftalık hedef değişim, vücut ağırlığının yüzdesi (ör. 0.75 = %0,75/hafta) */
  ratePct: number;
  /** Günlük kalori hedefinin inemeyeceği alt sınır */
  calorieFloor: number;
}

export interface CyclingSettings {
  enabled: boolean;
  /** Yüksek kalori günleri (0 = Pazar … 6 = Cumartesi) */
  highDays: number[];
  /** Yüksek günler, aynı haftanın normal günlerinden bu yüzde kadar fazla alır (MacroFactor kuralı) */
  boostPct: number;
}

export interface MacroSettings {
  proteinMode: 'perKg' | 'fixed';
  proteinPerKg: number;
  /** g/kg hesabında hangi kilo: güncel (trend), hedef ya da yağsız kütle */
  proteinRef: 'current' | 'goal' | 'lean';
  proteinFixedG: number;
  /** Proteinden kalan kalorinin karbonhidrata giden yüzdesi (geri kalanı yağ) */
  carbSharePct: number;
  cycling: CyclingSettings;
}

export interface Nutrition {
  status: NutritionStatus;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export interface Measurements {
  waistCm?: number;
  neckCm?: number;
  hipCm?: number;
  /** Elle girilen yağ oranı (akıllı tartı, DEXA vb.); varsa mezura hesabının yerine geçer */
  bodyFatPct?: number;
}

export type PhotoPose = 'front' | 'side' | 'back' | 'other';

/** İlerleme fotoğrafı: görüntünün kendisi cihazda (IndexedDB) durur, durumda yalnızca kimliği */
export interface PhotoRef {
  id: string;
  pose: PhotoPose;
  addedAt: number;
}

export interface DayLog {
  date: ISODate;
  weightKg?: number;
  tags?: WeightTag[];
  nutrition?: Nutrition;
  measurements?: Measurements;
  photos?: PhotoRef[];
}

export interface DietBreak {
  startDate: ISODate;
  /** Bu tarihte diyet otomatik olarak kaldığı yerden devam eder */
  endDate: ISODate;
  weeks: number;
}

export interface MacroGrams {
  protein: number;
  carbs: number;
  fat: number;
}

/**
 * Plan zaman çizelgesi. Bir günün hedefi, tarihi o güne eşit ya da önce olan en son kayıttan gelir.
 * TDEE yalnızca check-in'de değişir; ayar değişiklikleri aynı (kilitli) TDEE ile yeni kayıt açar.
 */
export interface PlanEntry {
  id: string;
  date: ISODate;
  reason: PlanReason;
  createdAt: number;
  /** Bu plan için kilitlenen TDEE */
  tdee: number;
  /** Hesapta kullanılan trend kilo */
  weightKg: number;
  /** Etkin hedef tipi (diyet arasında 'maintain') */
  goalType: GoalType;
  ratePct: number;
  calorieFloor: number;
  /** Haftalık ortalama günlük kalori hedefi (taban uygulanmış) */
  calories: number;
  floorActive: boolean;
  /** Seçilen hıza göre planlanan değişim (kg/hafta, işaretli) */
  plannedKgPerWeek: number;
  /** Taban sonrası gerçekten uygulanan değişim (kg/hafta, işaretli) */
  effectiveKgPerWeek: number;
  macroSettings: MacroSettings;
  proteinRefKg: number;
  /** Ortalama bir gün için makrolar */
  macros: MacroGrams;
}

export interface CheckInRecord {
  id: string;
  date: ISODate;
  createdAt: number;
  tdeeBefore: number;
  tdeeAfter: number;
  caloriesBefore: number;
  caloriesAfter: number;
  macrosBefore: MacroGrams;
  macrosAfter: MacroGrams;
  trendWeight: number | null;
  trendChange7: number | null;
  plannedChange7: number;
  avgIntake7: number | null;
  loggedDays7: number;
  weighIns7: number;
  confidence: ConfidenceLevel;
  phase: Phase;
  /** Veri yetersiz olduğu için TDEE değiştirilmedi */
  tdeeHeld: boolean;
  dietBreak: boolean;
  acknowledged: boolean;
}

/**
 * Tek seferlik döngü seçimi: belirli bir tarihi yüksek gün yap ya da normal bırak.
 * setOn: seçimin yapıldığı gün (geçmiş günler, o gün bilinenlerle yeniden hesaplanabilsin diye).
 * 'auto' seçimi kaldırır, tekrarlayan desene döner.
 */
export interface CycleOverride {
  date: ISODate;
  kind: 'high' | 'normal' | 'auto';
  setOn: ISODate;
}

/** Hedef geçmişi: her "Yeni hedef" yeni kayıt açar; "Hedefi düzenle" son kaydı günceller */
export interface GoalRecord {
  id: string;
  startDate: ISODate;
  goalType: GoalType;
  goalWeightKg: number;
  ratePct: number;
  /** Hedef başladığında trend kilo */
  startWeightKg: number;
}

export interface AppSettings {
  /** Trend kilo EWMA katsayısı (α) */
  trendAlpha: number;
}

export interface AppState {
  version: 1;
  profile: Profile | null;
  goal: GoalSettings;
  macros: MacroSettings;
  /** Haftalık check-in günü (0 = Pazar … 6 = Cumartesi) */
  checkInDay: number;
  logs: Record<ISODate, DayLog>;
  plan: PlanEntry[];
  checkIns: CheckInRecord[];
  dietBreak: DietBreak | null;
  /** Haftalık plandan seçilen tek seferlik yüksek/normal günler */
  cycleOverrides: CycleOverride[];
  goalHistory: GoalRecord[];
  settings: AppSettings;
}
