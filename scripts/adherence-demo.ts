import { average } from '../src/lib/__tests__/adherenceSim';
for (const m of ['adherent', 'underTruthful', 'underLogsTarget'] as const) {
  const r = average(m);
  console.log(m, 'ilk hedef', Math.round(r.firstPlan), 'son hedef', Math.round(r.lastPlan), 'TDEE hatası', Math.round(r.tdeeError), 'kilo', r.weight.toFixed(2));
}
