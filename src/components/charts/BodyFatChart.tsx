import { useMemo } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { EngineDay } from '../../lib/engine';
import { formatShort, formatWithWeekday } from '../../lib/date';
import { fmtKg } from '../../lib/format';
import { C, ChartEmpty, TooltipBox, niceTicks, rowFromPayload, tickStyle } from './chartKit';

interface Row {
  date: string;
  bodyFat: number;
  waist: number | null;
}

function BfTooltip({ active, payload }: { active?: boolean; payload?: unknown }) {
  const row = active ? rowFromPayload<Row>(payload) : null;
  if (!row) return null;
  return (
    <TooltipBox
      title={formatWithWeekday(row.date)}
      rows={[{ kind: 'line', color: C.trend, label: 'Yağ oranı (US Navy)', value: `%${fmtKg(row.bodyFat)}` }]}
      footer={row.waist != null ? `Bel ${fmtKg(row.waist)} cm` : undefined}
    />
  );
}

export function BodyFatChart({ days, height = 200 }: { days: EngineDay[]; height?: number }) {
  const rows = useMemo<Row[]>(
    () => days.filter((d) => d.bodyFat != null).map((d) => ({ date: d.date, bodyFat: d.bodyFat as number, waist: d.waistCm })),
    [days],
  );
  if (rows.length < 2) return <ChartEmpty>Yağ oranı eğrisi için en az iki ölçüm (bel + boyun, kadınlarda kalça da) gerekiyor.</ChartEmpty>;
  const vals = rows.map((r) => r.bodyFat);
  const { domain, ticks } = niceTicks(Math.min(...vals) - 0.5, Math.max(...vals) + 0.5, 4);
  return (
    <div style={{ height }} role="img" aria-label="Tahmini yağ oranı grafiği">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={C.grid} />
          <XAxis dataKey="date" tickFormatter={formatShort} tick={tickStyle} tickLine={false} axisLine={{ stroke: C.axis }} minTickGap={24} />
          <YAxis domain={domain} ticks={ticks} width={40} tick={tickStyle} tickLine={false} axisLine={false} tickFormatter={(v: number) => `%${Math.round(v * 10) / 10}`.replace('.', ',')} />
          <Tooltip content={(p) => <BfTooltip active={p.active} payload={p.payload} />} cursor={{ stroke: C.tick, strokeWidth: 1 }} isAnimationActive={false} />
          <Line
            dataKey="bodyFat"
            type="monotone"
            stroke={C.trend}
            strokeWidth={2}
            dot={{ r: 4, fill: C.trend, stroke: C.surface, strokeWidth: 2 }}
            activeDot={{ r: 5, fill: C.trend, stroke: C.surface, strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
