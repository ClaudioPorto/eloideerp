import type { ReactNode } from 'react';
import Link from 'next/link';
import { isEnabled } from '../lib/features';
import type { Capability, Company, Feature } from '../lib/session';
import { requireWorkspace } from '../lib/workspace';
import { linkClass } from './ui';

interface AreaProps {
  capability: Capability;
  /** Parte do sistema que nem todo ramo usa. */
  feature?: Feature;
  /** Chamada para cada empresa, só quando a área está disponível. */
  children: (company: Company) => ReactNode;
}

/** Conteúdo de uma área do dono, ou o motivo de ela não abrir. Quem autoriza é a API. */
export async function Area({ capability, feature, children }: AreaProps) {
  const { companies, isOwner, capabilities } = await requireWorkspace();
  if (!isOwner) return <p>Só quem cadastrou a empresa tem acesso a esta área.</p>;
  if (!capabilities.includes(capability)) {
    return <p>Seu contrato não inclui esta área. O que já foi lançado continua guardado.</p>;
  }
  return companies.map((company) =>
    feature && !isEnabled(company, feature) ? (
      <p key={company.id}>
        Esta parte está desligada para a sua empresa. O que já foi registrado continua guardado.{' '}
        <Link href="/empresa" className={linkClass}>
          Ligar em Empresa
        </Link>
      </p>
    ) : (
      children(company)
    ),
  );
}
