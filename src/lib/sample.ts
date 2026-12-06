/**
 * "Örnek 30 Günlük Veri": algoritmayı ve grafikleri hemen test etmek için gerçekçi, deterministik veri.
 * Profil: 192 cm, ~114,6 kg ile başlayan, %31 yağ oranlı, haftada 3–4 gün antrenman yapan bir erkek;
 * hedef 95 kg, Çarşamba ve Cumartesi +%10 yüksek kalori günleri. 15. günde hız %1'den %1,15'e
 * çıkarılır (hedef geçmişinde iki kayıt görünür).
 *
 * Arka planda bilinen bir "gerçek" model çalışır: gerçek TDEE formülden ~180 kcal düşük, su tutumu
 * AR(1) gürültü + olay etkileri (tuzlu yemek, yüksek karb, ağır antrenman…), diyetin ilk günlerinde
 * hafif glikojen/su kaybı. Tartı ~2 günde bir, bir gün "eksik sayıldı", bir gün "tahmini giriş".
 * Check-in'ler gün gün uygulamanın kendi mantığıyla üretilir; kaloriler o günkü hedefin etrafında oynar.
 */
import type { AppState, ISODate, MacroSettings, PhotoPose, Profile, WeightTag } from '../types';
import { addDays, weekday } from './date';
import { formulaBmr, formulaTdee } from './formulas';
import { gaussian, mulberry32 } from './rng';
import { buildDailyTargets } from './weekPlan';
import { addPhotos, completeOnboarding, createInitialState, runMaintenance, saveDay, setCycleDay, startNewGoal } from './state';

const WEIGH_DAYS = new Set([0, 2, 3, 5, 7, 8, 10, 12, 14, 15, 17, 19, 21, 22, 24, 26, 28, 29]);

/** Olay günü → ertesi sabahki tartıya etiket ve su etkisi */
const EVENTS: { day: number; tag: WeightTag; waterKg: number; extraKcal: number }[] = [
  { day: 4, tag: 'hardTraining', waterKg: 0.45, extraKcal: 150 },
  { day: 9, tag: 'salty', waterKg: 0.85, extraKcal: 120 },
  { day: 13, tag: 'highCarb', waterKg: 0.75, extraKcal: 650 },
  { day: 16, tag: 'poorSleep', waterKg: 0.25, extraKcal: 180 },
  { day: 20, tag: 'lateMeal', waterKg: 0.35, extraKcal: 90 },
  { day: 23, tag: 'hardTraining', waterKg: 0.4, extraKcal: 140 },
  { day: 28, tag: 'salty', waterKg: 1.3, extraKcal: 280 },
];

const SKIPPED_DAY = 11;
const ESTIMATED_DAY = 18;
const TOTAL_DAYS = 30;
/** Örnek fotoğraf günleri: 24. günde ölçü yok, fotoğraf en son ölçüyle (21. gün) eşlenir */
const SAMPLE_PHOTO_DAYS: Record<number, PhotoPose[]> = {
  0: ['front', 'side'],
  14: ['front', 'side', 'back'],
  24: ['front'],
  28: ['front', 'side'],
};

