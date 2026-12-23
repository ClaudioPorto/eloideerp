import { expect, it } from 'vitest';
import { authErrorMessage } from './auth-errors';

it.each([
  [401, 'INVALID_EMAIL_OR_PASSWORD', /incorretos/],
  [429, undefined, /Muitas tentativas/],
  [500, undefined, /Não foi possível/],
  [400, 'CODIGO_NOVO', /Não foi possível/],
])('erro %i %s vira mensagem em português', (status, code, expected) => {
  expect(authErrorMessage(status, code)).toMatch(expected);
});
