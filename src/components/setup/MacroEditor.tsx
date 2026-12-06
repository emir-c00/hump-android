import type { ReactNode } from 'react';
import type { MacroSettings } from '../../types';
import { WEEK_ORDER, WEEKDAYS_SHORT } from '../../lib/date';
import { explainCycling, explainMacros } from '../../lib/explain';
import { fmtKcal, fmtPct } from '../../lib/format';
import { CarbFatSplit } from './CarbFatSplit';
import { computeMacros, cycleCalories } from '../../lib/targets';
import { LiveNumber } from '../ui/Field';
import { CalcList } from '../ui/Calc';
import { Chip, InfoNote, Segmented, SubHeading, Toggle } from '../ui/primitives';

export interface ProteinRefs {
  current: number;
  goal: number | null;
  lean: number | null;
}

/** Makro tercihi (protein, karb/yağ payı) ve yüksek kalorili günler; değerler kontrollü */
export function MacroEditor({
  value,
  onChange,
  calories,
  refs,
  floor,
  preview: previewNode,
}: {
  value: MacroSettings;
  onChange: (m: MacroSettings) => void;
  /** Ortalama günlük kalori hedefi */
  calories: number;
  refs: ProteinRefs;
  floor: number;
  /** Canlı haftalık program önizlemesi (Strateji grafiğinin küçük hali) */
  preview?: ReactNode;
}) {
  const m = value;
  const set = (patch: Partial<MacroSettings>) => onChange({ ...m, ...patch });
  const setCycling = (patch: Partial<MacroSettings['cycling']>) => onChange({ ...m, cycling: { ...m.cycling, ...patch } });
  const refKg = m.proteinRef === 'goal' ? (refs.goal ?? refs.current) : m.proteinRef === 'lean' ? (refs.lean ?? refs.current) : refs.current;
  const preview = computeMacros(calories, m, refKg);
  const livePreview = previewNode;
  const split = cycleCalories(calories, m.cycling, floor);
  const cyclingLines = explainCycling(calories, m.cycling, floor);
  const toggleDay = (day: number) => {
    const has = m.cycling.highDays.includes(day);
    setCycling({ highDays: has ? m.cycling.highDays.filter((x) => x !== day) : [...m.cycling.highDays, day].sort() });
  };

  return (
    <div className="space-y-4">
      <div>
        <SubHeading>Protein</SubHeading>
        <Segmented
          label="Protein hesabı"
          value={m.proteinMode}
          onChange={(proteinMode) => set({ proteinMode })}
          options={[
            { value: 'perKg', label: 'g / kg' },
            { value: 'fixed', label: 'Sabit gram' },
          ]}
        />
      </div>
      {m.proteinMode === 'perKg' ? (
        <div className="space-y-2.5">
          <LiveNumber label="Protein" unit="g/kg" value={m.proteinPerKg} min={0.6} max={3.5} digits={2} onCommit={(v) => v != null && set({ proteinPerKg: v })} />
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-ink-2">Hangi kilo?</p>
            <Segmented
              label="Protein için referans kilo"
              size="sm"
              value={m.proteinRef}
              onChange={(proteinRef) => set({ proteinRef })}
              options={[
                { value: 'current', label: 'Güncel' },
                { value: 'goal', label: 'Hedef' },
                { value: 'lean', label: refs.lean != null ? 'Yağsız kütle' : 'Yağsız (oran yok)' },
              ]}
            />
            {m.proteinRef === 'lean' && refs.lean == null && (
              <p className="mt-1.5 text-[12.5px] text-ink-3">Yağ oranı girilmediği için güncel kilo kullanılıyor.</p>
            )}
          </div>
          <p className="text-[12.5px] leading-snug text-ink-3">
            Öneri: kilo başına 1,6–2,2 g (Morton 2018) ya da diyette yağsız kütle başına 2,3–3,1 g (Helms 2014).
          </p>
        </div>
      ) : (
        <LiveNumber label="Protein" unit="g/gün" integer value={m.proteinFixedG} min={30} max={400} onCommit={(v) => v != null && set({ proteinFixedG: v })} />
      )}

      <div className="border-t border-line pt-4">
        <CarbFatSplit
          value={m.carbSharePct}
          onChange={(carbSharePct) => set({ carbSharePct })}
          proteinG={preview.protein}
          average={{ label: 'Ortalama gün', calories }}
          dayTypes={
            split.active
              ? [
                  { label: 'Normal gün', calories: split.low, count: 7 - m.cycling.highDays.length },
                  { label: 'Yüksek gün', calories: split.high, count: m.cycling.highDays.length },
                ]
              : []
          }
          bodyWeightKg={refs.current}
        />
      </div>
      {livePreview && (
        <div>
          <p className="mb-1 text-[13px] text-ink-2">Bu haftanın programı, canlı</p>
          {livePreview}
        </div>
      )}
      {preview.warnings.map((w) => (
        <InfoNote key={w}>{w}</InfoNote>
      ))}
      <CalcList lines={explainMacros(calories, m, refKg, m.proteinRef === 'lean' && refs.lean != null)} defaultOpen={false} sources={['morton', 'helms']} />

      <div className="space-y-3 border-t border-line pt-4">
        <Toggle
          checked={m.cycling.enabled}
          onChange={(enabled) => setCycling({ enabled })}
          label="Yüksek kalorili günler"
          description="Seçtiğin günler, aynı haftanın diğer günlerinden seçtiğin oran kadar fazla alır. Haftalık toplam değişmez."
        />
        {m.cycling.enabled && (
          <>
            <div className="flex flex-wrap gap-2">
              {WEEK_ORDER.map((day) => (
                <Chip key={day} active={m.cycling.highDays.includes(day)} onClick={() => toggleDay(day)}>
                  {WEEKDAYS_SHORT[day]}
                </Chip>
              ))}
            </div>
            <div>
              <p className="mb-1.5 text-[13px] font-medium text-ink-2">Yüksek günler normal günden</p>
              <Segmented
                label="Yüksek günlerin normal güne göre fazlası"
                size="sm"
                value={m.cycling.boostPct}
                onChange={(boostPct) => setCycling({ boostPct })}
                options={[5, 10, 15, 20, 25].map((v) => ({ value: v, label: `+${fmtPct(v, 0)}` }))}
              />
            </div>
            {split.active && cyclingLines ? (
              <CalcList lines={cyclingLines} title={`Normal gün ${fmtKcal(split.low)}, yüksek gün ${fmtKcal(split.high)} kcal`} defaultOpen={false} />
            ) : (
              <p className="text-[13px] text-ink-2">En az bir, en fazla altı gün seç.</p>
            )}
            <p className="text-[12.5px] text-ink-3">Tek seferlik yüksek günleri Strateji sekmesinde bir güne dokunarak seçebilirsin.</p>
          </>
        )}
      </div>
    </div>
  );
}
