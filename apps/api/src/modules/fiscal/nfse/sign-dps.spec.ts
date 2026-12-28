import { createHash, generateKeyPairSync, verify } from 'node:crypto';
import { Decimal } from '@prisma/client/runtime/client';
import { expect, it } from 'vitest';
import { type Dps, dpsId, dpsInfo } from './dps.ts';
import { signedDps } from './sign-dps.ts';

const dps: Dps = {
  environment: 'test',
  cityCode: '3550308',
  serviceCityCode: '3550308',
  cnpj: '12ABC34501DE35',
  series: 1,
  number: 42,
  issuedAt: new Date('2026-12-28T01:30:00Z'),
  competenceDate: '2026-12-27',
  serviceCode: '140101',
  description: 'Troca de óleo & filtro\r\n<urgente>',
  notes: null,
  amount: new Decimal('270'),
  discount: new Decimal('0'),
  recipient: null,
};

const address = {
  cityCode: '3550308',
  postalCode: '01001000',
  street: 'Praça Fictícia',
  number: '1',
  complement: null,
  district: 'Centro',
};

it('identifica a DPS com 45 posições', () => {
  expect(dpsId(dps)).toBe('DPS3550308212ABC34501DE3500001000000000000042');
});

it('monta a nota do MEI na ordem do esquema, com o horário de Brasília', () => {
  const info = dpsInfo(dps);
  expect(info).toContain('<dhEmi>2026-12-27T22:30:00-03:00</dhEmi>');
  expect(info).toContain('<regTrib><opSimpNac>2</opSimpNac><regEspTrib>0</regEspTrib></regTrib>');
  expect(info).toContain('<xDescServ>Troca de óleo &amp; filtro\n&lt;urgente&gt;</xDescServ>');
  expect(info).toContain('<vServ>270.00</vServ>');
  expect(info).not.toMatch(/toma|vDescIncond|infoCompl/);
});

it('inclui cliente, desconto e observações quando existem', () => {
  const info = dpsInfo({
    ...dps,
    notes: 'Garantia de 90 dias.',
    discount: new Decimal('20.5'),
    recipient: { name: 'Empresa Fictícia', document: '11222333000181', address },
  });
  expect(info).toContain('<toma><CNPJ>11222333000181</CNPJ><xNome>Empresa Fictícia</xNome><end>');
  expect(info).toContain('<vDescIncond>20.50</vDescIncond>');
  expect(info).toContain('<infoCompl><xInfComp>Garantia de 90 dias.</xInfComp></infoCompl>');
});

it('recusa o que o governo recusaria', () => {
  const company = { name: 'Empresa Fictícia', document: '11222333000181', address: null };
  expect(() => dpsInfo({ ...dps, recipient: company })).toThrow('E0235');
  expect(() => dpsInfo({ ...dps, discount: dps.amount })).toThrow('E0431');
});

it('assina o conteúdo da nota', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const xml = signedDps(dps, { privateKey, certificate: Buffer.from('certificado') });
  const part = (name: string) =>
    new RegExp(`<${name}[ >].*</${name}>`, 's')
      .exec(xml)![0]
      .replace(/^<(\w+Value)>|<\/\w+Value>$/g, '');
  expect(part('DigestValue')).toBe(createHash('sha256').update(part('infDPS')).digest('base64'));
  expect(
    verify(
      'sha256',
      Buffer.from(part('SignedInfo')),
      publicKey,
      Buffer.from(part('SignatureValue'), 'base64'),
    ),
  ).toBe(true);
});
