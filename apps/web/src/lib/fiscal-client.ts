import { apiErrorMessage, callApi, jsonPost, jsonPut } from './api-client';
import type { FiscalDocument, Obligation } from './session';

/** Define como a categoria conta na receita bruta, de `fromYear` em diante. */
export const classifyCategory = (
  companyId: string,
  categoryId: string,
  data: { fromYear: number; activity: string },
) =>
  callApi(
    `companies/${companyId}/gross-revenue/categories/${categoryId}`,
    jsonPut(data),
    apiErrorMessage,
  );

/** Guarda o dia do pagamento ou da entrega; `null` desfaz. */
export const markObligation = (
  companyId: string,
  { obligation, period }: Obligation,
  doneOn: string | null,
) =>
  callApi(
    `companies/${companyId}/mei-obligations/${obligation}/${period}`,
    jsonPut({ doneOn }),
    apiErrorMessage,
  );

export interface FiscalDocumentData extends Pick<
  FiscalDocument,
  'kind' | 'competenceDate' | 'serviceCode' | 'discount'
> {
  contactId: string | null;
  notes: string;
  items: { description: string; productId: string | null; quantity: string; unitPrice: string }[];
}

const documents = (companyId: string) => `companies/${companyId}/fiscal-documents`;

export const createFiscalDocument = (
  companyId: string,
  data: FiscalDocumentData & { id: string; quoteId: string | null },
) => callApi(documents(companyId), jsonPost(data), apiErrorMessage);

export const changeFiscalDocument = (companyId: string, id: string, data: FiscalDocumentData) =>
  callApi(`${documents(companyId)}/${id}`, jsonPut(data), apiErrorMessage);

export const discardFiscalDocument = (companyId: string, id: string) =>
  callApi(`${documents(companyId)}/${id}`, { method: 'DELETE' }, apiErrorMessage);

/** Guarda a chave da nota que a pessoa emitiu no portal do governo. */
export const recordIssue = (
  companyId: string,
  id: string,
  data: { accessKey: string; issuedOn: string },
) => callApi(`${documents(companyId)}/${id}/issue`, jsonPut(data), apiErrorMessage);

/** Guarda o dia em que a nota foi cancelada no governo; `null` desfaz. */
export const recordCancellation = (companyId: string, id: string, cancelledOn: string | null) =>
  callApi(`${documents(companyId)}/${id}/cancellation`, jsonPut({ cancelledOn }), apiErrorMessage);
