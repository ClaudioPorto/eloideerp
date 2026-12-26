import { apiErrorMessage, callApi, jsonPatch, jsonPost, jsonPut } from './api-client';
import type { Product } from './session';

const quotes = (companyId: string) => `companies/${companyId}/quotes`;

export interface QuoteData {
  contactId: string;
  issueDate: string;
  validUntil: string | null;
  discount: string;
  notes: string;
  items: { description: string; quantity: string; unitPrice: string }[];
}

export const createQuote = (companyId: string, data: QuoteData & { id: string }) =>
  callApi(quotes(companyId), jsonPost(data), apiErrorMessage);

export const changeQuote = (companyId: string, id: string, data: QuoteData) =>
  callApi(`${quotes(companyId)}/${id}`, jsonPut(data), apiErrorMessage);

/** Registra a venda no Financeiro. `id` é o do lançamento ou do valor a receber. */
export const approveQuote = (
  companyId: string,
  quoteId: string,
  sale: {
    id: string;
    categoryId: string;
    saleDate: string;
    payment:
      { when: 'NOW'; accountId: string } | { when: 'LATER'; dueDate: string; installments: number };
  },
) => callApi(`${quotes(companyId)}/${quoteId}/approval`, jsonPost(sale), apiErrorMessage);

export const declineQuote = (companyId: string, id: string) =>
  callApi(`${quotes(companyId)}/${id}/refusal`, jsonPost({}), apiErrorMessage);

export const reopenQuote = (companyId: string, id: string) =>
  callApi(`${quotes(companyId)}/${id}/reopening`, jsonPost({}), apiErrorMessage);

export type ProductData = Pick<Product, 'kind' | 'name' | 'price'>;

export const createProduct = (companyId: string, data: ProductData & { id: string }) =>
  callApi(`companies/${companyId}/products`, jsonPost(data), apiErrorMessage);

export const changeProduct = (
  companyId: string,
  id: string,
  change: ProductData | Pick<Product, 'archived'>,
) => callApi(`companies/${companyId}/products/${id}`, jsonPatch(change), apiErrorMessage);
