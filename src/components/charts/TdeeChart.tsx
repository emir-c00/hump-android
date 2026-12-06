import { useMemo } from 'react';
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { EngineDay } from '../../lib/engine';
import { formatShort, formatWithWeekday } from '../../lib/date';
import { fmtKcal } from '../../lib/format';
import { activePlanEntry } from '../../lib/targets';
import type { PlanEntry } from '../../types';
import { Legend } from '../ui/primitives';
import { C, ChartEmpty, TooltipBox, niceTicks, rowFromPayload, tickStyle, type TooltipRow } from './chartKit';

interface Row {
  date: string;
  tdee: number;
  locked: number | null;
  formula: number;
  phase: EngineDay['phase'];
}

const PHASE_NOTE: Record<EngineDay['phase'], string> = {
  calibrating: 'Kalibrasyon: başlangıç formülü',
  adaptive: 'Verilerinle güncelleniyor',
  paused: 'Güncelleme duraklatıldı (veri yetersiz)',
};

function TdeeTooltip({ active, payload }: { active?: boolean; payload?: unknown }) {
  const row = active ? rowFromPayload<Row>(payload) : null;
  if (!row) return null;
  const rows: TooltipRow[] = [
    { kind: 'line', color: C.trend, label: 'Adaptif TDEE', value: `${fmtKcal(row.tdee)} kcal` },
  ];
  if (row.locked != null) rows.push({ kind: 'step', color: C.energy, label: 'Hedefte kullanılan', value: `${fmtKcal(row.locked)} kcal` });
  rows.push({ kind: 'dash', color: C.neutral, label: 'Formül', value: `${fmtKcal(row.formula)} kcal` });
  return <TooltipBox title={formatWithWeekday(row.date)} rows={rows} footer={PHASE_NOTE[row.phase]} />;
}

export function TdeeChart({ days, plan, height = 230 }: { days: EngineDay[]; plan: PlanEntry[]; height?: number }) {
  const rows = useMemo<Row[]>(
    () =>
      days.map((d) => ({
        date: d.date,
        tdee: Math.round(d.tdee),
        locked: activePlanEntry(plan, d.date)?.tdee ?? null,
        formula: Math.round(d.tdeeFormula),
        phase: d.phase,
      })),
    [days, plan],
  );
  if (rows.length < 2) return <ChartEmpty>TDEE grafiği birkaç günlük veriden sonra görünür.</ChartEmpty>;
  const values = rows.flatMap((r) => [r.tdee, r.formula, r.locked ?? r.tdee]);
  const { domain, ticks } = niceTicks(Math.min(...values) - 40, Math.max(...values) + 40, 4);

  return (
    <div>
      <div className="mb-3">
        <Legend
          items={[
            { label: 'Adaptif TDEE (günlük)', kind: 'line', color: C.trend },
            { label: 'Hedefte kullanılan (check-in)', kind: 'step', color: C.energy },
            { label: 'Başlangıç formülü', kind: 'dash', color: C.neutral },
          ]}
        />
      </div>
      <div style={{ height }} role="img" aria-label="Adaptif TDEE grafiği">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 10, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={C.grid} />
            <XAxis
              dataKey="date"
              tickFormatter={formatShort}
              tick={tickStyle}
              tickLine={false}
              axisLine={{ stroke: C.axis }}
              minTickGap={30}
              interval="preserveStartEnd"
            />
            <YAxis
              domain={domain}
              ticks={ticks}
              width={46}
              tick={tickStyle}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => fmtKcal(v)}
            />
            <Tooltip
              content={(p) => <TdeeTooltip active={p.active} payload={p.payload} />}
              cursor={{ stroke: C.tick, strokeWidth: 1 }}
              isAnimationActive={false}
            />
            <Line dataKey="formula" type="monotone" stroke={C.neutral} strokeWidth={1.5} strokeDasharray="4 4" dot={false} activeDot={false} isAnimationActive={false} />
            <Line dataKey="locked" type="stepAfter" stroke={C.energy} strokeWidth={2} dot={false} activeDot={false} isAnimationActive={false} connectNulls />
            <Line
              dataKey="tdee"
              type="monotone"
              stroke={C.trend}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, stroke: C.surface, strokeWidth: 2, fill: C.trend }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
