import { apiErrorMessage, callApi, jsonPut } from './api-client';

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
