'use client';

import { useId } from 'react';
import { Field, SelectField } from '../../../../../components/form';
import type { Measure } from '../../../../../lib/stock';

export interface Measured {
  quantity: string;
  /** Uma das medidas da unidade, como "g". */
  measure: string;
}

interface MeasureFieldProps {
  label: string;
  /** Em que dá para digitar. Com uma só, não pergunta. */
  measures: Measure[];
  hint?: string | undefined;
  value: Measured;
  onChange: (value: Measured) => void;
}

/** Quantidade na medida que a pessoa preferir: 250 g ou 0,25 kg. */
export function MeasureField({ label, measures, hint, value, onChange }: MeasureFieldProps) {
  const hintId = useId();
  const single = measures.length === 1;
  const long = measures.some((measure) => measure.label.length > 3);
  return (
    <div
      className={
        single ? '' : `grid gap-3 ${long ? 'sm:grid-cols-[8rem_1fr]' : 'grid-cols-[1fr_6rem]'}`
      }
    >
      <Field
        label={single ? `${label} (${measures[0]?.label})` : label}
        name="quantity"
        inputMode="decimal"
        autoComplete="off"
        maxLength={10}
        aria-describedby={hint ? hintId : undefined}
        value={value.quantity}
        onChange={(event) => onChange({ ...value, quantity: event.target.value })}
      />
      {!single && (
        <SelectField
          label="Medida"
          name="measure"
          options={Object.fromEntries(measures.map((item) => [item.label, item.label]))}
          value={value.measure}
          onChange={(event) => onChange({ ...value, measure: event.target.value })}
        />
      )}
      {hint && (
        <p id={hintId} className={`text-sm ${single ? 'mt-1' : 'col-span-full -mt-2'}`}>
          {hint}
        </p>
      )}
    </div>
  );
}
