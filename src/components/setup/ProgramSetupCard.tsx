import type { ReactNode } from 'react';
import { WEEK_ORDER, WEEKDAYS_LONG, WEEKDAYS_SHORT } from '../../lib/date';
import { Card, Chip, SubHeading } from '../ui/primitives';
import { MacroEditor, type ProteinRefs } from './MacroEditor';
import type { SetupChange, SetupModel } from './model';

/** Makro ayarları, yüksek kalorili günler ve check-in günü */
export function ProgramSetupCard({
  model,
  onChange,
  calories,
  refs,
  preview,
}: {
  model: SetupModel;
  onChange: (c: SetupChange) => void;
  calories: number;
  refs: ProteinRefs;
  preview?: ReactNode;
}) {
  return (
    <Card id="program" title="Makrolar ve haftalık program" subtitle="Protein önce ayrılır, kalan kalori karbonhidrat ve yağa bölünür">
      <MacroEditor
        value={model.macros}
        onChange={(value) => onChange({ kind: 'macros', value })}
        calories={calories}
        refs={refs}
        floor={model.goal.calorieFloor}
        preview={preview}
      />
      <div className="mt-4 border-t border-line pt-4">
        <SubHeading>Haftalık check-in günü</SubHeading>
        <div className="flex flex-wrap gap-2">
          {WEEK_ORDER.map((d) => (
            <Chip key={d} active={model.checkInDay === d} onClick={() => onChange({ kind: 'checkInDay', value: d })}>
              {WEEKDAYS_SHORT[d]}
            </Chip>
          ))}
        </div>
        <p className="mt-2 text-[13px] text-ink-2">
          Her {WEEKDAYS_LONG[model.checkInDay].toLocaleLowerCase('tr-TR')} adaptif TDEE’ye göre kalori ve makrolar güncellenir. İlk check-in en az 4 gün
          sonra yapılır. Haftalık plan her zaman Pazartesi–Pazar sayılır.
        </p>
      </div>
    </Card>
  );
}
