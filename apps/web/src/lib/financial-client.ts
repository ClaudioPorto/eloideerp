import { apiErrorMessage, callApi, jsonPatch, jsonPost } from './api-client';
import type { AccountKind, CategoryKind, Contact } from './session';

export const createEntry = (
  companyId: string,
  data: {
    id: string;
    accountId: string;
    categoryId: string;
    amount: string;
    description: string;
    competenceDate: string;
    paymentDate: string;
    contactId: string | null;
  },
) => callApi(`companies/${companyId}/financial-entries`, jsonPost(data), apiErrorMessage);

export const createTransfer = (
  companyId: string,
  data: {
    id: string;
    fromAccountId: string;
    toAccountId: string;
    amount: string;
    transferDate: string;
  },
) => callApi(`companies/${companyId}/financial-transfers`, jsonPost(data), apiErrorMessage);

export type Movement = 'financial-entries' | 'financial-transfers';

export const reverseMovement = (
  companyId: string,
  movement: Movement,
  id: string,
  reason: string,
) =>
  callApi(
    `companies/${companyId}/${movement}/${id}/reversal`,
    jsonPost({ reason }),
    apiErrorMessage,
  );

const titles = (companyId: string) => `companies/${companyId}/financial-titles`;

interface NewTitle {
  id: string;
  categoryId: string;
  amount: string;
  description: string;
  competenceDate: string;
  dueDate: string;
  contactId: string | null;
}

export const createTitle = (companyId: string, data: NewTitle) =>
  callApi(titles(companyId), jsonPost(data), apiErrorMessage);

/** `amount` é o total e `dueDate` é o vencimento da primeira parcela. */
export const createInstallments = (companyId: string, data: NewTitle & { installments: number }) =>
  callApi(`${titles(companyId)}/installments`, jsonPost(data), apiErrorMessage);

export const settleTitle = (
  companyId: string,
  titleId: string,
  data: {
    id: string;
    accountId: string;
    amount: string;
    lateFee: string;
    discount: string;
    paymentDate: string;
  },
) => callApi(`${titles(companyId)}/${titleId}/settlements`, jsonPost(data), apiErrorMessage);

export const cancelTitle = (companyId: string, titleId: string, reason: string) =>
  callApi(`${titles(companyId)}/${titleId}/cancellation`, jsonPost({ reason }), apiErrorMessage);

export const cancelInstallments = (companyId: string, planId: string, reason: string) =>
  callApi(
    `${titles(companyId)}/installments/${planId}/cancellation`,
    jsonPost({ reason }),
    apiErrorMessage,
  );

type ContactData = Record<'name' | 'document' | 'email' | 'phone', string>;

export const createContact = (companyId: string, data: ContactData) =>
  callApi(`companies/${companyId}/contacts`, jsonPost(data), apiErrorMessage);

/** Texto vazio apaga o documento, o e-mail ou o telefone. */
export const changeContact = (
  companyId: string,
  id: string,
  change: ContactData | Pick<Contact, 'archived'>,
) => callApi(`companies/${companyId}/contacts/${id}`, jsonPatch(change), apiErrorMessage);

export type Resource = 'financial-accounts' | 'financial-categories';

const path = (companyId: string, resource: Resource) => `companies/${companyId}/${resource}`;

export const createAccount = (
  companyId: string,
  data: { name: string; kind: AccountKind; openingBalance: string; openingDate: string },
) => callApi(path(companyId, 'financial-accounts'), jsonPost(data), apiErrorMessage);

export const createCategory = (companyId: string, data: { name: string; kind: CategoryKind }) =>
  callApi(path(companyId, 'financial-categories'), jsonPost(data), apiErrorMessage);

export const changeItem = (
  companyId: string,
  resource: Resource,
  id: string,
  change: { name?: string; archived?: boolean },
) => callApi(`${path(companyId, resource)}/${id}`, jsonPatch(change), apiErrorMessage);
