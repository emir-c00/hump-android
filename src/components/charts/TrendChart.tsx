import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Granularity, TrendPoint } from '../../lib/trendView';
import { formatShort, formatWithWeekday } from '../../lib/date';
import { fmtKg } from '../../lib/format';
import { TAG_LABEL } from '../../lib/labels';
import { C, ChartEmpty, TooltipBox, niceTicks, rowFromPayload, tickStyle, type TooltipRow } from './chartKit';

function TrendTooltip({ active, payload, granularity }: { active?: boolean; payload?: unknown; granularity: Granularity }) {
  const row = active ? rowFromPayload<TrendPoint>(payload) : null;
  if (!row) return null;
  const weekly = granularity === 'weekly';
  const rows: TooltipRow[] = [];
  if (row.scale != null)
    rows.push({ kind: 'dot', color: C.scale, label: weekly ? `Tartı ort. (${row.weighIns})` : 'Tartı', value: `${fmtKg(row.scale)} kg` });
  if (row.trend != null) rows.push({ kind: 'line', color: C.trend, label: weekly ? 'Trend ort.' : 'Trend', value: `${fmtKg(row.trend)} kg` });
  if (row.implied != null) rows.push({ kind: 'dash', color: C.energy, label: 'Tahmini gerçek', value: `${fmtKg(row.implied)} kg` });
  return (
    <TooltipBox
      title={weekly ? `${formatShort(row.date)} – ${formatShort(row.end)}` : formatWithWeekday(row.date)}
      rows={rows}
      footer={
        row.tags.length ? (
          <span>
            <span className="text-ink-3">Etiket: </span>
            {row.tags.map((t) => TAG_LABEL[t]).join(', ')}
          </span>
        ) : row.scale == null ? (
          <span className="text-ink-3">Bu gün tartı yok</span>
        ) : undefined
      }
    />
  );
}

interface DotProps {
  cx?: number;
  cy?: number;
  index?: number;
  payload?: TrendPoint;
}

/**
 * Kilo trendi: tartı koyu mor yumuşak çizgi, trend açık mor çizgi + içi boş noktalar,
 * isteğe bağlı tahmini gerçek kilo (kehribar, kesikli). Etiketli tartı günleri küçük halkayla işaretlenir.
 */
export function TrendChart({
  points,
  granularity,
  showImplied,
  height = 260,
}: {
  points: TrendPoint[];
  granularity: Granularity;
  showImplied: boolean;
  height?: number;
}) {
  if (points.length < 2) return <ChartEmpty>Bu aralıkta grafik için en az iki gün veri gerekiyor.</ChartEmpty>;
  const values = points.flatMap((p) => [p.scale, p.trend, showImplied ? p.implied : null]).filter((v): v is number => v != null);
  const { domain, ticks, step } = niceTicks(Math.min(...values) - 0.2, Math.max(...values) + 0.2, 4);
  const dense = points.length > 45;
  const dotR = dense ? 2.25 : 3.25;

  const TaggedDot = (p: DotProps) => {
    const { cx, cy, payload, index } = p;
    if (cx == null || cy == null || !payload || payload.scale == null || !payload.tags.length) return <g key={`t${index}`} />;
    return <circle key={`t${index}`} cx={cx} cy={cy} r={4.5} fill={C.surface} stroke={C.scale} strokeWidth={2} />;
  };

  return (
    <div style={{ height }} role="img" aria-label="Kilo grafiği: tartı kilosu ve trend kilo">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={points} margin={{ top: 10, right: 6, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={C.grid} />
          <XAxis
            dataKey="date"
            tickFormatter={formatShort}
            tick={tickStyle}
            tickLine={false}
            axisLine={{ stroke: C.axis }}
            minTickGap={28}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={domain}
            ticks={ticks}
            width={40}
            tick={tickStyle}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => (step < 1 ? fmtKg(v) : String(Math.round(v)))}
          />
          <Tooltip
            content={(p) => <TrendTooltip active={p.active} payload={p.payload} granularity={granularity} />}
            cursor={{ stroke: C.tick, strokeWidth: 1 }}
            isAnimationActive={false}
          />
          <Line
            dataKey="scale"
            type="monotone"
            stroke={C.scale}
            strokeWidth={2}
            dot={(p: DotProps) => <TaggedDot key={`t${p.index}`} {...p} />}
            activeDot={{ r: 5, fill: C.scale, stroke: C.surface, strokeWidth: 2 }}
            connectNulls
            isAnimationActive={false}
          />
          {showImplied && (
            <Line
              dataKey="implied"
              type="monotone"
              stroke={C.energy}
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={false}
              activeDot={{ r: 4, fill: C.energy, stroke: C.surface, strokeWidth: 2 }}
              connectNulls
              isAnimationActive={false}
            />
          )}
          <Line
            dataKey="trend"
            type="monotone"
            stroke={C.trend}
            strokeWidth={2}
            dot={{ r: dotR, fill: C.surface, stroke: C.trend, strokeWidth: 1.75 }}
            activeDot={{ r: 5, fill: C.surface, stroke: C.trend, strokeWidth: 2.5 }}
            connectNulls
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
