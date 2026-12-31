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

/** Guarda o dia do pagamento ou da entrega de cada uma; `null` desfaz. Ou todas mudam, ou nenhuma. */
export const markObligations = (
  companyId: string,
  items: Obligation[],
  doneOn: (item: Obligation) => string | null,
) =>
  callApi(
    `companies/${companyId}/mei-obligations`,
    jsonPut({
      items: items.map((item) => ({
        obligation: item.obligation,
        period: item.period,
        doneOn: doneOn(item),
      })),
    }),
    apiErrorMessage,
  );
