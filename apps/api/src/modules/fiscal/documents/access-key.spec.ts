import { describe, expect, it } from 'vitest';
import { checkDigit, cleanAccessKey, readAccessKey } from './access-key.ts';

const CNPJ = '12ABC34501DE35';
const goods = (model: string) => {
  const body = `432612${CNPJ}${model}001000001234100000123`;
  return body + checkDigit(body);
};
const NFSE = `431990012${CNPJ}00000000000422612000000017`;

describe('chave de acesso', () => {
  it('confere o dígito com uma chave de exemplo pública', () => {
    // Exemplo do Manual de Orientação do Contribuinte da NF-e.
    expect(checkDigit('5206043300991100250655012000000780026730161')).toBe('5');
  });

  it('lê o emitente, o número e o mês', () => {
    const data = { cnpj: CNPJ, month: '2026-12' };
    expect(NFSE).toHaveLength(49);
    expect(readAccessKey('NFSE', `${NFSE}0`)).toEqual({ ...data, number: '42' });
    expect(readAccessKey('NFE', goods('55'))).toEqual({ ...data, number: '1234' });
    expect(readAccessKey('NFCE', goods('65'))).toEqual({ ...data, number: '1234' });
  });

  it('aceita letras no código da NFS-e', () => {
    const key = `431990012${CNPJ}0000000000042261200001A7Z90`;
    expect(readAccessKey('NFSE', key)).toMatchObject({ number: '42' });
  });

  it('recusa a chave de outro tipo, de outro tamanho ou com dígito errado', () => {
    expect(readAccessKey('NFE', goods('65'))).toBeNull();
    expect(readAccessKey('NFSE', goods('55'))).toBeNull();
    expect(readAccessKey('NFE', `${NFSE}0`)).toBeNull();
    expect(readAccessKey('NFSE', NFSE)).toBeNull();
    const key = goods('55');
    expect(readAccessKey('NFE', key.slice(0, -1) + ((Number(key.at(-1)) + 1) % 10))).toBeNull();
    // Mês 13.
    expect(readAccessKey('NFE', key.replace(/^432612/, '432613'))).toBeNull();
  });

  it('limpa o que vem junto ao copiar', () => {
    expect(cleanAccessKey(' 4326 1212.abc ')).toBe('43261212ABC');
    expect(cleanAccessKey('NFe4326')).toBe('4326');
    expect(cleanAccessKey('NFS4319')).toBe('4319');
  });
});
