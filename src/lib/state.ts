/**
 * Uygulama durumu üzerinde saf işlemler (React'ten bağımsız, test edilebilir).
 */
import type { AppState, CheckInRecord, CycleOverride, DayLog, DietBreak, GoalRecord, GoalSettings, GoalType, ISODate, MacroSettings, Measurements, Nutrition, PlanReason, Profile, WeightTag, PhotoPose, PhotoRef } from '../types';
import { addDays, diffDays, isValidISODate, weekday } from './date';
import { runEngine, type EngineResult } from './engine';
import { formulaTdee, isActivityLevel } from './formulas';
import { activePlanEntry, buildPlanEntry, newId, upsertPlanEntry } from './targets';
import { patternIsHigh } from './weekPlan';
import { lastWeekSummary, plannedChange } from './analytics';

export const DEFAULT_GOAL: GoalSettings = { goalType: 'cut', ratePct: 0.75, calorieFloor: 1500 };

export const DEFAULT_MACROS: MacroSettings = {
  proteinMode: 'perKg',
  proteinPerKg: 1.8,
  proteinRef: 'current',
  proteinFixedG: 160,
  carbSharePct: 55,
  cycling: { enabled: false, highDays: [3, 6], boostPct: 10 },
};

export function createInitialState(): AppState {
  return {
    version: 1,
    profile: null,
    goal: { ...DEFAULT_GOAL },
    macros: JSON.parse(JSON.stringify(DEFAULT_MACROS)) as MacroSettings,
    checkInDay: 1,
    logs: {},
    plan: [],
    checkIns: [],
    dietBreak: null,
    cycleOverrides: [],
    goalHistory: [],
    settings: { trendAlpha: 0.1 },
  };
}

interface EngineCacheEntry {
  profile: AppState['profile'];
  logs: AppState['logs'];
  alpha: number;
  asOf: ISODate;
  result: EngineResult;
}
let engineCache: EngineCacheEntry[] = [];

/**
 * Motor yalnızca profile, kayıtlara ve trend katsayısına bağlıdır. Makro ya da hedef ayarı değişince
 * (ör. karb/yağ kaydırıcısı sürüklenirken) aynı sonuç yeniden kullanılır; durum değişmez (immutable)
 * güncellendiği için nesne kimliği karşılaştırması yeterlidir.
 */
export function engineFor(state: AppState, asOf: ISODate): EngineResult | null {
  if (!state.profile) return null;
  const alpha = state.settings.trendAlpha;
  const hit = engineCache.find((c) => c.profile === state.profile && c.logs === state.logs && c.alpha === alpha && c.asOf === asOf);
  if (hit) return hit.result;
  const result = runEngine({ profile: state.profile, logs: state.logs, alpha, asOf });
  engineCache = [{ profile: state.profile, logs: state.logs, alpha, asOf, result }, ...engineCache].slice(0, 6);
  return result;
}

export function isDietBreakActive(db: DietBreak | null, date: ISODate): boolean {
  return !!db && date >= db.startDate && date < db.endDate;
}

/** Plana yazılacak TDEE: kalibrasyonda formül (güncel profil), sonrasında check-in'de kilitlenen değer */
function lockedTdee(state: AppState, result: EngineResult, date: ISODate): number {
  const active = activePlanEntry(state.plan, date);
  if (!active || result.today.phase === 'calibrating') return Math.round(result.today.tdee);
  return active.tdee;
}

/** Aynı güne ikinci kez plan yazılırsa dönem başlangıcı bilgisi kaybolmasın */
const REASON_RANK: Record<PlanReason, number> = {
  onboarding: 5,
  program: 4,
  checkin: 3,
  dietBreakStart: 2,
  dietBreakEnd: 2,
  settings: 1,
};

