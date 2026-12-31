import {
  type ActionResult,
  type ApiError,
  apiErrorMessage,
  callApi,
  jsonPost,
  jsonPut,
} from './api-client';
import type { Activity, Feature, SalaryCharges } from './session';

/** O que a consulta pública diz de um CNPJ. Nulo no que ela não tem. */
export interface RegisteredCompany {
  legalName: string | null;
  tradeName: string | null;
  isMei: boolean | null;
  meiSince: string | null;
  /** A principal em primeiro. */
  activities: Activity[];
}

/** `notice`: por que não deu para achar. A pessoa preenche os dados e continua. */
export type CompanyLookup = { company: RegisteredCompany } | { notice: string };

/** Só falha se o CNPJ está errado ou a sessão acabou: sem a consulta, dá para continuar. */
export async function lookUpCompany(
  cnpj: string,
  onAnswer: (lookup: CompanyLookup) => void,
): Promise<ActionResult> {
  let notice: string | undefined;
  const result = await callApi(
    'companies/lookup',
    jsonPost({ cnpj }),
    (status, error) => {
      const message = lookupMessage(status, error);
      if (status === 404 || status === 503) notice = message;
      return message;
    },
    async (response) => onAnswer({ company: (await response.json()) as RegisteredCompany }),
  );
  if (notice === undefined) return result;
  onAnswer({ notice });
  return { ok: true };
}

export interface NewCompany {
  cnpj: string;
  legalName: string;
  tradeName: string;
  meiSince: string;
}

/** Repetir com o mesmo CNPJ devolve a empresa que já existe. */
export const registerCompany = (
  data: NewCompany,
  onRegistered: (companyId: string) => void,
): Promise<ActionResult> =>
  callApi('companies', jsonPost(data), apiErrorMessage, async (response) => {
    const [company] = (await response.json()) as { id: string }[];
    onRegistered(company!.id);
  });

/** Troca as atividades pelas que a Receita Federal tem para o CNPJ da empresa. */
export const lookUpActivities = (companyId: string): Promise<ActionResult> =>
  callApi(`companies/${companyId}/activities/lookup`, { method: 'POST' }, lookupMessage);

/** Aqui, a API explica o que fazer quando a consulta externa não responde. */
const lookupMessage = (status: number, error: ApiError) =>
  status === 503 && typeof error.message === 'string'
    ? error.message
    : apiErrorMessage(status, error);

/** `codes`: a atividade principal em primeiro. */
export const changeActivities = (companyId: string, codes: string[]): Promise<ActionResult> =>
  callApi(`companies/${companyId}/activities`, jsonPut({ codes }), apiErrorMessage);

export const findActivities = (
  text: string,
  onFound: (activities: Activity[]) => void,
): Promise<ActionResult> =>
  callApi(`cnaes?${new URLSearchParams({ text })}`, {}, apiErrorMessage, async (response) =>
    onFound((await response.json()) as Activity[]),
  );

/** Os encargos de um salário de dono de MEI. Nada é gravado. */
export const findSalaryCharges = (
  salary: string,
  onFound: (charges: SalaryCharges) => void,
): Promise<ActionResult> =>
  callApi(
    `salary-charges?${new URLSearchParams({ salary })}`,
    {},
    apiErrorMessage,
    async (response) => onFound((await response.json()) as SalaryCharges),
  );

export const setFeature = (
  companyId: string,
  feature: Feature,
  enabled: boolean,
): Promise<ActionResult> =>
  callApi(`companies/${companyId}/features/${feature}`, jsonPut({ enabled }), apiErrorMessage);
