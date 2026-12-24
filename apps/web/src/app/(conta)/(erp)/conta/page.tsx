import type { Metadata } from 'next';
import { SignOutButtons } from '../../../../components/sign-out-buttons';
import { contractTerm } from '../../../../lib/contract';
import type { Capability } from '../../../../lib/session';
import { requireWorkspace } from '../../../../lib/workspace';

export const metadata: Metadata = { title: 'Conta' };

const RESOURCES: Record<Capability, string> = {
  COMPANY: 'Cadastro da empresa',
  FINANCIAL: 'Financeiro',
  FISCAL: 'Fiscal',
};

export default async function AccountPage() {
  const { me, capabilities, contract } = await requireWorkspace();
  return (
    <>
      <h1 className="text-3xl font-bold">Conta</h1>
      <p className="wrap-anywhere">
        Você entrou como {me.name} ({me.email}).
      </p>
      <section aria-labelledby="contrato" className="flex flex-col gap-2">
        <h2 id="contrato" className="text-xl font-semibold">
          Contrato
        </h2>
        <p>{contractTerm(contract)}</p>
        <p>Recursos disponíveis:</p>
        <ul className="list-inside list-disc">
          {capabilities.map((capability) => (
            <li key={capability}>{RESOURCES[capability]}</li>
          ))}
        </ul>
      </section>
      <SignOutButtons />
    </>
  );
}