export function buildSampleState(today: ISODate): AppState {
  const rand = mulberry32(20261201);
  const noise = (sd: number) => sd * gaussian(rand);
  const start = addDays(today, -(TOTAL_DAYS - 1));

  let tissue = 114.15;
  let ar = 0;
  const glycogen = (d: number) => -0.15 + 0.55 * Math.exp(-d / 2.5);
  const eventWater = (d: number) =>
    EVENTS.reduce((sum, e) => (d > e.day ? sum + e.waterKg * Math.pow(0.45, d - e.day - 1) : sum), 0);
  const firstScale = Math.round((tissue + glycogen(0)) * 10) / 10;

  const profile: Omit<Profile, 'startDate'> = {
    sex: 'male',
    age: 30,
    heightCm: 192,
    startWeightKg: firstScale,
    goalWeightKg: 95,
    bodyFatPct: 31,
    activity: 'moderate',
  };
  const macros: MacroSettings = {
    proteinMode: 'perKg',
    proteinPerKg: 1.7,
    proteinRef: 'current',
    proteinFixedG: 192,
    carbSharePct: 46,
    cycling: { enabled: true, highDays: [3, 6], boostPct: 10 },
  };

  let s = completeOnboarding(
    createInitialState(),
    {
      profile,
      goal: { goalType: 'cut', ratePct: 1.0, calorieFloor: 1500 },
      macros,
      checkInDay: weekday(addDays(start, 7)),
    },
    start,
  );

  const fullProfile = s.profile as Profile;
  const trueTdee0 = formulaTdee(fullProfile, tissue) - 180;
  const bmr0 = formulaBmr(fullProfile, tissue);

  for (let d = 0; d < TOTAL_DAYS; d++) {
    const date = addDays(start, d);
    ar = 0.6 * ar + noise(0.17);
    const water = d === 0 ? glycogen(0) : glycogen(d) + ar + eventWater(d);

    if (WEIGH_DAYS.has(d)) {
      const scale = d === 0 ? firstScale : Math.round((tissue + water) * 10) / 10;
      const tags = EVENTS.filter((e) => e.day === d - 1).map((e) => e.tag);
      s = saveDay(s, date, { weightKg: scale, tags });
    }
    // Sabah: vadesi gelen check-in (uygulamadaki gibi)
    s = runMaintenance(s, date);
    // 15. gün: hız %1'den %1,15'e çıkarılır → hedef geçmişinde yeni kayıt
    if (d === 14) s = startNewGoal(s, { goalType: 'cut', ratePct: 1.15, goalWeightKg: 95 }, date);

    // Bugün için henüz kalori girilmedi (gün sonu girişi)
    if (d === TOTAL_DAYS - 1) break;

    // O günün hedefi, uygulamanın o gün göstereceği haliyle (haftalık döngü dengelemesi dahil)
    const targets = buildDailyTargets({ plan: s.plan, overrides: s.cycleOverrides, today: date }).get(date) ?? null;
    const event = EVENTS.find((e) => e.day === d);
    const base = targets ? targets.calories : 2300;
    const eaten = Math.round(base + noise(150) + (event?.extraKcal ?? 0));

    if (d === SKIPPED_DAY) {
      s = saveDay(s, date, { nutrition: { status: 'skipped' } });
    } else if (d === ESTIMATED_DAY) {
      s = saveDay(s, date, { nutrition: { status: 'estimated', calories: Math.round(eaten / 100) * 100 } });
    } else if (targets) {
      const protein = Math.round(targets.protein + noise(12));
      const fat = Math.max(30, Math.round(targets.fat + noise(9) + (event ? 8 : 0)));
      const carbs = Math.max(40, Math.round((eaten - protein * 4 - fat * 9) / 4));
      s = saveDay(s, date, { nutrition: { status: 'logged', calories: eaten, protein, carbs, fat } });
    }

    // Gerçek doku değişimi (gerçek TDEE kiloyla birlikte hafifçe azalır)
    const trueTdee = (trueTdee0 * formulaBmr(fullProfile, tissue)) / bmr0;
    tissue += (eaten - trueTdee) / 7700;

    // Haftalık ölçüler
    if (d % 7 === 0) {
      const week = d / 7;
      s = saveDay(s, date, {
        measurements: {
          waistCm: Math.round((117.6 - 0.6 * week + noise(0.25)) * 10) / 10,
          neckCm: Math.round((44 - 0.08 * week) * 10) / 10,
          // 3. hafta: akıllı tartıdan elle girilen yağ oranı da var
          ...(week === 3 ? { bodyFatPct: 30.6 } : {}),
        },
      });
    }

    // İlerleme fotoğrafları (örnek yer tutucular; cihaza bir şey yazılmaz)
    const poses = SAMPLE_PHOTO_DAYS[d];
    if (poses) {
      s = addPhotos(
        s,
        date,
        poses.map((pose, k) => ({ id: `sample-${date}-${pose}-${d}`, pose, addedAt: Date.parse(`${date}T07:3${k}:00Z`) })),
      );
    }
  }

  // Bu hafta için tek seferlik bir yüksek gün (ör. akşam daveti): tekrarlayan desende olmayan ilk uygun gün
  const extra = [2, 3, 4, 5].map((n) => addDays(today, n)).find((d) => ![3, 6].includes(weekday(d)));
  if (extra) s = setCycleDay(s, extra, true, today);

  // Eski check-in özetleri görülmüş sayılır; yalnızca sonuncusu açılışta gösterilir
  const lastId = s.checkIns[s.checkIns.length - 1]?.id;
  return { ...s, checkIns: s.checkIns.map((c) => ({ ...c, acknowledged: c.id !== lastId })) };
}
