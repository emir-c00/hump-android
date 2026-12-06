/**
 * Hedef & Kurulum sekmesinin veri modeli. Plan varken her değişiklik anında duruma uygulanır
 * (diğer sekmeler de aynı anda güncellenir); ilk kurulumda değerler yerelde tutulur ve
 * "Planı oluştur" ile kaydedilir.
 */
import type { ActivityLevel, AppState, GoalSettings, MacroSettings, Profile, Sex } from '../../types';
import { applyMacros, DEFAULT_GOAL, DEFAULT_MACROS, updateGoal, updateProfile } from '../../lib/state';

export interface ProfileValues {
  sex: Sex;
  age: number | null;
  heightCm: number | null;
  startWeightKg: number | null;
  goalWeightKg: number | null;
  bodyFatPct: number | null;
  activity: ActivityLevel;
}

export interface SetupModel {
  profile: ProfileValues;
  goal: GoalSettings;
  macros: MacroSettings;
  checkInDay: number;
}

export type SetupChange =
  | { kind: 'profile'; patch: Partial<ProfileValues> }
  | { kind: 'goal'; patch: Partial<GoalSettings> }
  | { kind: 'macros'; value: MacroSettings }
  | { kind: 'checkInDay'; value: number };

export function emptyModel(): SetupModel {
  return {
    profile: { sex: 'male', age: null, heightCm: null, startWeightKg: null, goalWeightKg: null, bodyFatPct: null, activity: 'moderate' },
    goal: { ...DEFAULT_GOAL },
    macros: JSON.parse(JSON.stringify(DEFAULT_MACROS)) as MacroSettings,
    checkInDay: 1,
  };
}

export function modelFromState(state: AppState): SetupModel | null {
  const p = state.profile;
  if (!p) return null;
  return {
    profile: {
      sex: p.sex,
      age: p.age,
      heightCm: p.heightCm,
      startWeightKg: p.startWeightKg,
      goalWeightKg: p.goalWeightKg,
      bodyFatPct: p.bodyFatPct,
      activity: p.activity,
    },
    goal: state.goal,
    macros: state.macros,
    checkInDay: state.checkInDay,
  };
}

/** Tüm zorunlu alanlar dolu ve geçerli mi */
export function completeProfile(v: ProfileValues): Omit<Profile, 'startDate'> | null {
  const ok = (n: number | null, min: number, max: number) => n != null && n >= min && n <= max;
  if (!ok(v.age, 14, 100) || !ok(v.heightCm, 120, 230) || !ok(v.startWeightKg, 30, 350) || !ok(v.goalWeightKg, 30, 350)) return null;
  if (v.bodyFatPct != null && !ok(v.bodyFatPct, 3, 65)) return null;
  return {
    sex: v.sex,
    age: Math.round(v.age as number),
    heightCm: v.heightCm as number,
    startWeightKg: v.startWeightKg as number,
    goalWeightKg: v.goalWeightKg as number,
    bodyFatPct: v.bodyFatPct,
    activity: v.activity,
  };
}

/** Plan varken bir değişikliği durum işlemlerine çevirir */
export function applyChange(state: AppState, change: SetupChange, today: string): AppState {
  const profile = state.profile;
  if (!profile) return state;
  switch (change.kind) {
    case 'profile': {
      const { goalWeightKg, ...rest } = change.patch;
      let next = state;
      const cleaned = Object.fromEntries(Object.entries(rest).filter(([k, v]) => v !== null || k === 'bodyFatPct')) as Partial<Profile>;
      if (Object.keys(cleaned).length) next = updateProfile(next, { ...(next.profile as Profile), ...cleaned }, today);
      if (goalWeightKg != null) next = updateGoal(next, { goalWeightKg }, today);
      return next;
    }
    case 'goal':
      return updateGoal(state, { goal: change.patch }, today);
    case 'macros':
      return applyMacros(state, change.value, today);
    case 'checkInDay':
      return { ...state, checkInDay: change.value };
  }
}

export function applyToModel(model: SetupModel, change: SetupChange): SetupModel {
  switch (change.kind) {
    case 'profile':
      return { ...model, profile: { ...model.profile, ...change.patch } };
    case 'goal':
      return { ...model, goal: { ...model.goal, ...change.patch } };
    case 'macros':
      return { ...model, macros: change.value };
    case 'checkInDay':
      return { ...model, checkInDay: change.value };
  }
}
