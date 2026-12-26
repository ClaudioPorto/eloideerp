import { apiErrorMessage, callApi, jsonPatch, jsonPost, jsonPut } from './api-client';
import type { Product } from './session';

const quotes = (companyId: string) => `companies/${companyId}/quotes`;

export interface QuoteData {
  contactId: string;
  issueDate: string;
  validUntil: string | null;
  discount: string;
  notes: string;
  items: { description: string; productId: string | null; quantity: string; unitPrice: string }[];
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

export type ProductData = Pick<
  Product,
  'kind' | 'forSale' | 'name' | 'price' | 'unit' | 'content' | 'literWeight' | 'minStock'
> & {
  /** Sem ele, o fornecedor continua como está. */
  supplierId?: string | null;
};

export const createProduct = (companyId: string, data: ProductData & { id: string }) =>
  callApi(`companies/${companyId}/products`, jsonPost(data), apiErrorMessage);

export const changeProduct = (
  companyId: string,
  id: string,
  change: Partial<ProductData> | Pick<Product, 'archived'>,
) => callApi(`companies/${companyId}/products/${id}`, jsonPatch(change), apiErrorMessage);

const product = (companyId: string, id: string) => `companies/${companyId}/products/${id}`;

export const saveRecipe = (companyId: string, id: string, recipe: NonNullable<Product['recipe']>) =>
  callApi(`${product(companyId, id)}/recipe`, jsonPut(recipe), apiErrorMessage);

export const removeRecipe = (companyId: string, id: string) =>
  callApi(`${product(companyId, id)}/recipe`, { method: 'DELETE' }, apiErrorMessage);

export type SupplierTerms = Omit<Product['suppliers'][number], 'id' | 'name'>;

/** Grava como o fornecedor vende o produto. O primeiro vira o principal. */
export const saveSupplier = (
  companyId: string,
  id: string,
  contactId: string,
  terms: SupplierTerms,
) => callApi(`${product(companyId, id)}/suppliers/${contactId}`, jsonPut(terms), apiErrorMessage);

export const removeSupplier = (companyId: string, id: string, contactId: string) =>
  callApi(
    `${product(companyId, id)}/suppliers/${contactId}`,
    { method: 'DELETE' },
    apiErrorMessage,
  );

export const moveStock = (
  companyId: string,
  productId: string,
  movement: { id: string; kind: 'ENTRY' | 'LOSS' | 'COUNT'; quantity: string; note: string | null },
) =>
  callApi(`${product(companyId, productId)}/stock-movements`, jsonPost(movement), apiErrorMessage);

export const produce = (
  companyId: string,
  productId: string,
  production: { id: string; quantity: string },
) => callApi(`${product(companyId, productId)}/productions`, jsonPost(production), apiErrorMessage);

export const undoProduction = (companyId: string, productId: string, productionId: string) =>
  callApi(
    `${product(companyId, productId)}/productions/${productionId}/reversal`,
    jsonPost({}),
    apiErrorMessage,
  );

const orders = (companyId: string) => `companies/${companyId}/purchase-orders`;

interface OrderItem {
  productId: string;
  quantity: string;
}

export const createPurchaseOrder = (
  companyId: string,
  data: {
    id: string;
    contactId: string | null;
    notes: string;
    freight: string | null;
    items: (OrderItem & Pick<SupplierTerms, 'package' | 'price'>)[];
  },
) => callApi(orders(companyId), jsonPost(data), apiErrorMessage);

/** Despesa de uma compra que chegou. `id` é o do lançamento ou do valor a pagar. */
export interface PurchaseExpense {
  id: string;
  categoryId: string;
  amount: string;
  purchaseDate: string;
  payment:
    | { when: 'NOW'; accountId: string }
    | { when: 'LATER'; dueDate: string; installments: number; cardId: string | null };
}

/** Soma no estoque o que chegou e, com `expense`, registra a despesa no Financeiro. */
export const receivePurchaseOrder = (
  companyId: string,
  id: string,
  receipt: { items: OrderItem[]; expense: PurchaseExpense | null },
) => callApi(`${orders(companyId)}/${id}/receipt`, jsonPost(receipt), apiErrorMessage);

export const cancelPurchaseOrder = (companyId: string, id: string) =>
  callApi(`${orders(companyId)}/${id}/cancellation`, jsonPost({}), apiErrorMessage);
