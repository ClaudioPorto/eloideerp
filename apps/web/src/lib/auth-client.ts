import { authErrorMessage } from './auth-errors';

export type AuthResult = { ok: true } | { ok: false; message: string };

async function call(path: string, init: RequestInit): Promise<AuthResult> {
  try {
    const response = await fetch(`/api/v1/auth/${path}`, init);
    if (response.ok) return { ok: true };
    const body = (await response.json().catch(() => null)) as { code?: string } | null;
    return { ok: false, message: authErrorMessage(response.status, body?.code) };
  } catch {
    return { ok: false, message: 'Sem conexão com o servidor. Verifique a internet.' };
  }
}

function post(path: string, data: object = {}): Promise<AuthResult> {
  return call(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export const signUp = (data: { name: string; email: string; password: string }) =>
  post('sign-up/email', data);
export const signIn = (data: { email: string; password: string }) => post('sign-in/email', data);
export const signOut = () => post('sign-out');
export const signOutEverywhere = () => post('revoke-sessions');
export const requestPasswordReset = (data: { email: string }) =>
  post('request-password-reset', data);
export const resetPassword = (data: { token: string; newPassword: string }) =>
  post('reset-password', data);
export const verifyEmail = (token: string) =>
  call(`verify-email?token=${encodeURIComponent(token)}`, {});
