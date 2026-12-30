import {
  type ActionResult,
  type ApiError,
  apiErrorMessage,
  callApi,
  jsonPost,
  jsonPut,
} from './api-client';
import type { Activity, Feature } from './session';

export function registerCompany(data: {
  cnpj: string;
  legalName: string;
  tradeName: string;
  meiSince: string;
}): Promise<ActionResult> {
  return callApi('companies', jsonPost(data), apiErrorMessage);
}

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

export const setFeature = (
  companyId: string,
  feature: Feature,
  enabled: boolean,
): Promise<ActionResult> =>
  callApi(`companies/${companyId}/features/${feature}`, jsonPut({ enabled }), apiErrorMessage);
