import { expect, it } from 'vitest';
import { authErrorMessage } from './auth-errors';

it.each([
  [401, 'INVALID_EMAIL_OR_PASSWORD', /incorretos/],
  [429, undefined, /Aguarde um minuto/],
  [429, 'ACCOUNT_RATE_LIMITED', /Aguarde 15 minutos ou redefina/],
  [401, 'PASSKEY_NOT_FOUND', /Entre com a senha/],
  [403, 'SESSION_NOT_FRESH', /entre de novo/],
  [500, undefined, /Não foi possível/],
  [400, 'CODIGO_NOVO', /Não foi possível/],
])('erro %i %s vira mensagem em português', (status, code, expected) => {
  expect(authErrorMessage(status, code)).toMatch(expected);
});
