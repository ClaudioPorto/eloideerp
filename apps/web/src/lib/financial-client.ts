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

/** O que se pode trocar depois de registrar. Vazio em `contactId` tira o cliente. */
interface Classification {
  categoryId: string;
  contactId: string | null;
}

export const editEntry = (
  companyId: string,
  id: string,
  data: Classification & { accountId: string },
) => callApi(`companies/${companyId}/financial-entries/${id}`, jsonPatch(data), apiErrorMessage);

/** Vale também para os pagamentos e as outras parcelas. */
export const editTitle = (companyId: string, id: string, data: Classification) =>
  callApi(`${titles(companyId)}/${id}`, jsonPatch(data), apiErrorMessage);

export const editInvoicePayment = (
  companyId: string,
  cardId: string,
  id: string,
  accountId: string,
) =>
  callApi(
    `companies/${companyId}/credit-cards/${cardId}/invoice-payments/${id}`,
    jsonPatch({ accountId }),
    apiErrorMessage,
  );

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

export type Movement =
  'financial-entries' | 'financial-transfers' | `credit-cards/${string}/invoice-payments`;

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
  /** Compra no cartão. `dueDate` é o vencimento da fatura. */
  cardId: string | null;
}

export const createTitle = (companyId: string, data: NewTitle) =>
  callApi(titles(companyId), jsonPost(data), apiErrorMessage);

/** `amount` é o total e `dueDate` é o vencimento da primeira parcela. */
export const createInstallments = (companyId: string, data: NewTitle & { installments: number }) =>
  callApi(`${titles(companyId)}/installments`, jsonPost(data), apiErrorMessage);

/** Um valor que se repete todo mês. `startDate` é o primeiro vencimento ou a primeira compra. */
export const createRecurring = (
  companyId: string,
  { dueDate, competenceDate, ...data }: NewTitle,
) =>
  callApi(
    `companies/${companyId}/recurring-titles`,
    jsonPost({ ...data, startDate: data.cardId ? competenceDate : dueDate }),
    apiErrorMessage,
  );

export const changeRecurringAmount = (companyId: string, id: string, amount: string) =>
  callApi(`companies/${companyId}/recurring-titles/${id}`, jsonPatch({ amount }), apiErrorMessage);

export const endRecurring = (companyId: string, id: string) =>
  callApi(`companies/${companyId}/recurring-titles/${id}/end`, jsonPost({}), apiErrorMessage);

/** `id` é o do registro que fica no lugar, com o valor certo. */
export const changeTitleAmount = (
  companyId: string,
  titleId: string,
  data: { id: string; amount: string },
) => callApi(`${titles(companyId)}/${titleId}/amount-change`, jsonPost(data), apiErrorMessage);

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

interface CardData {
  name: string;
  closingDay: number;
  dueDay: number;
}

/** Repetir com o mesmo `id` não duplica. Sem ele, a API cria um. */
type Creation<Data> = Data & { id?: string };

export const createCard = (companyId: string, data: Creation<CardData>) =>
  callApi(`companies/${companyId}/credit-cards`, jsonPost(data), apiErrorMessage);

export const changeCard = (
  companyId: string,
  id: string,
  change: CardData | { archived: boolean },
) => callApi(`companies/${companyId}/credit-cards/${id}`, jsonPatch(change), apiErrorMessage);

/** Paga a fatura inteira. `amount` é o total que a pessoa viu. */
export const payInvoice = (
  companyId: string,
  cardId: string,
  data: { id: string; dueDate: string; accountId: string; amount: string; paymentDate: string },
) =>
  callApi(
    `companies/${companyId}/credit-cards/${cardId}/invoice-payments`,
    jsonPost(data),
    apiErrorMessage,
  );

export type ContactData = Record<'name' | 'document' | 'email' | 'phone', string> &
  Partial<
    Pick<
      Contact,
      | 'minOrder'
      | 'freight'
      | 'specialty'
      | 'bond'
      | 'commissionRate'
      | 'rentedSpace'
      | 'isCustomer'
      | 'isSupplier'
      | 'isCollaborator'
    >
  >;

export const createContact = (companyId: string, data: Creation<ContactData>) =>
  callApi(`companies/${companyId}/contacts`, jsonPost(data), apiErrorMessage);

/** Texto vazio apaga o documento, o e-mail ou o telefone. */
export const changeContact = (
  companyId: string,
  id: string,
  change: ContactData | Pick<Contact, 'archived'>,
) => callApi(`companies/${companyId}/contacts/${id}`, jsonPatch(change), apiErrorMessage);

type Resource = 'financial-accounts' | 'financial-categories';

const path = (companyId: string, resource: Resource) => `companies/${companyId}/${resource}`;

export const createAccount = (
  companyId: string,
  data: Creation<{
    name: string;
    kind: AccountKind;
    openingBalance: string;
    openingDate: string;
  }>,
) => callApi(path(companyId, 'financial-accounts'), jsonPost(data), apiErrorMessage);

export const createCategory = (
  companyId: string,
  data: Creation<{ name: string; kind: CategoryKind; parentId: string | null }>,
) => callApi(path(companyId, 'financial-categories'), jsonPost(data), apiErrorMessage);

export const changeCategory = (
  companyId: string,
  id: string,
  change: { name: string; parentId: string | null } | { archived: boolean },
) =>
  callApi(`${path(companyId, 'financial-categories')}/${id}`, jsonPatch(change), apiErrorMessage);

export const changeAccount = (
  companyId: string,
  id: string,
  change: { name?: string; archived?: boolean },
) => callApi(`${path(companyId, 'financial-accounts')}/${id}`, jsonPatch(change), apiErrorMessage);