/** Bugünkü ayarlarla plana yeni kayıt ekler (TDEE değişmez) */
export function replan(state: AppState, date: ISODate, reason: PlanReason): AppState {
  if (!state.profile) return state;
  const result = engineFor(state, date);
  if (!result) return state;
  const existing = state.plan.find((p) => p.date === date);
  const finalReason = existing && REASON_RANK[existing.reason] > REASON_RANK[reason] ? existing.reason : reason;
  const entry = buildPlanEntry({
    date,
    reason: finalReason,
    tdee: lockedTdee(state, result, date),
    weightKg: result.today.trend ?? state.profile.startWeightKg,
    goal: state.goal,
    macros: state.macros,
    profile: state.profile,
    dietBreakActive: isDietBreakActive(state.dietBreak, date),
  });
  return { ...state, plan: upsertPlanEntry(state.plan, entry) };
}

/** Programın başladığı gün: son "Yeni program" ya da ilk kurulum */
export function programStartDate(state: AppState): ISODate | null {
  let found: ISODate | null = null;
  for (const p of state.plan) if (p.reason === 'onboarding' || p.reason === 'program') found = p.date;
  return found ?? state.plan[0]?.date ?? null;
}

export interface OnboardingInput {
  profile: Omit<Profile, 'startDate'>;
  goal: GoalSettings;
  macros: MacroSettings;
  checkInDay: number;
}

export function completeOnboarding(state: AppState, input: OnboardingInput, today: ISODate): AppState {
  const profile: Profile = { ...input.profile, startDate: today };
  let next: AppState = {
    ...state,
    profile,
    goal: input.goal,
    macros: input.macros,
    checkInDay: input.checkInDay,
    plan: [],
    checkIns: [],
    dietBreak: null,
    cycleOverrides: [],
    goalHistory: [goalRecord(input.goal.goalType, input.goal.ratePct, profile.goalWeightKg, today, profile.startWeightKg)],
  };
  if (next.logs[today]?.weightKg == null) next = saveDay(next, today, { weightKg: profile.startWeightKg });
  const entry = buildPlanEntry({
    date: today,
    reason: 'onboarding',
    tdee: formulaTdee(profile, profile.startWeightKg),
    weightKg: profile.startWeightKg,
    goal: input.goal,
    macros: input.macros,
    profile,
    dietBreakActive: false,
  });
  return { ...next, plan: [entry] };
}

export interface DayPatch {
  weightKg?: number | null;
  tags?: WeightTag[];
  nutrition?: Nutrition | null;
  measurements?: Measurements | null;
}

function isEmptyLog(log: DayLog): boolean {
  return log.weightKg == null && !log.nutrition && !log.measurements && !log.photos?.length;
}

function emptyMeasurements(m: Measurements): boolean {
  return m.waistCm == null && m.neckCm == null && m.hipCm == null && m.bodyFatPct == null;
}

/** Gün kaydını günceller; null değer ilgili alanı siler */
export function saveDay(state: AppState, date: ISODate, patch: DayPatch): AppState {
  const prev: DayLog = state.logs[date] ?? { date };
  const log: DayLog = { ...prev, date };
  if (patch.weightKg !== undefined) {
    if (patch.weightKg == null) {
      delete log.weightKg;
      delete log.tags;
    } else {
      log.weightKg = Math.round(patch.weightKg * 100) / 100;
    }
  }
  if (patch.tags !== undefined && log.weightKg != null) {
    log.tags = patch.tags.length ? [...patch.tags] : undefined;
    if (!log.tags) delete log.tags;
  }
  if (patch.nutrition !== undefined) {
    if (patch.nutrition == null) delete log.nutrition;
    else log.nutrition = cleanNutrition(patch.nutrition);
  }
  if (patch.measurements !== undefined) {
    const m = patch.measurements;
    if (m == null || emptyMeasurements(m)) delete log.measurements;
    else {
      const clean: Measurements = {};
      if (m.waistCm != null) clean.waistCm = m.waistCm;
      if (m.neckCm != null) clean.neckCm = m.neckCm;
      if (m.hipCm != null) clean.hipCm = m.hipCm;
      if (m.bodyFatPct != null) clean.bodyFatPct = m.bodyFatPct;
      log.measurements = clean;
    }
  }
  const logs = { ...state.logs };
  if (isEmptyLog(log)) delete logs[date];
  else logs[date] = log;
  return { ...state, logs };
}

