import {
  type ActionResult,
  type ApiError,
  apiErrorMessage,
  callApi,
  jsonPatch,
  jsonPost,
  jsonPut,
} from './api-client';
import type { BillingInterval, Capability } from './session';

/** Aqui, a API explica o que fazer quando a cobrança não responde ou não foi configurada. */
const billingMessage = (status: number, error: ApiError) =>
  status === 503 && typeof error.message === 'string'
    ? error.message
    : apiErrorMessage(status, error);

/** Abre uma página do Stripe no lugar desta. */
const redirect = (path: string, init: RequestInit): Promise<ActionResult> =>
  callApi(path, init, billingMessage, async (response) => {
    const { url } = (await response.json()) as { url: string };
    window.location.assign(url);
  });

export const openCheckout = (planId: string) =>
  redirect('subscription/checkout', jsonPost({ planId }));

/** Onde o cliente troca o cartão, vê os recibos e cancela. */
export const openPortal = () => redirect('subscription/portal', { method: 'POST' });

export const setLicense = (
  customerId: string,
  license: { capabilities: Capability[]; lastDay: string | null },
) => callApi(`admin/customers/${customerId}/license`, jsonPut(license), apiErrorMessage);

export const endLicense = (customerId: string) =>
  callApi(`admin/customers/${customerId}/license`, { method: 'DELETE' }, apiErrorMessage);

export const syncSubscription = (customerId: string) =>
  callApi(`admin/customers/${customerId}/subscription/sync`, { method: 'POST' }, billingMessage);

export interface NewPlan {
  id: string;
  name: string;
  price: string;
  interval: BillingInterval;
  capabilities: Capability[];
}

export const createPlan = (plan: NewPlan) => callApi('admin/plans', jsonPost(plan), billingMessage);

export const changePlan = (
  id: string,
  change: { name?: string; price?: string; archived?: boolean },
) => callApi(`admin/plans/${id}`, jsonPatch(change), billingMessage);

export const changeTrialDays = (days: number | null) =>
  callApi('admin/plans/trial', jsonPut({ days }), apiErrorMessage);
