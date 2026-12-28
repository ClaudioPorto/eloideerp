import type { ReactNode } from 'react';
import type { Capability, Company } from '../lib/session';
import { requireWorkspace } from '../lib/workspace';

interface AreaProps {
  /** Todos são necessários. */
  capability: Capability | Capability[];
  /** Chamada para cada empresa, só quando a área está disponível. */
  children: (company: Company) => ReactNode;
}

/** Conteúdo de uma área do dono, ou o motivo de ela não abrir. Quem autoriza é a API. */
export async function Area({ capability, children }: AreaProps) {
  const { companies, isOwner, capabilities } = await requireWorkspace();
  if (!isOwner) return <p>Só quem cadastrou a empresa tem acesso a esta área.</p>;
  if (![capability].flat().every((needed) => capabilities.includes(needed))) {
    return <p>Seu contrato não inclui esta área. O que já foi lançado continua guardado.</p>;
  }
  return companies.map(children);
}