// ── İlerleme fotoğrafları ───────────────────────────────────────────

export const PHOTO_POSES: PhotoPose[] = ['front', 'side', 'back', 'other'];

/** Günün sıradaki fotoğrafına önerilen poz: önce ön, yan, arka; sonra diğer */
export function nextPose(existing: PhotoRef[] | undefined): PhotoPose {
  const used = new Set((existing ?? []).map((p) => p.pose));
  return (['front', 'side', 'back'] as PhotoPose[]).find((p) => !used.has(p)) ?? 'other';
}

export function addPhotos(state: AppState, date: ISODate, refs: PhotoRef[]): AppState {
  if (!refs.length) return state;
  const prev: DayLog = state.logs[date] ?? { date };
  const log: DayLog = { ...prev, date, photos: [...(prev.photos ?? []), ...refs] };
  return { ...state, logs: { ...state.logs, [date]: log } };
}

export function removePhoto(state: AppState, date: ISODate, id: string): AppState {
  const prev = state.logs[date];
  if (!prev?.photos) return state;
  const log: DayLog = { ...prev, photos: prev.photos.filter((p) => p.id !== id) };
  if (!log.photos?.length) delete log.photos;
  const logs = { ...state.logs };
  if (isEmptyLog(log)) delete logs[date];
  else logs[date] = log;
  return { ...state, logs };
}

export function setPhotoPose(state: AppState, date: ISODate, id: string, pose: PhotoPose): AppState {
  const prev = state.logs[date];
  if (!prev?.photos) return state;
  const log: DayLog = { ...prev, photos: prev.photos.map((p) => (p.id === id ? { ...p, pose } : p)) };
  return { ...state, logs: { ...state.logs, [date]: log } };
}

/** Durumda kayıtlı tüm fotoğraf kimlikleri */
export function photoIds(state: AppState): Set<string> {
  const ids = new Set<string>();
  for (const log of Object.values(state.logs)) for (const p of log.photos ?? []) ids.add(p.id);
  return ids;
}

function cleanNutrition(n: Nutrition): Nutrition {
  if (n.status === 'skipped') return { status: 'skipped' };
  const out: Nutrition = { status: n.status };
  if (n.calories != null) out.calories = Math.round(n.calories);
  if (n.protein != null) out.protein = Math.round(n.protein);
  if (n.carbs != null) out.carbs = Math.round(n.carbs);
  if (n.fat != null) out.fat = Math.round(n.fat);
  return out;
}

export function updateProfile(state: AppState, profile: Profile, today: ISODate): AppState {
  const goalHistory =
    state.profile && profile.goalWeightKg !== state.profile.goalWeightKg
      ? patchLatestGoal(state.goalHistory, { goalWeightKg: profile.goalWeightKg })
      : state.goalHistory;
  return replan({ ...state, profile, goalHistory }, today, 'settings');
}

export function applyGoal(state: AppState, goal: GoalSettings, today: ISODate): AppState {
  return updateGoal(state, { goal }, today);
}

export function applyMacros(state: AppState, macros: MacroSettings, today: ISODate): AppState {
  return replan({ ...state, macros }, today, 'settings');
}

// ── Hedef geçmişi ────────────────────────────────────────────────────

export function goalRecord(goalType: GoalType, ratePct: number, goalWeightKg: number, startDate: ISODate, startWeightKg: number): GoalRecord {
  return { id: newId(), startDate, goalType, goalWeightKg, ratePct, startWeightKg: Math.round(startWeightKg * 100) / 100 };
}

function patchLatestGoal(history: GoalRecord[], patch: Partial<Omit<GoalRecord, 'id' | 'startDate' | 'startWeightKg'>>): GoalRecord[] {
  if (!history.length) return history;
  const last = history[history.length - 1];
  return [...history.slice(0, -1), { ...last, ...patch }];
}

