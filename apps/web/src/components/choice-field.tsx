import type { LucideIcon } from 'lucide-react';

export interface Choice<Value extends string> {
  value: Value;
  label: string;
  hint?: string;
  icon: LucideIcon;
}

interface ChoiceFieldProps<Value extends string> {
  label: string;
  name: string;
  choices: Choice<Value>[];
  value: Value;
  onChange: (value: Value) => void;
}

/** Escolha única com todas as opções à vista, em vez de uma lista fechada. */
export function ChoiceField<Value extends string>({
  label,
  name,
  choices,
  value,
  onChange,
}: ChoiceFieldProps<Value>) {
  return (
    <fieldset className="flex min-w-0 flex-col">
      <legend className="mb-1 font-medium">{label}</legend>
      <div className="grid grid-cols-2 gap-2">
        {choices.map(({ value: option, label: text, hint, icon: Icon }) => (
          <label
            key={option}
            className="relative flex min-h-12 cursor-pointer items-start gap-2 rounded-xl border border-primaria/60 bg-white p-3 has-checked:border-acao has-checked:bg-acao-claro has-checked:ring-1 has-checked:ring-acao has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-acao"
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} />
            <span className="flex min-w-0 flex-col hyphens-auto wrap-anywhere">
              <span className="font-medium">{text}</span>
              {hint && <span className="text-sm">{hint}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
