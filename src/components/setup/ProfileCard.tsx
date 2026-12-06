import type { ActivityLevel } from '../../types';
import { ACTIVITY_LEVELS, ACTIVITY_ORDER, energyBreakdown, hasBodyFat } from '../../lib/formulas';
import { explainEnergy } from '../../lib/explain';
import { fmtKcal } from '../../lib/format';
import { LiveNumber } from '../ui/Field';
import { CalcList } from '../ui/Calc';
import { Card, InfoNote, cx } from '../ui/primitives';
import type { SetupChange, SetupModel } from './model';

function ActivityPicker({ value, onChange }: { value: ActivityLevel; onChange: (v: ActivityLevel) => void }) {
  return (
    <div role="radiogroup" aria-label="Aktivite ve egzersiz miktarı" className="space-y-1.5">
      {ACTIVITY_ORDER.map((k) => {
        const a = ACTIVITY_LEVELS[k];
        const active = value === k;
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(k)}
            className={cx(
              'flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-colors',
              active ? 'border-lavender/70 bg-lavender-soft' : 'border-transparent bg-raised hover:border-line-strong',
            )}
          >
            <span className="min-w-0">
              <span className="block text-[15px] font-medium text-ink">{a.label}</span>
              <span className="block text-[13px] text-ink-2">{a.description}</span>
            </span>
            <span className={cx('num shrink-0 text-[16px] font-semibold', active ? 'text-ink' : 'text-ink-3')}>
              ×{String(a.factor).replace('.', ',')}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Profil, aktivite ve canlı başlangıç BMR/TDEE (adım adım hesap dökümüyle) */
export function ProfileCard({
  model,
  onChange,
  showRequired,
  adaptiveTdee,
}: {
  model: SetupModel;
  onChange: (c: SetupChange) => void;
  showRequired: boolean;
  /** Plan varsa hedeflerde kullanılan güncel (adaptif) TDEE */
  adaptiveTdee: number | null;
}) {
  const p = model.profile;
  const set = (patch: Partial<SetupModel['profile']>) => onChange({ kind: 'profile', patch });
  const ready = p.age != null && p.heightCm != null && p.startWeightKg != null;
  const breakdown = ready
    ? energyBreakdown({ sex: p.sex, age: p.age as number, heightCm: p.heightCm as number, bodyFatPct: p.bodyFatPct, activity: p.activity }, p.startWeightKg as number)
    : null;
  const explained = breakdown ? explainEnergy(breakdown, { sex: p.sex, age: p.age as number, heightCm: p.heightCm as number, bodyFatPct: p.bodyFatPct }) : null;

  return (
    <Card id="profil" title="Profil ve başlangıç TDEE" subtitle="Yağ oranı girildiyse Katch-McArdle, girilmediyse Mifflin-St Jeor">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5">
          <LiveNumber label="Yaş" integer value={p.age} min={14} max={100} showRequired={showRequired} onCommit={(v) => v != null && set({ age: v })} />
          <LiveNumber label="Boy" unit="cm" value={p.heightCm} min={120} max={230} showRequired={showRequired} onCommit={(v) => v != null && set({ heightCm: v })} />
          <LiveNumber label="Başlangıç kilosu" unit="kg" value={p.startWeightKg} min={30} max={350} digits={2} showRequired={showRequired} onCommit={(v) => v != null && set({ startWeightKg: v })} />
          <LiveNumber label="Hedef kilo" unit="kg" value={p.goalWeightKg} min={30} max={350} showRequired={showRequired} onCommit={(v) => v != null && set({ goalWeightKg: v })} />
          <div className="col-span-2">
            <LiveNumber
              label="Yağ oranı (isteğe bağlı)"
              unit="%"
              value={p.bodyFatPct}
              min={3}
              max={65}
              allowEmpty
              onCommit={(v) => set({ bodyFatPct: v })}
              hint={hasBodyFat(p) ? 'Katch-McArdle kullanılıyor. Mezura ile hesaplayıp uygulayabilir ya da elle girebilirsin.' : 'Boş bırakırsan Mifflin-St Jeor kullanılır (yaş ve cinsiyete dayanır).'}
            />
          </div>
        </div>

        <div>
          <p className="mb-2 text-[13px] font-medium text-ink-2">Aktivite ve egzersiz miktarı</p>
          <ActivityPicker value={p.activity} onChange={(activity) => set({ activity })} />
        </div>

        {breakdown && explained ? (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-raised p-3.5">
                <p className="text-[13px] text-ink-2">Başlangıç BMR</p>
                <p className="num mt-0.5 text-[28px] font-semibold leading-none text-ink">
                  {fmtKcal(breakdown.bmr)} <span className="text-[14px] font-medium text-ink-2">kcal</span>
                </p>
                <p className="mt-1 text-[12.5px] text-ink-3">{breakdown.method === 'katch' ? 'Katch-McArdle' : 'Mifflin-St Jeor'}</p>
              </div>
              <div className="rounded-2xl bg-raised p-3.5">
                <p className="text-[13px] text-ink-2">Başlangıç TDEE</p>
                <p className="num mt-0.5 text-[28px] font-semibold leading-none text-ink">
                  {fmtKcal(breakdown.tdee)} <span className="text-[14px] font-medium text-ink-2">kcal</span>
                </p>
                <p className="mt-1 text-[12.5px] text-ink-3">BMR × {String(breakdown.factor).replace('.', ',')}</p>
              </div>
            </div>
            <CalcList
              lines={explained.comparison ? [...explained.lines, explained.comparison] : explained.lines}
              sources={breakdown.method === 'katch' ? ['katch', 'activity', 'mifflin'] : ['mifflin', 'activity']}
            />
            <InfoNote>
              Formül tahminleri bir kişide yaklaşık ±%10 sapabilir. Bu yüzden ilk 14 gün bu değer kullanılır; sonra tartı ve kalori kayıtlarından
              gerçek harcaman (adaptif TDEE) hesaplanır.
              {adaptiveTdee != null && (
                <>
                  {' '}
                  Şu an hedeflerde kullanılan: <span className="num font-semibold text-ink">{fmtKcal(adaptiveTdee)} kcal</span>.
                </>
              )}
            </InfoNote>
          </>
        ) : (
          <InfoNote>Yaş, boy ve başlangıç kilosunu girince BMR ve TDEE burada adım adım hesaplanır.</InfoNote>
        )}
      </div>
    </Card>
  );
}
