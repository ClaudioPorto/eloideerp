import { type ActionResult, apiErrorMessage, callApi, jsonPost } from './api-client';

export function registerCompany(data: {
  cnpj: string;
  legalName: string;
  tradeName: string;
  meiSince: string;
}): Promise<ActionResult> {
  return callApi('companies', jsonPost(data), apiErrorMessage);
}
