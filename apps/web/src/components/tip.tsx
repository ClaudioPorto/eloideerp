import { Lightbulb } from 'lucide-react';

/** Uma dica curta sobre a tela. Só fala do que o sistema já faz. */
export const Tip = ({ children }: { children: string }) => (
  <section aria-label="Dica da Eloide" className="flex gap-3 rounded-2xl bg-acao-claro p-5">
    <Lightbulb aria-hidden="true" className="size-6 shrink-0 text-acao" strokeWidth={1.75} />
    <div className="flex flex-col gap-1">
      <p className="text-lg font-semibold text-acao">Dica da Eloide</p>
      <p className="text-sm">{children}</p>
    </div>
  </section>
);
