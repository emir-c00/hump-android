import { useMemo, useState } from 'react';
import { Check, Ruler } from 'lucide-react';
import type { AppState } from '../../types';
import { formatDayMonth } from '../../lib/date';
import { fmtKg } from '../../lib/format';
import { leanMass, navyBodyFat } from '../../lib/formulas';
import { LiveNumber } from '../ui/Field';
import { Button, Card, Segmented, StatBox, cx } from '../ui/primitives';
import type { SetupChange, SetupModel } from './model';

/** Son girilen mezura ölçüsü (kayıtlardan) */
function latestMeasurement(state: AppState) {
  const dates = Object.keys(state.logs).sort().reverse();
  for (const d of dates) {
    const m = state.logs[d].measurements;
    if (m && (m.waistCm != null || m.neckCm != null)) return { date: d, ...m };
  }
  return null;
}

/**
 * Mezura ile yağ oranı (US Navy yöntemi, Hodgdon ve Beckett 1984). Cinsiyet ve boy profille ortaktır;
 * sonuç tek dokunuşla profile uygulanır.
 */
export function BodyFatCard({
  state,
  model,
  onChange,
  weightKg,
}: {
  state: AppState;
  model: SetupModel;
  onChange: (c: SetupChange) => void;
  /** Yağsız kütle hesabında kullanılan kilo (plan varsa trend, yoksa başlangıç kilosu) */
  weightKg: number | null;
}) {
  const last = useMemo(() => latestMeasurement(state), [state]);
  const [neck, setNeck] = useState<number | null>(last?.neckCm ?? null);
  const [waist, setWaist] = useState<number | null>(last?.waistCm ?? null);
  const [hip, setHip] = useState<number | null>(last?.hipCm ?? null);
  const sex = model.profile.sex;
  const height = model.profile.heightCm;
  const bf = height ? navyBodyFat(sex, height, waist ?? undefined, neck ?? undefined, hip ?? undefined) : null;
  const bfRounded = bf != null ? Math.round(bf * 10) / 10 : null;
  const lbm = bf != null && weightKg ? leanMass(weightKg, bf) : null;
  const applied = bfRounded != null && model.profile.bodyFatPct === bfRounded;

  const missing =
    !height
      ? 'Boyunu gir.'
      : sex === 'female'
        ? 'Boyun, bel ve kalça ölçüsünü gir.'
        : 'Boyun ve bel ölçüsünü gir.';

  return (
    <Card
      id="yag-orani"
      title="Mezura ile yağ oranı"
      subtitle="US Navy yöntemi (Hodgdon ve Beckett 1984)"
      aside={<Ruler size={20} aria-hidden="true" className="text-ink-3" />}
    >
      <div className="space-y-3.5">
        <Segmented
          label="Cinsiyet"
          value={sex}
          onChange={(v) => onChange({ kind: 'profile', patch: { sex: v } })}
          options={[
            { value: 'male', label: 'Erkek' },
            { value: 'female', label: 'Kadın' },
          ]}
        />
        <div className={cx('grid gap-2.5', sex === 'female' ? 'grid-cols-2' : 'grid-cols-3')}>
          <LiveNumber label="Boy" unit="cm" value={height} min={120} max={230} compact onCommit={(v) => v != null && onChange({ kind: 'profile', patch: { heightCm: v } })} />
          <LiveNumber label="Boyun" unit="cm" value={neck} min={20} max={70} allowEmpty compact onCommit={setNeck} />
          <LiveNumber label="Bel" unit="cm" value={waist} min={40} max={200} allowEmpty compact onCommit={setWaist} />
          {sex === 'female' && <LiveNumber label="Kalça" unit="cm" value={hip} min={50} max={200} allowEmpty compact onCommit={setHip} />}
        </div>
        <ul className="space-y-1 text-[13px] leading-snug text-ink-2">
          <li>Boyun: gırtlağın hemen altından, mezura öne doğru hafif eğik.</li>
          <li>{sex === 'female' ? 'Bel: gövdenin en ince yerinden.' : 'Bel: göbek hizasından, karnını içeri çekmeden, normal nefes verişinde.'}</li>
          {sex === 'female' && <li>Kalça: kalçanın en geniş yerinden, mezura yere paralel.</li>}
        </ul>
        {last && (
          <p className="text-[12.5px] text-ink-3">Alanlar son ölçümünle ({formatDayMonth(last.date)}) dolduruldu.</p>
        )}

        <div className="grid grid-cols-3 gap-2" aria-live="polite">
          {[
            { label: 'Yağ oranı', value: bfRounded != null ? `%${fmtKg(bfRounded)}` : '--', unit: undefined },
            { label: 'Yağsız kütle', value: lbm != null ? fmtKg(lbm) : '--', unit: 'kg' },
            { label: 'Yağ kütlesi', value: lbm != null && weightKg ? fmtKg(weightKg - lbm) : '--', unit: 'kg' },
          ].map((s) => (
            <div key={s.label} className="flex flex-col items-center">
              <StatBox value={s.value} unit={s.unit} muted={s.value === '--'} className="w-full" />
              <span className="mt-1.5 text-[12.5px] text-ink-2">{s.label}</span>
            </div>
          ))}
        </div>
        {bf == null && <p className="text-[13px] text-ink-3">{missing}</p>}
        {bf != null && !weightKg && <p className="text-[13px] text-ink-3">Yağsız kütle için profile başlangıç kilonu gir.</p>}

        <Button
          variant={applied ? 'secondary' : 'primary'}
          className="w-full"
          disabled={bfRounded == null || applied}
          onClick={() => bfRounded != null && onChange({ kind: 'profile', patch: { bodyFatPct: bfRounded } })}
        >
          {applied ? (
            <>
              <Check size={18} aria-hidden="true" /> Profildeki yağ oranı bu
            </>
          ) : (
            'Bu yağ oranını profile uygula'
          )}
        </Button>
        <p className="num text-[12.5px] leading-snug text-ink-3">
          {sex === 'female'
            ? 'Yağ % = 495 ÷ (1,29579 − 0,35004 × log10(bel + kalça − boyun) + 0,22100 × log10(boy)) − 450'
            : 'Yağ % = 495 ÷ (1,0324 − 0,19077 × log10(bel − boyun) + 0,15456 × log10(boy)) − 450'}
        </p>
      </div>
    </Card>
  );
}