/** "Hedefi düzenle": mevcut hedefi yerinde günceller (başlangıç tarihi ve kilosu korunur) */
export function updateGoal(
  state: AppState,
  patch: { goal?: Partial<GoalSettings>; goalWeightKg?: number },
  today: ISODate,
): AppState {
  if (!state.profile) return state;
  const goal: GoalSettings = { ...state.goal, ...patch.goal };
  const profile: Profile = patch.goalWeightKg != null ? { ...state.profile, goalWeightKg: patch.goalWeightKg } : state.profile;
  const goalHistory = patchLatestGoal(state.goalHistory, {
    goalType: goal.goalType,
    ratePct: goal.ratePct,
    goalWeightKg: profile.goalWeightKg,
  });
  return replan({ ...state, goal, profile, goalHistory }, today, 'settings');
}

/** "+ Yeni hedef": geçmişe yeni kayıt açar; başlangıç kilosu bugünkü trend kilo */
export function startNewGoal(
  state: AppState,
  input: { goalType: GoalType; ratePct: number; goalWeightKg: number },
  today: ISODate,
): AppState {
  if (!state.profile) return state;
  const result = engineFor(state, today);
  const startWeight = result?.today.trend ?? state.profile.startWeightKg;
  const record = goalRecord(input.goalType, input.ratePct, input.goalWeightKg, today, startWeight);
  const goalHistory = [...state.goalHistory.filter((r) => r.startDate !== today), record];
  return replan(
    {
      ...state,
      goal: { ...state.goal, goalType: input.goalType, ratePct: input.ratePct },
      profile: { ...state.profile, goalWeightKg: input.goalWeightKg },
      goalHistory,
    },
    today,
    'settings',
  );
}

/** Son hedef kaydı (yoksa mevcut ayarlardan türetilir) */
export function currentGoalRecord(state: AppState): GoalRecord | null {
  if (state.goalHistory.length) return state.goalHistory[state.goalHistory.length - 1];
  if (!state.profile) return null;
  return {
    id: 'g0',
    startDate: state.profile.startDate,
    goalType: state.goal.goalType,
    goalWeightKg: state.profile.goalWeightKg,
    ratePct: state.goal.ratePct,
    startWeightKg: state.profile.startWeightKg,
  };
}

export function startDietBreak(state: AppState, weeks: number, today: ISODate): AppState {
  const dietBreak: DietBreak = { startDate: today, endDate: addDays(today, weeks * 7), weeks };
  return replan({ ...state, dietBreak }, today, 'dietBreakStart');
}

export function endDietBreak(state: AppState, date: ISODate): AppState {
  return replan({ ...state, dietBreak: null }, date, 'dietBreakEnd');
}

/** Süren diyet arasının süresini değiştirir; yeni bitiş bugün ya da öncesiyse arayı bitirir */
export function setDietBreakWeeks(state: AppState, weeks: number, today: ISODate): AppState {
  const db = state.dietBreak;
  if (!db) return startDietBreak(state, weeks, today);
  const endDate = addDays(db.startDate, weeks * 7);
  if (endDate <= today) return endDietBreak(state, today);
  return { ...state, dietBreak: { ...db, endDate, weeks } };
}

// ── Program ──────────────────────────────────────────────────────────

/**
 * "Yeni program": makro/döngü ayarlarıyla bugünden başlayan yeni program dönemi. Bugün ve sonrası için
 * yapılmış tek seferlik yüksek/normal gün seçimleri temizlenir; TDEE geçmişi ve check-in düzeni korunur.
 */
export function startNewProgram(state: AppState, macros: MacroSettings, today: ISODate): AppState {
  const cycleOverrides = state.cycleOverrides.filter((o) => o.date < today);
  return replan({ ...state, macros, cycleOverrides }, today, 'program');
}

