import { CircleUserRound, Database, FileText, Fingerprint } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EnableBiometrics, RemoveDevice } from '../../../../components/biometrics';
import { PageHeader } from '../../../../components/page-header';
import { Panel } from '../../../../components/panel';
import { SignOutButtons } from '../../../../components/sign-out-buttons';
import { linkClass } from '../../../../components/ui';
import { contractTerm } from '../../../../lib/contract';
import { formatDate, todayInBrazil } from '../../../../lib/dates';
import { type Capability, getTrustedDevices } from '../../../../lib/session';
import { requireWorkspace } from '../../../../lib/workspace';

export const metadata: Metadata = { title: 'Conta' };

const RESOURCES: Record<Capability, string> = {
  COMPANY: 'Cadastro da empresa',
  FINANCIAL: 'Financeiro',
  FISCAL: 'Fiscal',
};

export default async function AccountPage() {
  const { me, capabilities, contract } = await requireWorkspace();
  const devices = await getTrustedDevices();
  return (
    <>
      <PageHeader icon={CircleUserRound} title="Conta" parent={{ label: 'Configurações' }}>
        Você entrou como {me.name} ({me.email}).
      </PageHeader>
      <Panel icon={FileText} title="Contrato">
        <p>{contractTerm(contract)}</p>
        <p>Recursos disponíveis:</p>
        <ul className="list-inside list-disc">
          {capabilities.map((capability) => (
            <li key={capability}>{RESOURCES[capability]}</li>
          ))}
        </ul>
      </Panel>
      <Panel icon={Fingerprint} title="Entrar com digital, rosto ou PIN">
        <p>
          Entre no site sem digitar a senha, com o mesmo que desbloqueia o seu aparelho. A digital e
          o rosto nunca saem dele.
        </p>
        {devices.length > 0 && (
          <ul className="flex flex-col divide-y divide-areia">
            {devices.map(({ id, name, createdAt }) => (
              <li key={id} className="py-2">
                <p className="font-medium">{name ?? 'Aparelho'}</p>
                <p className="text-sm">
                  Ativado em {formatDate(todayInBrazil(new Date(createdAt)))}
                </p>
                <RemoveDevice id={id} name={name ?? 'aparelho'} />
              </li>
            ))}
          </ul>
        )}
        <EnableBiometrics />
      </Panel>
      <Panel icon={Database} title="Seus dados">
        <p>Baixe uma cópia de tudo o que está guardado ou peça a exclusão.</p>
        <Link href="/conta/dados" className={`${linkClass} self-start py-2`}>
          Baixar ou excluir meus dados
        </Link>
      </Panel>
      <SignOutButtons />
    </>
  );
}
