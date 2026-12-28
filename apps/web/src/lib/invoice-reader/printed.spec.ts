import { describe, expect, it } from 'vitest';
import { removeRules } from './clean-image';
import { accessKey } from './invoice.spec-data';
import { parseAmount, parseDate, parsePrinted } from './numbers';
import { readPrinted, straighten, type Word } from './printed';

/** Monta a página a partir do texto: cada letra tem 6 de largura, e dois espaços abrem colunas. */
const page = (text: string, slope = 0): Word[] =>
  text.split('\n').flatMap((line, row) =>
    [...line.matchAll(/\S+/g)].map(({ 0: word, index }) => {
      const left = index * 6;
      const top = row * 14 + left * slope;
      return { text: word, left, right: left + word.length * 6, top, bottom: top + 10 };
    }),
  );

const key = accessKey();
const DANFE = `RECEBEMOS DE ATACADO FICTICIO LTDA OS PRODUTOS E/OU SERVIÇOS DA NOTA
CHAVE DE ACESSO
${key.replace(/(.{4})(?=.)/g, '$1 ')}
CNPJ / CPF               DATA DA EMISSÃO
12.ABC.345/01DE-35       10/01/2025
FATURA / DUPLICATA
001 10/02/2025 75,25     002 10/03/2025 75,25
CÁLCULO DO IMPOSTO
VALOR DO FRETE           VALOR TOTAL DOS PRODUTOS
0,00                     150,50
DESCONTO                 VALOR TOTAL DA NOTA
0,00                     150,50
CÓDIGO  DESCRIÇÃO              NCM       CST  CFOP  UN  QUANT   UNIT     TOTAL
789     REFRIG LATA C/12       22021000  060  5405  CX  2,0000  48,7500  97,50  0,00
        SABOR LARANJA
790     QUEIJO MINAS KG        04061010  000  5102  KG  1,5000  22,0000  33,00  0,00
900     ENTREGA                00000000  041  5933  UN  1,0000  20,0000  20,00  0,00
DADOS ADICIONAIS`;

const EXPECTED = {
  ...{ accessKey: key, number: '1234', series: '1', issueDate: '2025-01-10', total: '150.50' },
  supplier: { name: 'ATACADO FICTICIO LTDA', document: '11222333000181' },
  items: [
    { code: '789', description: 'REFRIG LATA C/12 SABOR LARANJA', unit: 'CX', quantity: '2' },
    { code: '790', description: 'QUEIJO MINAS KG', quantity: '1.5', total: '33.00' },
    { code: '900', total: '20.00' },
  ],
  installments: [
    { dueDate: '2025-02-10', amount: '75.25' },
    { dueDate: '2025-03-10', amount: '75.25' },
  ],
};

describe('nota impressa', () => {
  it('lê o DANFE', () => {
    expect(readPrinted([page(DANFE)])).toMatchObject(EXPECTED);
  });

  it('lê a foto torta', () => {
    const lines = DANFE.split('\n').map((line, row) =>
      page(line, 0.04).map((word) => ({
        ...word,
        top: word.top + row * 14,
        bottom: word.bottom + row * 14,
      })),
    );
    expect(readPrinted([straighten(lines)])).toMatchObject(EXPECTED);
  });

  it('recupera a vírgula que a foto perdeu e marca a conta que não fecha', () => {
    const { items } = readPrinted([
      page(`790 QUEIJO MINAS 04061010 000 5102 KG 15000 220000 33,00 0,00
791 PRESUNTO 04061010 000 5102 KG 2,0000 30,0000 83,00 0,00
792 LATA 0O0DN010 O00 5102 UN 2,OOOO 48,/500 97,50 0,00
793 LEITE 04061010 000 5102 UN 41,5000 22,0000 33,00 0,00`),
    ]);
    expect(items).toMatchObject([
      { quantity: '1.5', total: '33.00', isDoubtful: false },
      { quantity: '2', total: '83.00', isDoubtful: true },
      { quantity: '2', total: '97.50', isDoubtful: false },
      { quantity: '1.5', total: '33.00', isDoubtful: true },
    ]);
  });

  it('lê o cupom, com a conta na mesma linha ou embaixo do nome', () => {
    const read = readPrinted([
      page(`MERCADO FICTICIO LTDA
CNPJ: 11.222.333/0001-81
DOCUMENTO AUXILIAR DA NOTA FISCAL DE CONSUMIDOR
001 7891000 ARROZ 5KG 2 UN x 25,90 51,80
002 7892000 QUEIJO MINAS
0,350 KG x 40,00 14,00
QTD. TOTAL DE ITENS 2
VALOR TOTAL R$ 65,80
FORMA DE PAGAMENTO
CARTAO DE CREDITO 65,80
Emissao 10/01/2025 10:20`),
    ]);
    expect(read).toMatchObject({
      ...{ accessKey: null, issueDate: '2025-01-10', total: '65.80', paidWith: 'card' },
      supplier: { name: 'MERCADO FICTICIO LTDA', document: '11222333000181' },
      items: [
        { code: '7891000', description: 'ARROZ 5KG', unit: 'UN', quantity: '2', total: '51.80' },
        { description: 'QUEIJO MINAS', unit: 'KG', quantity: '0.35', total: '14.00' },
      ],
    });
  });

  it('lê a nota de serviço como um item só', () => {
    const read = readPrinted([
      page(`NFS-e NOTA FISCAL DE SERVIÇO
Número da NFS-e  77
OFICINA FICTICIA
CNPJ 11.222.333/0001-81
Data de emissão 10/01/2025
Descrição do Serviço
Troca de óleo
Valor Líquido R$ 300,00`),
    ]);
    expect(read).toMatchObject({
      total: '300.00',
      items: [{ description: 'Troca de óleo', total: '300.00', isService: true }],
    });
  });

  it('usa a chave do QR code e não inventa o que não leu', () => {
    expect(readPrinted([page('imagem borrada')], key)).toMatchObject({
      ...{ accessKey: key, number: '1234', issueDate: null, total: null, items: [] },
      supplier: { name: null, document: '11222333000181' },
    });
  });
});

it('lê números e datas impressos', () => {
  expect(['1.234,56', '1,234.56', '2,0000', '1.234', '12'].map(parsePrinted)).toEqual([
    ...['1234.56', '1234.56', '2.0000', '1234', '12'],
  ]);
  expect(['R$ 1.234,56', '0,350', '12'].map(parseAmount)).toEqual(['1234.56', null, null]);
  expect(['10/01/2025', '10-01-25', '31/02/2025'].map(parseDate)).toEqual([
    ...['2025-01-10', '2025-01-10', null],
  ]);
});

it('apaga as linhas da tabela e deixa as letras', () => {
  const [width, height] = [200, 60];
  const data = new Uint8ClampedArray(width * height * 4).fill(230);
  const paint = (x: number, y: number) =>
    data.fill(20, (y * width + x) * 4, (y * width + x) * 4 + 3);
  for (let x = 0; x < width; x++) for (const y of [10, 11]) paint(x, y);
  // Um traço do tamanho de uma letra.
  for (let y = 25; y < 45; y++) for (const x of [100, 101, 102]) paint(x, y);
  removeRules({ width, height, data });
  expect(data[(10 * width + 50) * 4]).toBeGreaterThan(180);
  expect(data[(35 * width + 101) * 4]).toBeLessThan(40);
});
