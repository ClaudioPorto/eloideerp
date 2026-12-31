import { Check, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { linkClass, secondaryButtonClass } from '../../../components/ui';

/** Uma linha do formulário, com o nome do item no alto. */
export function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-xl border border-areia p-4">
      <legend className="px-1 font-medium">{title}</legend>
      {children}
    </fieldset>
  );
}

export function AddRowButton({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`${secondaryButtonClass} self-start`}>
      <Plus aria-hidden="true" className="size-5" />
      {children}
    </button>
  );
}

interface DoneListProps {
  items: { id: string; name: string; detail?: string }[];
  /** Só enquanto nada foi salvo. Depois, cada item muda na tela dele. */
  onRemove?: ((id: string) => void) | undefined;
}

/** O que esta etapa já tem. */
export function DoneList({ items, onRemove }: DoneListProps) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="ja-cadastrado" className="rounded-xl bg-sucesso-claro p-4">
      <h2 id="ja-cadastrado" className="font-semibold text-sucesso">
        {onRemove ? 'Já incluído' : 'Já cadastrado'}
      </h2>
      <ul className="mt-1 flex flex-col gap-1">
        {items.map(({ id, name, detail }) => (
          <li key={id} className="flex items-start gap-2 wrap-anywhere">
            <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-sucesso" />
            <span className="min-w-0 flex-1">
              <strong className="font-semibold">{name}</strong>
              {detail && `, ${detail}`}
            </span>
            {onRemove && (
              <button
                type="button"
                onClick={() => onRemove(id)}
                aria-label={`Tirar ${name}`}
                className={`${linkClass} -my-2 min-h-11 px-2`}
              >
                Tirar
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
