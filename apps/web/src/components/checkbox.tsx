import type { ReactNode } from 'react';

interface CheckboxProps {
  name?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}

export function Checkbox({ name, checked, onChange, children }: CheckboxProps) {
  return (
    <label className="flex min-h-11 items-center gap-3">
      <input
        type="checkbox"
        name={name}
        checked={checked}
        onChange={() => onChange(!checked)}
        className="size-5 accent-acao"
      />
      {children}
    </label>
  );
}
