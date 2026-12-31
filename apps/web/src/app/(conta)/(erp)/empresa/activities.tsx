'use client';

import { Search, Star, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Field, text } from '../../../../components/form';
import { Chip } from '../../../../components/icon-tile';
import { linkClass, secondaryButtonClass } from '../../../../components/ui';
import type { ActionResult } from '../../../../lib/api-client';
import { changeActivities, findActivities, lookUpActivities } from '../../../../lib/company-client';
import { formatCnae } from '../../../../lib/features';
import type { Activity } from '../../../../lib/session';

interface ActivitiesProps {
  /** Sem ela, a empresa ainda não existe: não há o que buscar pelo CNPJ. */
  companyId?: string;
  /** Para quem guarda as mudanças em outro lugar. Sem ele, cada uma é salva na hora. */
  onChange?: (activities: Activity[]) => void;
  /** A principal em primeiro. */
  activities: Activity[];
  canChange: boolean;
}

/** O que a empresa faz. Muda o menu e as perguntas do cadastro. */
export function Activities({ companyId, activities, canChange, onChange }: ActivitiesProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Activity[]>();

  async function run(action: () => Promise<ActionResult>, done: string) {
    setPending(true);
    setMessage(undefined);
    const result = await action();
    setPending(false);
    setMessage(result.ok ? { ok: true, text: done } : { ok: false, text: result.message });
    if (result.ok && companyId) router.refresh();
    return result.ok;
  }

  const codes = activities.map(({ code }) => code);
  const save = (next: string[], done: string) =>
    run(async () => {
      if (companyId) return changeActivities(companyId, next);
      const known = [...activities, ...(found ?? [])];
      onChange?.(next.map((code) => known.find((activity) => activity.code === code)!));
      return { ok: true };
    }, done);

  async function search(data: FormData) {
    const wanted = text(data, 'activity').trim();
    if (wanted.length < 2) {
      setMessage({ ok: false, text: 'Digite pelo menos duas letras.' });
      return;
    }
    setPending(true);
    setMessage(undefined);
    const result = await findActivities(wanted, setFound);
    setPending(false);
    setQuery(wanted);
    if (!result.ok) setMessage({ ok: false, text: result.message });
  }

  async function add(code: string) {
    if (await save([...codes, code], 'Atividade incluída.')) setFound(undefined);
  }

  const options = found?.filter(({ code }) => !codes.includes(code));
  return (
    <div className="flex flex-col gap-5">
      {activities.length > 0 ? (
        <ul className="flex flex-col divide-y divide-areia">
          {activities.map(({ code, name }, index) => (
            <li key={code} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
              <div className="min-w-0 flex-1 basis-60 wrap-anywhere">
                <p className="font-semibold">{name}</p>
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  CNAE {formatCnae(code)}
                  {index === 0 && <Chip tone="success">Principal</Chip>}
                </p>
              </div>
              {canChange && (
                <div className="flex gap-2">
                  {index > 0 && (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        save(
                          [code, ...codes.filter((item) => item !== code)],
                          'Atividade principal trocada.',
                        )
                      }
                      aria-label={`Tornar principal ${name}`}
                      title="Tornar principal"
                      className={iconClass}
                    >
                      <Star aria-hidden="true" className="size-[1.125rem]" />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      save(
                        codes.filter((item) => item !== code),
                        'Atividade retirada.',
                      )
                    }
                    aria-label={`Retirar ${name}`}
                    title="Retirar"
                    className={iconClass}
                  >
                    <Trash2 aria-hidden="true" className="size-[1.125rem]" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>
          {companyId
            ? 'Nenhuma atividade informada. Por isso, o menu mostra o sistema inteiro.'
            : 'Nenhuma atividade ainda. Procure a sua aqui embaixo.'}
        </p>
      )}
      {canChange && (
        <>
          {companyId && (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(() => lookUpActivities(companyId), 'Atividades atualizadas pelo CNPJ.')
              }
              className={`${secondaryButtonClass} self-start`}
            >
              Buscar pelo CNPJ
            </button>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void search(new FormData(event.currentTarget));
            }}
            className="flex max-w-xl flex-col gap-3 sm:flex-row sm:items-start"
          >
            <div className="flex-1">
              <Field
                label="Incluir uma atividade"
                name="activity"
                autoComplete="off"
                maxLength={100}
                hint="Por exemplo: motorista de aplicativo, salão de beleza, padaria ou o código CNAE."
              />
            </div>
            <button
              type="submit"
              disabled={pending}
              className={`${secondaryButtonClass} sm:mt-7 sm:min-h-12`}
            >
              <Search aria-hidden="true" className="size-5" />
              Procurar
            </button>
          </form>
          {options && (
            <div role="group" aria-label="Atividades encontradas">
              {options.length > 0 ? (
                <ul className="flex flex-col divide-y divide-areia">
                  {options.map(({ code, name }) => (
                    <li key={code}>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => add(code)}
                        className={`${linkClass} min-h-11 py-2 text-left`}
                      >
                        {name} ({formatCnae(code)})
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Nada para incluir com “{query}”. Tente outra palavra.</p>
              )}
            </div>
          )}
          <p
            role={message?.ok === false ? 'alert' : 'status'}
            className={`font-medium empty:hidden ${message?.ok ? '' : 'text-acao'}`}
          >
            {message?.text}
          </p>
        </>
      )}
    </div>
  );
}

const iconClass =
  'flex size-11 shrink-0 items-center justify-center rounded-xl bg-primaria-claro text-primaria transition-colors enabled:hover:bg-primaria enabled:hover:text-white disabled:opacity-60';
