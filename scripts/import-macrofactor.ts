/**
 * MacroFactor günlük özetini (tarih, tartı, kalori, makrolar) Denge JSON yedeğine çevirir.
 * Kullanım: npx tsx scripts/import-macrofactor.ts <gunluk.json> <cikti.json> <bugun YYYY-MM-DD>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { MacroSettings } from '../src/types';
import { completeOnboarding, createInitialState, runMaintenance, saveDay } from '../src/lib/state';
import { addDays } from '../src/lib/date';
import { deriveView } from '../src/lib/derive';
import { stateToJSON } from '../src/lib/io';

interface Row {
  date: string;
  weightKg: number | null;
  calories: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
}

const [, , input, output, today] = process.argv;
const rows = (JSON.parse(readFileSync(input, 'utf8')) as Row[]).sort((a, b) => (a.date < b.date ? -1 : 1));
const first = rows[0].date;
const firstWeight = rows.find((r) => r.weightKg != null)?.weightKg ?? 113.3;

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
    profile: { sex: 'male', age: 30, heightCm: 192, startWeightKg: firstWeight, goalWeightKg: 95, bodyFatPct: 31, activity: 'moderate' },
    goal: { goalType: 'cut', ratePct: 1.15, calorieFloor: 1500 },
    macros,
    checkInDay: 1,
  },
  first,
);
// Kurulum, başlangıç kilosunu ilk güne tartı olarak yazar; MacroFactor'da o gün tartı yoksa kaldır
if (rows[0].weightKg == null) s = saveDay(s, first, { weightKg: null });
const byDate = new Map(rows.map((r) => [r.date, r]));
for (let d = first; d <= today; d = addDays(d, 1)) {
  s = runMaintenance(s, d);
  const r = byDate.get(d);
  if (!r) continue;
  if (r.weightKg != null) s = saveDay(s, d, { weightKg: r.weightKg, tags: [] });
  if (r.calories != null) {
    s = saveDay(s, d, {
      nutrition: {
        status: 'logged',
        calories: Math.round(r.calories),
        protein: r.protein ?? undefined,
        carbs: r.carbs ?? undefined,
        fat: r.fat ?? undefined,
      },
    });
  }
}
s = runMaintenance(s, today);
s = { ...s, checkIns: s.checkIns.map((c) => ({ ...c, acknowledged: true })) };
writeFileSync(output, stateToJSON(s));

const v = deriveView(s, today)!;
const days = Object.values(s.logs).sort((a, b) => (a.date < b.date ? -1 : 1));
console.log('kayit', days.map((l) => `${l.date} ${l.weightKg ?? '-'}kg ${l.nutrition?.calories ?? '-'}kcal ${l.nutrition?.protein ?? ''}/${l.nutrition?.fat ?? ''}/${l.nutrition?.carbs ?? ''}`).join(' | '));
console.log('trend', v.result.today.trend?.toFixed(2), 'tdee', Math.round(v.result.today.tdee), 'plan', v.plan?.calories, 'faz', v.result.today.phase);
console.log('hafta', v.week?.days.map((d) => `${d.date.slice(5)}:${d.calories}`).join(' '));
console.log('checkins', s.checkIns.map((c) => c.date), 'sonraki', v.nextCheckIn);
