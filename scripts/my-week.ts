import { writeFileSync } from 'node:fs';
import type { MacroSettings } from '../src/types';
import { addDays, weekday } from '../src/lib/date';
import { completeOnboarding, createInitialState, runMaintenance, saveDay } from '../src/lib/state';
import { deriveView } from '../src/lib/derive';
import { stateToJSON } from '../src/lib/io';

const start = '2026-11-25';
const today = '2026-12-02';
const macros: MacroSettings = {
  proteinMode: 'fixed',
  proteinPerKg: 1.7,
  proteinRef: 'current',
  proteinFixedG: 192,
  carbSharePct: 46,
  cycling: { enabled: true, highDays: [3, 6], boostPct: 10 },
};
let s = completeOnboarding(
  createInitialState(),
  {
    profile: { sex: 'male', age: 30, heightCm: 192, startWeightKg: 113.3, goalWeightKg: 95, bodyFatPct: 31, activity: 'moderate' },
    goal: { goalType: 'cut', ratePct: 1.15, calorieFloor: 1500 },
    macros,
    checkInDay: 1,
  },
  start,
);
// MacroFactor programı: Çar + Cmt yüksek gün
const HIGH = { calories: 1851, protein: 192, fat: 64, carbs: 124 };
const NORMAL = { calories: 1686, protein: 192, fat: 54, carbs: 105 };
for (let d = 0; d < 7; d++) {
  const date = addDays(start, d);
  s = runMaintenance(s, date);
  if (d === 0) s = saveDay(s, date, { weightKg: 113.3, tags: [] });
  const n = [3, 6].includes(weekday(date)) ? HIGH : NORMAL;
  s = saveDay(s, date, { nutrition: { status: 'logged', ...n } });
}
s = runMaintenance(s, today);
s = { ...s, checkIns: s.checkIns.map((c) => ({ ...c, acknowledged: true })) };
writeFileSync(process.argv[2], stateToJSON(s));
const v = deriveView(s, today)!;
console.log('tdee', v.plan?.tdee, 'avg', v.plan?.calories, 'week', v.week?.days.map((d) => `${d.date}:${d.calories}/${d.protein}P/${d.fat}Y/${d.carbs}K`).join(' '));
console.log('logs', Object.keys(s.logs).length, 'checkins', s.checkIns.map((c) => c.date));