// ── Haftalık plan: tek seferlik yüksek gün seçimi ────────────────────

/**
 * Bugün ya da bu haftanın ileri bir gününü yüksek gün yapar / normal bırakır. Seçim tekrarlayan desenle
 * aynı sonuca varıyorsa kayıt 'auto' olur (desene dönülür). Aynı gün yapılan önceki seçimin yerine geçer.
 */
export function setCycleDay(state: AppState, date: ISODate, high: boolean, today: ISODate): AppState {
  if (date < today) return state;
  const entry = activePlanEntry(state.plan, today);
  if (!entry) return state;
  const pattern = patternIsHigh(entry, date);
  const kind: CycleOverride['kind'] = high === pattern ? 'auto' : high ? 'high' : 'normal';
  const rest = state.cycleOverrides.filter((o) => !(o.date === date && o.setOn === today));
  const hadEarlier = rest.some((o) => o.date === date);
  // Daha önce seçim yoksa ve desene dönülüyorsa kayıt gerekmez
  const next = kind === 'auto' && !hadEarlier ? rest : [...rest, { date, kind, setOn: today }];
  return { ...state, cycleOverrides: next };
}

// ── Haftalık check-in ────────────────────────────────────────────────

export function checkInAnchor(state: AppState): ISODate | null {
  const dates = state.checkIns.map((c) => c.date).sort();
  if (dates.length) return dates[dates.length - 1];
  return state.plan[0]?.date ?? null;
}

/** Çapadan sonraki ilk check-in günü; çapaya 4 günden yakınsa bir sonraki hafta */
export function nextCheckInDate(anchor: ISODate, checkInDay: number): ISODate {
  let d = addDays(anchor, 1);
  while (weekday(d) !== checkInDay) d = addDays(d, 1);
  if (diffDays(anchor, d) < 4) d = addDays(d, 7);
  return d;
}

export function upcomingCheckIn(state: AppState): ISODate | null {
  const anchor = checkInAnchor(state);
  return anchor ? nextCheckInDate(anchor, state.checkInDay) : null;
}

/**
 * Check-in: o sabahki adaptif TDEE ile gelecek haftanın hedeflerini yeniler.
 * Güven düşükse TDEE kilitli değerde tutulur; hedef yalnızca güncel kiloya göre ayarlanır.
 */
export function performCheckIn(state: AppState, date: ISODate): AppState {
  const profile = state.profile;
  if (!profile) return state;
  const result = engineFor(state, date);
  if (!result) return state;
  const day = result.today;
  const before = activePlanEntry(state.plan, date);
  const held = day.phase !== 'calibrating' && day.confidence.level === 'low';
  const tdeeAfter = held && before ? before.tdee : Math.round(day.tdee);
  const breakActive = isDietBreakActive(state.dietBreak, date);
  const entry = buildPlanEntry({
    date,
    reason: 'checkin',
    tdee: tdeeAfter,
    weightKg: day.trend ?? profile.startWeightKg,
    goal: state.goal,
    macros: state.macros,
    profile,
    dietBreakActive: breakActive,
  });
  const week = lastWeekSummary(result, date);
  const record: CheckInRecord = {
    id: newId(),
    date,
    createdAt: Date.now(),
    tdeeBefore: before?.tdee ?? tdeeAfter,
    tdeeAfter,
    caloriesBefore: before?.calories ?? entry.calories,
    caloriesAfter: entry.calories,
    macrosBefore: before?.macros ?? entry.macros,
    macrosAfter: entry.macros,
    trendWeight: day.trend,
    trendChange7: week.trendChange7,
    plannedChange7: plannedChange(before, 7),
    avgIntake7: week.avgIntake,
    loggedDays7: week.loggedDays,
    weighIns7: week.weighIns,
    confidence: day.confidence.level,
    phase: day.phase,
    tdeeHeld: held,
    dietBreak: breakActive,
    acknowledged: false,
  };
  return {
    ...state,
    plan: upsertPlanEntry(state.plan, entry),
    checkIns: [...state.checkIns.filter((c) => c.date !== date), record].sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
    ),
  };
}

