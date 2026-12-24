import { apiErrorMessage, callApi, jsonPut } from './api-client';
import type { Obligation } from './session';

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
