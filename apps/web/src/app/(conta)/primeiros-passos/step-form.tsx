'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useRef, useState } from 'react';
import { Form } from '../../../components/form';
import { secondaryButtonClass } from '../../../components/ui';
import type { ActionResult } from '../../../lib/api-client';
import { useSetupStore } from './setup-store';

/** O que toda etapa recebe. */
export interface StepProps {
  /** Endereço da próxima etapa. */
  next: string;
}

interface StepFormProps {
  next: string;
  /** Texto do atalho para seguir sem salvar nada. Sem ele, a etapa é obrigatória. */
  skip?: string | undefined;
  submit: (data: FormData) => Promise<ActionResult>;
  children: ReactNode;
}

/** Guarda o que foi preenchido e vai para a próxima etapa. */
export function StepForm({ next, skip, submit, children }: StepFormProps) {
  const router = useRouter();
  const { refresh, submitLabel } = useSetupStore();
  return (
    <div className="flex flex-col gap-3">
      <Form
        submitLabel={submitLabel}
        submit={submit}
        onSuccess={() => {
          router.push(next);
          // Quem voltar uma etapa precisa ver o que acabou de salvar.
          refresh();
        }}
      >
        {children}
      </Form>
      {skip && (
        <Link href={next} className={secondaryButtonClass}>
          {skip}
        </Link>
      )}
    </div>
  );
}

export const problem = (message: string): ActionResult => ({ ok: false, message });

/** Uma linha preenchida, pronta para enviar. */
export interface FilledRow {
  key: string;
  /** Como a pessoa a reconhece, se der erro. */
  name: string;
  send: (id: string) => Promise<ActionResult>;
}

/**
 * Salva várias linhas, uma de cada vez, e para no primeiro erro. As que já foram salvas saem do
 * formulário: tentar de novo não duplica nem perde o que a pessoa corrigir nas outras.
 */
export function useRows() {
  const { refresh } = useSetupStore();
  const ids = useRef(new Map<string, string>());
  const [saved, setSaved] = useState<string[]>([]);

  async function saveRows(rows: FilledRow[]): Promise<ActionResult> {
    const done: string[] = [];
    let result: ActionResult = { ok: true };
    for (const { key, name, send } of rows) {
      const id = ids.current.get(key) ?? crypto.randomUUID();
      ids.current.set(key, id);
      result = await send(id);
      if (!result.ok) {
        const before = done.length > 0 ? ' O que vem antes já foi salvo.' : '';
        result = problem(`${name}: ${result.message}${before}`);
        break;
      }
      done.push(key);
    }
    if (!result.ok && done.length > 0) {
      setSaved([...saved, ...done]);
      refresh();
    }
    return result;
  }
  return { saved, saveRows };
}

/** Linhas a mais, que a pessoa inclui uma a uma. */
export function useExtraRows(prefix: string, initial = 0) {
  const [count, setCount] = useState(initial);
  return {
    keys: Array.from({ length: count }, (_, index) => `${prefix}-${index}`),
    addRow: () => setCount(count + 1),
  };
}