export function acknowledgeCheckIns(state: AppState): AppState {
  if (!state.checkIns.some((c) => !c.acknowledged)) return state;
  return { ...state, checkIns: state.checkIns.map((c) => (c.acknowledged ? c : { ...c, acknowledged: true })) };
}

/** Uygulama açıldığında / gün değiştiğinde: diyet arası bitişi ve vadesi gelen check-in */
export function runMaintenance(state: AppState, today: ISODate): AppState {
  if (!state.profile || state.plan.length === 0) return state;
  let next = state;
  if (next.dietBreak && next.dietBreak.endDate <= today) next = endDietBreak(next, next.dietBreak.endDate);
  const due = upcomingCheckIn(next);
  if (due && today >= due) next = performCheckIn(next, today);
  return next;
}

// ── İçe aktarma doğrulaması ──────────────────────────────────────────

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Yedekten / birleştirme dosyasından gelen günlük kayıtları doğrular */
export function normalizeLogs(input: unknown): Record<ISODate, DayLog> {
  const logs: Record<ISODate, DayLog> = {};
  if (input && typeof input === 'object') {
    for (const [date, value] of Object.entries(input as Record<string, unknown>)) {
      if (!isValidISODate(date) || !value || typeof value !== 'object') continue;
      const v = value as DayLog;
      const log: DayLog = { date };
      const w = num(v.weightKg);
      if (w != null && w > 20 && w < 400) log.weightKg = w;
      if (Array.isArray(v.tags)) log.tags = v.tags.filter((t): t is WeightTag => typeof t === 'string');
      if (v.nutrition && typeof v.nutrition === 'object' && ['logged', 'estimated', 'skipped'].includes(v.nutrition.status)) {
        log.nutrition = cleanNutrition({
          status: v.nutrition.status,
          calories: num(v.nutrition.calories),
          protein: num(v.nutrition.protein),
          carbs: num(v.nutrition.carbs),
          fat: num(v.nutrition.fat),
        });
      }
      if (v.measurements && typeof v.measurements === 'object') {
        const bf = num(v.measurements.bodyFatPct);
        const m: Measurements = {
          waistCm: num(v.measurements.waistCm),
          neckCm: num(v.measurements.neckCm),
          hipCm: num(v.measurements.hipCm),
          bodyFatPct: bf != null && bf >= 2 && bf <= 70 ? bf : undefined,
        };
        if (!emptyMeasurements(m)) log.measurements = m;
      }
      if (Array.isArray(v.photos)) {
        const photos = v.photos
          .filter((ph): ph is PhotoRef => !!ph && typeof ph === 'object' && typeof ph.id === 'string' && ph.id.length > 0 && ph.id.length < 80)
          .map((ph) => ({ id: ph.id, pose: PHOTO_POSES.includes(ph.pose) ? ph.pose : ('other' as PhotoPose), addedAt: num(ph.addedAt) ?? 0 }));
        if (photos.length) log.photos = photos;
      }
      if (!isEmptyLog(log)) logs[date] = log;
    }
  }
  return logs;
}

export interface MergeSummary {
  days: number;
  nutritionDays: number;
  weighIns: number;
}

export function summarizeLogs(logs: Record<ISODate, DayLog>): MergeSummary {
  const list = Object.values(logs);
  return {
    days: list.length,
    nutritionDays: list.filter((l) => l.nutrition && l.nutrition.status !== 'skipped').length,
    weighIns: list.filter((l) => l.weightKg != null).length,
  };
}

/**
 * Birleştirerek içe aktarma: dosyadaki günlerde gelen alanlar (tartı, beslenme, ölçüler)
 * mevcut kaydın yerine geçer; fotoğraflar, diğer günler, plan ve ayarlar olduğu gibi kalır.
 */
