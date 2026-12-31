import { describe, expect, it } from 'vitest';
import { readStatement } from './read';
import { NUBANK_CSV, statementOfx } from './statement.spec-data';
import { parseSigned } from './types';

const read = (text: string) => readStatement(new TextEncoder().encode(text).buffer);
const latin1 = (text: string) =>
  readStatement(Uint8Array.from(text, (letter) => letter.charCodeAt(0)).buffer);

describe('OFX', () => {
  it('lê os movimentos e o saldo, com os campos fechados', () => {
    expect(read(statementOfx())).toEqual({
      lines: [
        {
          ...{ date: '2025-01-15', amount: '350.00' },
          description: 'Transferência recebida pelo Pix - CLIENTE FICTÍCIO & CIA',
        },
        { date: '2025-01-16', amount: '-120.50', description: 'Compra no débito - POSTO FICTÍCIO' },
      ],
      balance: { amount: '1329.50', date: '2025-01-31' },
    });
  });

  it('lê o formato antigo: campos abertos, vírgula, letra de outra codificação e só o nome', () => {
    const old = [
      'OFXHEADER:100\r\nENCODING:USASCII\r\nCHARSET:1252\r\n',
      '<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><ACCTID>1-2</BANKACCTFROM><BANKTRANLIST>',
      '<STMTTRN>\r\n<TRNTYPE>DEBIT\r\n<DTPOSTED>20250110\r\n<TRNAMT>-1.234,5\r\n<NAME>Tarifa de manutenção',
      '<STMTTRN>\r\n<DTPOSTED>20250110\r\n<TRNAMT>99,00\r\n<MEMO>SALDO DO DIA',
      '</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>',
    ].join('\r\n');
    expect(latin1(old)).toEqual({
      lines: [{ date: '2025-01-10', amount: '-1234.50', description: 'Tarifa de manutenção' }],
      balance: null,
    });
  });

  it('segue o tipo do movimento quando nenhum valor tem sinal, e junta o nome e o complemento', () => {
    const text = statementOfx()
      .replace('-120.50', '120,50')
      .replace('<MEMO>Compra', '<NAME>Cartão</NAME><MEMO>Compra')
      .replace(
        '<STMTTRN>',
        '<STMTTRN><DTPOSTED>00000000</DTPOSTED><TRNAMT>9</TRNAMT><MEMO>SALDO ANT</MEMO></STMTTRN><STMTTRN>',
      );
    expect(read(text).lines.map(({ amount, description }) => [amount, description])).toEqual([
      ['350.00', 'Transferência recebida pelo Pix - CLIENTE FICTÍCIO & CIA'],
      ['-120.50', 'Cartão - Compra no débito - POSTO FICTÍCIO'],
    ]);
  });

  it.each([
    [statementOfx().replaceAll('STMTRS>', 'CCSTMTRS>'), 'fatura do cartão'],
    [statementOfx().replace('350.00', ''), 'incompleto'],
    [statementOfx() + '<ACCTID>999</ACCTID>', 'mais de uma conta'],
    [statementOfx().replace(/<STMTTRN>[\s\S]*<\/STMTTRN>/, ''), 'nenhum movimento'],
    ['<OFX></OFX>', 'não traz o extrato'],
  ])('recusa o que não dá para conferir (%#)', (text, message) => {
    expect(() => read(text)).toThrow(message);
  });
});

