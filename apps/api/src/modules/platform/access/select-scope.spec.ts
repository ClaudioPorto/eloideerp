import { expect, it } from 'vitest';
import type { MembershipSummary } from './memberships.service.ts';
import { selectScope } from './select-scope.ts';

const a: MembershipSummary = { tenantId: 'a', role: 'OWNER' };
const b: MembershipSummary = { tenantId: 'b', role: 'MEMBER' };

it.each([
  ['sem vínculo não há escopo', [], null, null],
  ['vínculo único é o padrão', [a], null, a],
  ['com vários vínculos é preciso escolher', [a, b], null, null],
  ['usa o tenant escolhido', [a, b], 'b', b],
  ['vínculo encerrado não cai em outro tenant', [a], 'b', null],
])('%s', (_name, memberships, active, expected) => {
  expect(selectScope(memberships, active)).toEqual(expected);
});
