import type { Metadata } from 'next';
import Link from 'next/link';
import { secondaryButtonClass } from '../../../../components/ui';
import { requireWorkspace } from '../../../../lib/workspace';

export const metadata: Metadata = { title: 'Início' };

export default async function PanelPage() {
  const { me } = await requireWorkspace();
  return (
    <>
      <h1 className="text-3xl font-bold wrap-anywhere">Olá, {me.name}</h1>
      <section
        aria-labelledby="vazio"
        className="flex flex-col items-start gap-4 rounded-lg bg-areia p-6"
      >
        <h2 id="vazio" className="text-xl font-semibold">
          Sua empresa está cadastrada
        </h2>
        <p>Seu painel ainda está vazio: as telas de gestão estão em desenvolvimento.</p>
        <Link href="/empresa" className={secondaryButtonClass}>
          Ver dados da empresa
        </Link>
      </section>
    </>
  );
}
