import { type ActionResult, type ApiError, callApi, jsonPost } from './api-client';
import { authErrorMessage } from './auth-errors';
import { remember } from './device-memory';

const toMessage = (status: number, { code }: ApiError) => authErrorMessage(status, code);

const post = (path: string, data: object = {}): Promise<ActionResult> =>
  callApi(`auth/${path}`, jsonPost(data), toMessage);

export const signUp = (data: { name: string; email: string; password: string }) =>
  post('sign-up/email', data);
export const signIn = (data: { email: string; password: string; rememberMe: boolean }) =>
  post('sign-in/email', data);
/** Quem usa o aparelho depois não vê o cadastro que ficou pela metade. */
async function forgetDraft(leaving: Promise<ActionResult>): Promise<ActionResult> {
  const result = await leaving;
  if (result.ok) remember('cadastro', null);
  return result;
}

export const signOut = () => forgetDraft(post('sign-out'));
export const signOutEverywhere = () => forgetDraft(post('revoke-sessions'));
export const requestPasswordReset = (data: { email: string }) =>
  post('request-password-reset', data);
export const resetPassword = (data: { token: string; newPassword: string }) =>
  post('reset-password', data);
export const verifyEmail = (token: string) =>
  callApi(`auth/verify-email?token=${encodeURIComponent(token)}`, {}, toMessage);
