import type { ActivityLevel, Profile, Sex } from '../types';

/** 1 kg vücut dokusu ≈ 7700 kcal (3500 kcal/lb kuralının metrik karşılığı) */
export const KCAL_PER_KG = 7700;

/**
 * Standart aktivite çarpanları (Harris-Benedict / Katch-McArdle hesaplarında kullanılan klasik set).
 * Çarpan BMR'ye uygulanır ve günlük yaşam, egzersiz ve besinlerin termik etkisini birlikte kapsar.
 */
export const ACTIVITY_LEVELS: Record<ActivityLevel, { label: string; short: string; factor: number; description: string }> = {
  sedentary: { label: 'Sedanter', short: 'Sedanter', factor: 1.2, description: 'Masa başı, düzenli egzersiz yok' },
  light: { label: 'Haftada 1–2 gün', short: 'Hafif aktif', factor: 1.375, description: 'Hafif aktif: haftada 1–2 gün egzersiz' },
  moderate: { label: 'Haftada 3–4 gün', short: 'Orta aktif', factor: 1.55, description: 'Orta aktif: haftada 3–4 gün egzersiz' },
  very: { label: 'Haftada 5–6 gün', short: 'Çok aktif', factor: 1.725, description: 'Çok aktif: haftada 5–6 gün egzersiz' },
  athlete: { label: 'Yoğun sporcu', short: 'Sporcu', factor: 1.9, description: 'Günde iki antrenman ya da ağır bedensel iş' },
};

export const ACTIVITY_ORDER: ActivityLevel[] = ['sedentary', 'light', 'moderate', 'very', 'athlete'];

export function isActivityLevel(v: unknown): v is ActivityLevel {
  return typeof v === 'string' && v in ACTIVITY_LEVELS;
}

type BmrProfile = Pick<Profile, 'sex' | 'age' | 'heightCm' | 'bodyFatPct'>;

/** Mifflin-St Jeor BMR (kcal/gün) — Mifflin ve ark. 1990 */
export function bmrMifflin(sex: Sex, weightKg: number, heightCm: number, age: number): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
}

export function leanMass(weightKg: number, bodyFatPct: number): number {
  return weightKg * (1 - bodyFatPct / 100);
}

/** Katch-McArdle BMR (kcal/gün) = 370 + 21,6 × yağsız kütle (Cunningham 1991 denklemi) */
export function bmrKatch(weightKg: number, bodyFatPct: number): number {
  return 370 + 21.6 * leanMass(weightKg, bodyFatPct);
}

export function hasBodyFat(profile: Pick<Profile, 'bodyFatPct'>): boolean {
  return profile.bodyFatPct != null && profile.bodyFatPct > 2 && profile.bodyFatPct < 70;
}

/** Yağ oranı girildiyse Katch-McArdle, girilmediyse Mifflin-St Jeor */
export function formulaBmr(profile: BmrProfile, weightKg: number): number {
  if (hasBodyFat(profile)) return bmrKatch(weightKg, profile.bodyFatPct as number);
  return bmrMifflin(profile.sex, weightKg, profile.heightCm, profile.age);
}

export function formulaName(profile: Pick<Profile, 'bodyFatPct'>): string {
  return hasBodyFat(profile) ? 'Katch-McArdle' : 'Mifflin-St Jeor';
}

/** Başlangıç (formül) TDEE = BMR × aktivite çarpanı */
export function formulaTdee(profile: BmrProfile & Pick<Profile, 'activity'>, weightKg: number): number {
  return formulaBmr(profile, weightKg) * ACTIVITY_LEVELS[profile.activity].factor;
}

/** Hesap dökümü için tüm ara değerler */
export interface EnergyBreakdown {
  weightKg: number;
  method: 'katch' | 'mifflin';
  leanMassKg: number | null;
  fatMassKg: number | null;
  katch: number | null;
  mifflin: number;
  bmr: number;
  activity: ActivityLevel;
  factor: number;
  tdee: number;
}

export function energyBreakdown(profile: BmrProfile & Pick<Profile, 'activity'>, weightKg: number): EnergyBreakdown {
  const bf = hasBodyFat(profile) ? (profile.bodyFatPct as number) : null;
  const katch = bf != null ? bmrKatch(weightKg, bf) : null;
  const mifflin = bmrMifflin(profile.sex, weightKg, profile.heightCm, profile.age);
  const bmr = katch ?? mifflin;
  const factor = ACTIVITY_LEVELS[profile.activity].factor;
  return {
    weightKg,
    method: katch != null ? 'katch' : 'mifflin',
    leanMassKg: bf != null ? leanMass(weightKg, bf) : null,
    fatMassKg: bf != null ? weightKg - leanMass(weightKg, bf) : null,
    katch,
    mifflin,
    bmr,
    activity: profile.activity,
    factor,
    tdee: bmr * factor,
  };
}

/**
 * ABD Donanması (US Navy) çevre ölçüsü yöntemi — Hodgdon & Beckett 1984, metrik (cm).
 * Erkek: bel (göbek hizası) ve boyun; kadın: bel (en ince yer), kalça (en geniş yer) ve boyun.
 */
export function navyBodyFat(
  sex: Sex,
  heightCm: number,
  waistCm?: number,
  neckCm?: number,
  hipCm?: number,
): number | null {
  if (!waistCm || !neckCm || !heightCm) return null;
  let value: number;
  if (sex === 'male') {
    const diff = waistCm - neckCm;
    if (diff <= 0) return null;
    value = 495 / (1.0324 - 0.19077 * Math.log10(diff) + 0.15456 * Math.log10(heightCm)) - 450;
  } else {
    if (!hipCm) return null;
    const sum = waistCm + hipCm - neckCm;
    if (sum <= 0) return null;
    value = 495 / (1.29579 - 0.35004 * Math.log10(sum) + 0.221 * Math.log10(heightCm)) - 450;
  }
  if (!Number.isFinite(value)) return null;
  return Math.min(65, Math.max(2, value));
}
