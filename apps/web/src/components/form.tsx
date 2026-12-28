'use client';

import {
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type SubmitEvent,
  type TextareaHTMLAttributes,
  useId,
  useState,
} from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { ActionResult } from '../lib/api-client';
import { cardClass, primaryButtonClass, secondaryButtonClass } from './ui';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  name: string;
  label: string;
  hint?: string;
}

const controlClass =
  'min-h-12 w-full rounded-xl border border-primaria/60 bg-white px-4 py-2 text-base';

export function Field({ label, hint, type, ...input }: FieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const isPassword = type === 'password';
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : type}
          required
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={`${controlClass} ${isPassword ? 'pr-12' : ''}`}
          {...input}
        />
        {isPassword && (
          <button
            type="button"
            aria-pressed={visible}
            aria-label="Mostrar o que foi digitado"
            onClick={() => setVisible(!visible)}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-xl text-primaria"
          >
            {visible ? (
              <EyeOff aria-hidden="true" className="size-5" />
            ) : (
              <Eye aria-hidden="true" className="size-5" />
            )}
          </button>
        )}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-sm">
          {hint}
        </p>
      )}
    </div>
  );
}

interface TextAreaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  name: string;
  label: string;
  hint?: string;
}

export function TextAreaField({ label, hint, ...textarea }: TextAreaFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <textarea
        id={id}
        required
        rows={4}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={controlClass}
        {...textarea}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-sm">
          {hint}
        </p>
      )}
    </div>
  );
}

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  name: string;
  label: string;
  /** Valor enviado e texto exibido de cada opção. */
  options?: Record<string, string>;
  /** Opções separadas em grupos, pelo título de cada um. */
  groups?: Record<string, Record<string, string>>;
  hint?: string;
}

export function SelectField({
  label,
  options = {},
  groups = {},
  hint,
  ...select
}: SelectFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <select
        id={id}
        required
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={controlClass}
        {...select}
      >
        <Options options={options} />
        {Object.entries(groups).map(([title, items]) => (
          <optgroup key={title} label={title}>
            <Options options={items} />
          </optgroup>
        ))}
      </select>
      {hint && (
        <p id={`${id}-hint`} className="text-sm">
          {hint}
        </p>
      )}
    </div>
  );
}

function Options({ options }: { options: Record<string, string> }) {
  return Object.entries(options).map(([value, text]) => (
    <option key={value} value={value}>
      {text}
    </option>
  ));
}

/** Segundo botão do formulário: grava do mesmo jeito e segue para outro lugar. */
export interface SaveAndContinue {
  label: string;
  hint: string;
  onSuccess: () => void;
}

interface FormProps {
  children: ReactNode;
  submitLabel: string;
  submit: (data: FormData) => Promise<ActionResult>;
  onSuccess: () => void;
  andContinue?: SaveAndContinue;
  /** Resumo em um cartão com o botão. Em telas largas, fica à direita do formulário. */
  summary?: ReactNode;
}

export function Form({
  children,
  submitLabel,
  submit,
  onSuccess,
  andContinue,
  summary,
}: FormProps) {
  const hintId = useId();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    // Um formulário aberto sobre outro não envia o de baixo.
    event.stopPropagation();
    const continues = event.nativeEvent.submitter?.hasAttribute('data-continue');
    setPending(true);
    setError(undefined);
    const result = await submit(new FormData(event.currentTarget));
    setPending(false);
    if (!result.ok) setError(result.message);
    else if (continues) andContinue?.onSuccess();
    else onSuccess();
  }

  const end = (
    <>
      <p role="alert" className="font-medium text-acao empty:hidden">
        {error}
      </p>
      <button type="submit" disabled={pending} className={primaryButtonClass}>
        {pending ? 'Aguarde…' : submitLabel}
      </button>
      {andContinue && (
        <div className="flex flex-col gap-1">
          <button
            type="submit"
            data-continue
            disabled={pending}
            aria-describedby={hintId}
            className={secondaryButtonClass}
          >
            {andContinue.label}
          </button>
          <p id={hintId} className="text-sm">
            {andContinue.hint}
          </p>
        </div>
      )}
    </>
  );
  return (
    // `method="post"`: se o envio ocorrer antes do JavaScript, a senha não vai para a URL.
    <form
      method="post"
      onSubmit={handleSubmit}
      className={
        summary
          ? 'grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]'
          : 'flex flex-col gap-5'
      }
    >
      {summary ? (
        <>
          <div className="flex min-w-0 flex-col gap-6">{children}</div>
          <div className={`${cardClass} flex min-w-0 flex-col gap-4 xl:sticky xl:top-6`}>
            {summary}
            {end}
          </div>
        </>
      ) : (
        <>
          {children}
          {end}
        </>
      )}
    </form>
  );
}

/** Lê um campo de texto do formulário. */
export function text(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
}
