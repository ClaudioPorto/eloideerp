import { describe, expect, it } from 'vitest';
import { decodeKey, findAccessKey, isAccessKey, isDocument, keyFromQrCode } from './access-key';
import { accessKey, withCheckDigit } from './invoice.spec-data';

const key = accessKey();
const receipt = withCheckDigit('3525011122233300018165001000004321112345678');

describe('chave de acesso', () => {
  it('confere o dígito e aceita CNPJ com letras', () => {
    expect(isAccessKey(key)).toBe(true);
    expect(isAccessKey(accessKey('2501', 1, '12ABC34501DE35'))).toBe(true);
    expect(isAccessKey(`${key.slice(0, 10)}9${key.slice(11)}`)).toBe(false);
    expect(isAccessKey(accessKey('2513'))).toBe(false);
  });

  it('diz quem emitiu, o número, a série e o mês', () => {
    expect(decodeKey(key)).toEqual({
      ...{ issuer: '11222333000181', number: '1234', series: '1', month: '2025-01' },
    });
    expect(decodeKey(accessKey('2501', 9, '00011144477735')).issuer).toBe('11144477735');
  });

  it('acha a chave em blocos, em duas linhas e entre outros números', () => {
    const blocks = key.replace(/(.{4})/g, '$1 ');
    expect(findAccessKey(`Chave ${blocks}\n000.001.234`)).toBe(key);
    expect(findAccessKey(`${blocks.slice(0, 30)}\n${blocks.slice(30)}`)).toBe(key);
    expect(findAccessKey(`99887766${key}554433`)).toBe(key);
    expect(findAccessKey(key.replace('1234', '1284'))).toBeNull();
  });

  it('lê o QR code da nota ao consumidor', () => {
    const url = 'https://www.example.com/qrcode';
    expect(keyFromQrCode(`${url}?p=${receipt}|2|1|1|ABCDEF`)).toBe(receipt);
    expect(keyFromQrCode(`${url}?p=${receipt}%7C3%7C1`)).toBe(receipt);
    expect(keyFromQrCode(`${url}?chNFe=${receipt}&nVersao=100`)).toBe(receipt);
    expect(keyFromQrCode('https://www.example.com/cardapio')).toBeNull();
    expect(keyFromQrCode('https://www.example.com/?p=100%')).toBeNull();
  });

  it('acha a chave da nota de serviço nacional pelo documento de quem emitiu', () => {
    const service = `355030812${'11222333000181'}${'77'.padStart(13, '0')}2501${'123456789'}0`;
    expect(findAccessKey(`Chave ${service}`)).toBe(service);
    expect(decodeKey(service)).toMatchObject({ issuer: '11222333000181', number: '77' });
  });
});

it('confere CPF e CNPJ', () => {
  expect(['11222333000181', '12ABC34501DE35', '11144477735'].every(isDocument)).toBe(true);
  expect(['11222333000182', '11111111111', '123'].some(isDocument)).toBe(false);
});
