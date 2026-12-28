import { expect, it } from 'vitest';
import { pendingOf } from './pending.ts';

const known = { document: '52998224725' };
const unknown = { document: null };

it('na NFS-e, falta o código do serviço e o documento de quem foi informado', () => {
  expect(pendingOf({ kind: 'NFSE', serviceCode: null, contact: unknown })).toEqual([
    'SERVICE_CODE',
    'RECIPIENT_DOCUMENT',
  ]);
  expect(pendingOf({ kind: 'NFSE', serviceCode: '140101', contact: null })).toEqual([]);
});

it('na NF-e, o destinatário é obrigatório', () => {
  expect(pendingOf({ kind: 'NFE', serviceCode: null, contact: null })).toEqual(['RECIPIENT']);
  expect(pendingOf({ kind: 'NFE', serviceCode: null, contact: unknown })).toEqual([
    'RECIPIENT_DOCUMENT',
  ]);
  expect(pendingOf({ kind: 'NFE', serviceCode: null, contact: known })).toEqual([]);
});

it('na NFC-e, o consumidor pode não se identificar', () => {
  expect(pendingOf({ kind: 'NFCE', serviceCode: null, contact: null })).toEqual([]);
  expect(pendingOf({ kind: 'NFCE', serviceCode: null, contact: unknown })).toEqual([]);
});