export function mergeLogs(state: AppState, incoming: Record<ISODate, DayLog>): AppState {
  const logs = { ...state.logs };
  for (const [date, inc] of Object.entries(incoming)) {
    const prev: DayLog = logs[date] ?? { date };
    const next: DayLog = { ...prev, date };
    if (inc.weightKg != null) {
      next.weightKg = inc.weightKg;
      if (inc.tags) next.tags = [...inc.tags];
    }
    if (inc.nutrition) next.nutrition = { ...inc.nutrition };
    if (inc.measurements) next.measurements = { ...inc.measurements };
    if (!isEmptyLog(next)) logs[date] = next;
  }
  return { ...state, logs };
}

/** Dışarıdan gelen JSON'u güvenli bir AppState'e dönüştürür (eksik alanlar varsayılanla dolar) */
export function normalizeState(input: unknown): AppState {
  const base = createInitialState();
  if (!input || typeof input !== 'object') throw new Error('Geçersiz yedek dosyası.');
  const raw = input as Partial<AppState>;
  const logs = normalizeLogs(raw.logs);
  const rawProfile = raw.profile && typeof raw.profile === 'object' ? (raw.profile as Profile) : null;
  if (rawProfile && (!isValidISODate(rawProfile.startDate) || !num(rawProfile.heightCm) || !num(rawProfile.startWeightKg))) {
    throw new Error('Yedekteki profil bilgileri eksik.');
  }
  const profile: Profile | null = rawProfile
    ? { ...rawProfile, activity: isActivityLevel(rawProfile.activity) ? rawProfile.activity : 'moderate' }
    : null;
  const goal: GoalSettings = { ...base.goal, ...(raw.goal ?? {}) };
  const macros: MacroSettings = {
    ...base.macros,
    ...(raw.macros ?? {}),
    cycling: { ...base.macros.cycling, ...(raw.macros?.cycling ?? {}) },
  };
  if (!['current', 'goal', 'lean'].includes(macros.proteinRef)) macros.proteinRef = 'current';
  const goalHistory: GoalRecord[] = Array.isArray(raw.goalHistory)
    ? raw.goalHistory.filter(
        (g): g is GoalRecord =>
          !!g && isValidISODate(g.startDate) && ['cut', 'maintain', 'bulk'].includes(g.goalType) && !!num(g.goalWeightKg) && !!num(g.startWeightKg),
      )
    : [];
  if (!goalHistory.length && profile) {
    goalHistory.push({
      id: 'g0',
      startDate: profile.startDate,
      goalType: goal.goalType,
      goalWeightKg: profile.goalWeightKg,
      ratePct: goal.ratePct,
      startWeightKg: profile.startWeightKg,
    });
  }
  return {
    ...base,
    profile,
    goal,
    macros,
    checkInDay: num(raw.checkInDay) ?? base.checkInDay,
    logs,
    plan: Array.isArray(raw.plan) ? raw.plan.filter((p) => p && isValidISODate(p.date)) : [],
    checkIns: Array.isArray(raw.checkIns) ? raw.checkIns.filter((c) => c && isValidISODate(c.date)) : [],
    dietBreak:
      raw.dietBreak && isValidISODate(raw.dietBreak.startDate) && isValidISODate(raw.dietBreak.endDate)
        ? raw.dietBreak
        : null,
    cycleOverrides: Array.isArray(raw.cycleOverrides)
      ? raw.cycleOverrides.filter(
          (o): o is CycleOverride =>
            !!o && isValidISODate(o.date) && isValidISODate(o.setOn) && ['high', 'normal', 'auto'].includes(o.kind),
        )
      : [],
    goalHistory,
    settings: { ...base.settings, ...(raw.settings ?? {}) },
  };
}

/** Profil var ama plan yoksa (ör. eski yedek) bugünden bir plan oluşturur */
export function ensurePlan(state: AppState, today: ISODate): AppState {
  if (!state.profile || state.plan.length) return state;
  return replan(state, today, 'settings');
}
