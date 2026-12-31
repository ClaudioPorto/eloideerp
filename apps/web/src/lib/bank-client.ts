import { type ActionResult, apiErrorMessage, callApi, jsonPost } from './api-client';
import type { BankRecord } from './session';
import type { ReadStatement } from './statement-reader/types';

const statements = (companyId: string) => `companies/${companyId}/bank-statements`;

export interface ImportedStatement {
  added: number;
  /** Já estavam na conta, de outro extrato. */
  repeated: number;
  /** Anteriores ao saldo inicial da conta ou futuros. */
  skipped: number;
}

export const importStatement = (
  companyId: string,
  data: ReadStatement & { id: string; accountId: string },
  onImported: (result: ImportedStatement) => void,
): Promise<ActionResult> =>
  callApi(statements(companyId), jsonPost(data), apiErrorMessage, async (response) =>
    onImported((await response.json()) as ImportedStatement),
  );

export const deleteStatement = (companyId: string, id: string) =>
  callApi(`${statements(companyId)}/${id}`, { method: 'DELETE' }, apiErrorMessage);

export const matchLines = (
  companyId: string,
  matches: { lineId: string; kind: BankRecord['kind']; recordId: string }[],
) => callApi(`${statements(companyId)}/matches`, jsonPost({ matches }), apiErrorMessage);

const line = (companyId: string, id: string) => `${statements(companyId)}/lines/${id}`;

/** `id` é o do registro que nasce da linha, também nas duas funções seguintes. */
export const registerLine = (
  companyId: string,
  lineId: string,
  data: { id: string; categoryId: string; contactId: string | null; description: string },
) => callApi(`${line(companyId, lineId)}/entry`, jsonPost(data), apiErrorMessage);

export const transferLine = (
  companyId: string,
  lineId: string,
  data: { id: string; otherAccountId: string },
) => callApi(`${line(companyId, lineId)}/transfer`, jsonPost(data), apiErrorMessage);

export const settleWithLine = (
  companyId: string,
  lineId: string,
  data: { id: string; titleId: string },
) => callApi(`${line(companyId, lineId)}/settlement`, jsonPost(data), apiErrorMessage);

export const ignoreLine = (companyId: string, lineId: string) =>
  callApi(`${line(companyId, lineId)}/ignored`, { method: 'PUT' }, apiErrorMessage);

export const reopenLine = (companyId: string, lineId: string) =>
  callApi(`${line(companyId, lineId)}/reopening`, jsonPost({}), apiErrorMessage);