describe('CSV', () => {
  it('lê o do Nubank', () => {
    expect(read(NUBANK_CSV).lines).toEqual([
      { date: '2025-01-15', amount: '350.00', description: 'Transferência recebida pelo Pix' },
      { date: '2025-01-16', amount: '-120.50', description: 'Compra no débito, POSTO "FICTÍCIO"' },
    ]);
  });

  it('acha a tabela depois do cabeçalho do banco e junta as colunas de texto', () => {
    const text =
      ' Extrato Conta Corrente \nConta ;123\n\nData Lançamento;Histórico;Descrição;Valor;Saldo\n' +
      '10/01/2025;Pix enviado;Fulano Fictício;-1.050,00;10,00\n10/01/2025;Saldo do dia;;;10,00\nTotal;;;1;1\n';
    expect(read(text).lines).toEqual([
      { date: '2025-01-10', amount: '-1050.00', description: 'Pix enviado - Fulano Fictício' },
    ]);
  });

  it.each([
    [
      'Caixa: data sem barras e o sinal em outra coluna',
      '"Conta";"Data_Mov";"Nr_Doc";"Historico";"Valor";"Deb_Cred"\n' +
        '"000";"20250110";"000001";"CRED PIX";"1350.00";"C"\n' +
        '"000";"20250111";"000002";"DEB CTA";"20.50";"D"\n"000";"20250111";"000000";"SALDO DIA";"9.00";"C"\n',
      ['2025-01-10 1350.00 CRED PIX', '2025-01-11 -20.50 DEB CTA'],
    ],
    [
      'Itaú: sem os nomes das colunas',
      '10/01/2025;PIX TRANSF FULANO10/01;1.350,00\n11/01/2025;TAR PACOTE;-20,50\n11/01/2025;SDO CTA/APL AUTOMATICAS;9,00\n',
      ['2025-01-10 1350.00 PIX TRANSF FULANO10/01', '2025-01-11 -20.50 TAR PACOTE'],
    ],
    [
      'Bradesco: colunas separadas, saldo anterior e complemento sem data',
      'Extrato de: Ag: 0 | Conta: 0;;;;;\nData;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$)\n' +
        '09/01/2025;COD. LANC. 0;;;;9,00\n10/01/2025;PIX RECEBIDO;1;1.350,00;;9,00\n;REM: FULANO;;;;\n' +
        '11/01/2025;TARIFA;2;;-20,50;9,00\n;Total;;1.350,00;-20,50;9,00\n',
      ['2025-01-10 1350.00 PIX RECEBIDO', '2025-01-11 -20.50 TARIFA'],
    ],
    [
      'Banco do Brasil: tipo por extenso e saldo com a data zerada',
      '"Data","Lançamento","Detalhes","N° documento","Valor","Tipo Lançamento"\n' +
        '"00/00/0000","Saldo Anterior","","","9,00",""\n"10/01/2025","Pix - Recebido","FULANO","1","1.350,00","Entrada"\n' +
        '"11/01/2025","Tarifa","","2","-20,50","Saída"\n"11/01/2025","S A L D O","","","9,00",""\n',
      ['2025-01-10 1350.00 Pix - Recebido - FULANO', '2025-01-11 -20.50 Tarifa'],
    ],
  ])('lê o formato: %s', (_, text, expected) => {
    expect(
      read(text).lines.map(({ date, amount, description }) => `${date} ${amount} ${description}`),
    ).toEqual(expected);
  });

  it('lê entradas e saídas em colunas separadas', () => {
    const text = 'Data;Histórico;Crédito;Débito\n10/01/25;Pix;5,00;\n11/01/25;Taxa;0,00;2,00\n';
    expect(read(text).lines.map(({ amount }) => amount)).toEqual(['5.00', '-2.00']);
  });

  it.each([
    ['date,title,amount\n2025-01-10,Loja,10\n', 'fatura do cartão'],
    ['Nome;Idade\nA;1\n', 'Não encontrei as colunas'],
    ['Data;Valor;Descrição\n10/01/2025;dez;Pix\n', 'Não entendi o valor de “Pix”, de 10/01/2025'],
    ['Data;Valor;Descrição\n', 'nenhum movimento'],
    ['%PDF-1.4', 'O PDF ainda não serve'],
    ['PK\u0003', 'Excel'],
    ['<OFC></OFC>', 'formato OFC'],
  ])('recusa %j', (text, message) => {
    expect(() => read(text)).toThrow(message);
  });
});

it.each([
  ['-50.00', '-50.00'],
  ['1.234,56', '1234.56'],
  ['1,234.56', '1234.56'],
  ['1.234', '1234.00'],
  ['R$ 5', '5.00'],
  ['- R$ 5,1', '-5.10'],
  ['10,00-', '-10.00'],
  ['(10,00)', '-10.00'],
  ['10,00 D', '-10.00'],
  ['10,00 C', '10.00'],
  ['+0,05', '0.05'],
  ['', null],
  ['abc', null],
])('parseSigned(%j)', (text, expected) => {
  expect(parseSigned(text)).toBe(expected);
});
