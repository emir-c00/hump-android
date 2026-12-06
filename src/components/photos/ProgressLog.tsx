import { useMemo, useState } from 'react';
import { ArrowRight, TrendingDown, TrendingUp } from 'lucide-react';
import type { AppState } from '../../types';
import type { EngineResult } from '../../lib/engine';
import { openPhoto, openSheet } from '../../store/store';
import { progressLog, POSE_LABEL, type LogFilter, type ProgressEntry } from '../../lib/progressLog';
import { formatShort, formatWithWeekday } from '../../lib/date';
import { fmtKg, fmtSignedKg } from '../../lib/format';
import { TAG_LABEL } from '../../lib/labels';
import { Card, Segmented } from '../ui/primitives';
import { PhotoThumb } from './PhotoThumb';

function ChangeBadge({ change }: { change: number | null }) {
  if (change == null) return <span className="text-[13px] text-ink-3">ilk kayıt</span>;
  const r = Math.round(change * 10) / 10;
  if (r === 0)
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[14px] text-ink-2">
        <ArrowRight size={16} aria-hidden="true" className="text-lavender" /> Değişim yok
      </span>
    );
  const Icon = r < 0 ? TrendingDown : TrendingUp;
  return (
    <span className="num inline-flex items-center gap-1.5 whitespace-nowrap text-[15px] text-ink">
      <Icon size={17} aria-hidden="true" className="text-lavender" /> {fmtSignedKg(r)} kg
    </span>
  );
}

function Pill({ children }: { children: React.ReactNode }) {
  return <span className="num inline-flex h-6 items-center rounded-full bg-raised px-2 text-[12.5px] text-ink">{children}</span>;
}

function EntryRow({ e }: { e: ProgressEntry }) {
  const m = e.measurements;
  const matched = e.matched;
  const sub = [
    formatWithWeekday(e.date),
    e.scale != null ? `tartı ${fmtKg(e.scale)}` : 'tartı yok',
    ...e.tags.map((t) => TAG_LABEL[t]),
  ].join(', ');
  // Fotoğraflı ama ölçüsüz gün: en son ölçüyle eşle
  const showMatched = e.photos.length > 0 && !m && (matched.bodyFat || matched.waist);

  return (
    <li className="py-2.5">
      <button
        type="button"
        onClick={() => openSheet('entry', e.date)}
        className="flex w-full items-center justify-between gap-3 text-left"
        aria-label={`${formatWithWeekday(e.date)}: trend ${e.trend != null ? fmtKg(e.trend) : 'yok'} kg. Kaydı düzenle`}
      >
        <span className="min-w-0">
          <span className="num block text-[17px] font-semibold text-ink">{e.trend != null ? `${fmtKg(e.trend)} kg` : '–'}</span>
          <span className="block truncate text-[12.5px] text-ink-2">{sub}</span>
        </span>
        <ChangeBadge change={e.change} />
      </button>

      {(m || e.bodyFat) && (
        <div className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Ölçüler">
          {m?.waistCm != null && <Pill>Bel {fmtKg(m.waistCm)} cm</Pill>}
          {m?.neckCm != null && <Pill>Boyun {fmtKg(m.neckCm)} cm</Pill>}
          {m?.hipCm != null && <Pill>Kalça {fmtKg(m.hipCm)} cm</Pill>}
          {e.bodyFat && (
            <Pill>
              Yağ %{fmtKg(e.bodyFat.value)}
              <span className="ml-1 text-ink-3">{e.bodyFat.source === 'manual' ? 'elle' : 'mezura'}</span>
            </Pill>
          )}
        </div>
      )}
      {showMatched && (
        <p className="mt-1.5 text-[12.5px] text-ink-2">
          Eşlenen son ölçü:{' '}
          {[
            matched.bodyFat ? `yağ %${fmtKg(matched.bodyFat.value)} (${formatShort(matched.bodyFat.date)})` : null,
            matched.waist ? `bel ${fmtKg(matched.waist.value)} cm (${formatShort(matched.waist.date)})` : null,
          ]
            .filter(Boolean)
            .join(', ')}
        </p>
      )}
      {e.photos.length > 0 && (
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5" aria-label="Fotoğraflar">
          {e.photos.map((ph) => (
            <PhotoThumb
              key={ph.id}
              photo={ph}
              className="w-[64px] shrink-0"
              onOpen={() => openPhoto(ph.id)}
              label={`${formatWithWeekday(e.date)}, ${POSE_LABEL[ph.pose]} fotoğrafını aç`}
            />
          ))}
        </div>
      )}
    </li>
  );
}

/**
 * İlerleme günlüğü: her tartı, ölçü ve fotoğraf aynı gün satırında; satır o günün trend kilosuyla,
 * fotoğraf o güne kadarki en son ölçüyle eşlenir. Aylara göre gruplanmış, yeniden eskiye.
 */
export function ProgressLog({ state, result }: { state: AppState; result: EngineResult }) {
  const [filter, setFilter] = useState<LogFilter>('all');
  const [limit, setLimit] = useState(3);
  const months = useMemo(() => progressLog(state, result, filter), [state, result, filter]);
  const photoCount = useMemo(() => Object.values(state.logs).reduce((a, l) => a + (l.photos?.length ?? 0), 0), [state.logs]);

  return (
    <section aria-labelledby="log-title" className="space-y-3">
      <div>
        <h2 id="log-title" className="text-[21px] font-semibold text-ink">
          İlerleme günlüğü
        </h2>
        <p className="mt-0.5 text-[13.5px] text-ink-2">
          Her tartı, ölçü ve fotoğraf; o günün trend kilosuyla eşlenmiş.{photoCount ? ` ${photoCount} fotoğraf.` : ''}
        </p>
      </div>
      <Segmented
        label="Günlük filtresi"
        size="sm"
        value={filter}
        onChange={(f) => {
          setFilter(f);
          setLimit(3);
        }}
        options={[
          { value: 'all', label: 'Tümü' },
          { value: 'photos', label: 'Fotoğraflar' },
          { value: 'measurements', label: 'Ölçüler' },
        ]}
      />
      {months.length === 0 ? (
        <Card>
          <p className="text-[14px] text-ink-2">
            {filter === 'photos'
              ? 'Henüz fotoğraf yok. Veri kaynaklarındaki “İlerleme fotoğrafı ekle” ile ilk fotoğrafını ekle; bugünün kilosu ve ölçüleriyle eşlenir.'
              : filter === 'measurements'
                ? 'Henüz ölçü yok. Haftada bir bel ve boyun ölçüsü (ya da akıllı tartıdan yağ oranı) gir.'
                : 'Henüz kayıt yok.'}
          </p>
        </Card>
      ) : (
        months.slice(0, limit).map((m) => (
          <Card key={m.key} title={m.label} aside={`${m.entries.length} kayıt`}>
            <ul className="-my-1 divide-y divide-line">
              {m.entries.map((e) => (
                <EntryRow key={e.date} e={e} />
              ))}
            </ul>
          </Card>
        ))
      )}
      {months.length > limit && (
        <button type="button" className="w-full rounded-full bg-raised py-2.5 text-[14px] text-ink hover:bg-hover" onClick={() => setLimit((l) => l + 3)}>
          Daha eski ayları göster
        </button>
      )}
    </section>
  );
}
