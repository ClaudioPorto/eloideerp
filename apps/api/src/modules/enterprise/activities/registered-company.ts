import { z } from 'zod';

/** O que preenche o cadastro da empresa. Nulo é o que a Receita não informa. */
export interface RegisteredCompany {
  legalName: string | null;
  tradeName: string | null;
  /** Se está como MEI. */
  isMei: boolean | null;
  /** Desde quando é MEI, só para quem está como MEI. */
  meiSince: string | null;
}

interface Answer {
  razao_social?: string | null | undefined;
  nome_fantasia?: string | null | undefined;
  opcao_pelo_mei?: boolean | null | undefined;
  data_opcao_pelo_mei?: string | null | undefined;
}

const date = z.iso.date();

/** O CPF do dono, que a Receita punha no fim da razão social dos MEI mais antigos. */
const OWNER_CPF = /\s+\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/;

const clean = (name: string | null | undefined) =>
  name?.replaceAll(/\s+/g, ' ').trim().replace(OWNER_CPF, '') || null;

/** Quem digita um CNPJ pode não ser o dono: o CPF não é mostrado. */
export function registeredCompany(answer: Answer): RegisteredCompany {
  const isMei = answer.opcao_pelo_mei ?? null;
  const since = date.safeParse(answer.data_opcao_pelo_mei);
  return {
    legalName: clean(answer.razao_social),
    tradeName: clean(answer.nome_fantasia),
    isMei,
    meiSince: isMei && since.success ? since.data : null,
  };
}
