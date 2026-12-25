import { type ActionResult, type ApiError, callApi, jsonPost } from './api-client';
import { authErrorMessage } from './auth-errors';

const toMessage = (status: number, { code }: ApiError) => authErrorMessage(status, code);

const post = (path: string, data: object = {}): Promise<ActionResult> =>
  callApi(`auth/${path}`, jsonPost(data), toMessage);

export const signUp = (data: { name: string; email: string; password: string }) =>
  post('sign-up/email', data);
export const signIn = (data: { email: string; password: string; rememberMe: boolean }) =>
  post('sign-in/email', data);
export const signOut = () => post('sign-out');
export const signOutEverywhere = () => post('revoke-sessions');
export const requestPasswordReset = (data: { email: string }) =>
  post('request-password-reset', data);
export const resetPassword = (data: { token: string; newPassword: string }) =>
  post('reset-password', data);
export const verifyEmail = (token: string) =>
  callApi(`auth/verify-email?token=${encodeURIComponent(token)}`, {}, toMessage);
