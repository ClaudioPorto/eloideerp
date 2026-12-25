import { apiErrorMessage, callApi } from './api-client';
import { todayInBrazil } from './dates';

/** Baixa um arquivo com os dados da conta e da empresa. */
export const downloadData = () =>
  callApi('data-export', { method: 'POST' }, apiErrorMessage, async (response) => {
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = `eloideerp-dados-${todayInBrazil()}.json`;
    link.click();
    // Alguns navegadores só leem o arquivo depois do clique.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  });

export const requestDeletion = () =>
  callApi('deletion-request', { method: 'PUT' }, apiErrorMessage);

export const cancelDeletion = () =>
  callApi('deletion-request', { method: 'DELETE' }, apiErrorMessage);
