'use client';

import { type InputHTMLAttributes, type ReactNode, type SubmitEvent, useId, useState } from 'react';
import type { ActionResult } from '../lib/api-client';
import { primaryButtonClass } from './ui';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  name: string;
  label: string;
  hint?: string;
}

export function Field({ label, hint, ...input }: FieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <input
        id={id}
        required
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="min-h-11 rounded-lg border border-primaria bg-white px-3 py-2 text-base"
        {...input}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-sm">
          {hint}
        </p>
      )}
    </div>
  );
}

interface FormProps {
  children: ReactNode;
  submitLabel: string;
  submit: (data: FormData) => Promise<ActionResult>;
  onSuccess: () => void;
}

export function Form({ children, submitLabel, submit, onSuccess }: FormProps) {
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    const result = await submit(new FormData(event.currentTarget));
    setPending(false);
    if (result.ok) onSuccess();
    else setError(result.message);
  }

  return (
    // `method="post"`: se o envio ocorrer antes do JavaScript, a senha não vai para a URL.
    <form method="post" onSubmit={handleSubmit} className="flex flex-col gap-5">
      {children}
      <p role="alert" className="font-medium text-acao empty:hidden">
        {error}
      </p>
      <button type="submit" disabled={pending} className={primaryButtonClass}>
        {pending ? 'Aguarde…' : submitLabel}
      </button>
    </form>
  );
}

/** Lê um campo de texto do formulário. */
export function text(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
}
