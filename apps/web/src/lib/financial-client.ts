import { apiErrorMessage, callApi, jsonPatch, jsonPost } from './api-client';
import type { AccountKind, CategoryKind } from './session';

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
  },
) => callApi(`companies/${companyId}/financial-entries`, jsonPost(data), apiErrorMessage);

export const reverseEntry = (companyId: string, id: string, reason: string) =>
  callApi(
    `companies/${companyId}/financial-entries/${id}/reversal`,
    jsonPost({ reason }),
    apiErrorMessage,
  );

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
