import { type ActionResult, type ApiError, callApi, jsonPost } from './api-client';

function companyErrorMessage(status: number, { message }: ApiError): string {
  if (status === 401) return 'Sua sessão terminou. Entre de novo para continuar.';
  // Nestes casos a API já responde em português, pronta para o usuário.
  if ((status === 400 || status === 409) && typeof message === 'string') return message;
  return 'Não foi possível cadastrar. Tente de novo em instantes.';
}

export function registerCompany(data: {
  cnpj: string;
  legalName: string;
  tradeName: string;
  meiSince: string;
}): Promise<ActionResult> {
  return callApi('companies', jsonPost(data), companyErrorMessage);
}
