// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { accessKey, invoiceXml } from './invoice.spec-data';
import { readXml } from './xml';

const read = (xml: string) => readXml(new TextEncoder().encode(xml).buffer);

describe('NF-e', () => {
  it('lê o fornecedor, os itens com impostos e frete, e as duplicatas', () => {
    expect(read(invoiceXml())).toEqual({
      accessKey: accessKey(),
      number: '1234',
      series: '1',
      issueDate: '2025-01-10',
      total: '150.50',
      supplier: {
        name: 'Atacado Fictício Ltda',
        document: '11222333000181',
        email: null,
        phone: '1133334444',
      },
      recipient: '12ABC34501DE35',
      items: [
        {
          ...{ code: '789', description: 'REFRIG LATA 350ML C/12', unit: 'CX' },
          ...{ quantity: '2', total: '97.50', isService: false, isDoubtful: false },
        },
        expect.objectContaining({ unit: 'KG', quantity: '1.5', total: '33.00' }),
        expect.objectContaining({ description: 'Entrega', isService: true }),
      ],
      installments: [
        { dueDate: '2025-02-10', amount: '75.25' },
        { dueDate: '2025-03-10', amount: '75.25' },
      ],
      paidWith: 'later',
      warnings: [],
    });
  });

  it('lê a forma de pagamento quando não há duplicatas', () => {
    const paid = (type: string, term = '0') =>
      read(
        invoiceXml()
          .replace(/<cobr>.*<\/cobr>/, '')
          .replace('<indPag>1</indPag><tPag>15', `<indPag>${term}</indPag><tPag>${type}`),
      ).paidWith;
    expect(['01', '17', '03', '15', '99'].map((type) => paid(type))).toEqual([
      ...['cash', 'bank', 'card', 'later', null],
    ]);
    expect(paid('03', '1')).toBe('card');
    expect(paid('17', '1')).toBe('later');
  });

  it('ignora duplicatas que não somam o total', () => {
    const xml = invoiceXml().replace('<vDup>75.25</vDup>', '<vDup>50.00</vDup>');
    expect(read(xml).installments).toEqual([]);
  });

  it('usa o total com os impostos novos só quando ele foi cobrado', () => {
    const withTotal = (value: string) =>
      read(invoiceXml().replace('</ICMSTot>', `</ICMSTot><vNFTot>${value}</vNFTot>`)).total;
    expect(withTotal('152.00')).toBe('150.50');
    const charged = invoiceXml()
      .replace('</ICMSTot>', '</ICMSTot><vNFTot>152.00</vNFTot>')
      .replace('<vPag>150.50', '<vPag>152.00');
    expect(read(charged).total).toBe('152.00');
  });

  it('avisa sobre teste, devolução e nota não autorizada', () => {
    const xml = invoiceXml()
      .replace('<tpAmb>1', '<tpAmb>2')
      .replace('<finNFe>1', '<finNFe>4')
      .replace('<cStat>100', '<cStat>110');
    expect(read(xml).warnings).toHaveLength(3);
  });
});

describe('NFS-e', () => {
  it('lê o padrão nacional', () => {
    const key = `355030812${'11222333000181'}${'77'.padStart(13, '0')}25011234567890`;
    const xml = `<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS${key}"><nNFSe>77</nNFSe>
      <emit><CNPJ>11222333000181</CNPJ><xNome>Oficina Fictícia</xNome><fone>1133334444</fone></emit><valores><vLiq>300.00</vLiq></valores>
      <DPS><infDPS><dhEmi>2025-01-10T09:00:00-03:00</dhEmi><serie>1</serie><toma><CNPJ>12ABC34501DE35</CNPJ></toma>
      <serv><cServ><cTribNac>140101</cTribNac><xDescServ>Troca de óleo</xDescServ></cServ></serv></infDPS></DPS></infNFSe></NFSe>`;
    expect(read(xml)).toMatchObject({
      ...{ accessKey: key, number: '77', issueDate: '2025-01-10', total: '300.00' },
      supplier: { name: 'Oficina Fictícia', document: '11222333000181' },
      recipient: '12ABC34501DE35',
      items: [{ description: 'Troca de óleo', quantity: '1', total: '300.00', isService: true }],
    });
  });

  it('lê o modelo das prefeituras, mesmo com acentos no padrão antigo', () => {
    const xml = `<?xml version="1.0" encoding="ISO-8859-1"?><CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd"><Nfse><InfNfse>
      <Numero>55</Numero><DataEmissao>2025-01-10T09:00:00</DataEmissao><ValoresNfse><ValorLiquidoNfse>80.5</ValorLiquidoNfse></ValoresNfse>
      <PrestadorServico><IdentificacaoPrestador><CpfCnpj><Cnpj>11222333000181</Cnpj></CpfCnpj></IdentificacaoPrestador><RazaoSocial>Manutenção Fictícia</RazaoSocial></PrestadorServico>
      <Servico><Discriminacao>Manutenção mensal</Discriminacao></Servico></InfNfse></Nfse></CompNfse>`;
    expect(readXml(new Uint8Array(Buffer.from(xml, 'latin1')).buffer)).toMatchObject({
      ...{ number: '55', total: '80.50' },
      supplier: { name: 'Manutenção Fictícia', document: '11222333000181' },
      items: [{ description: 'Manutenção mensal', total: '80.50' }],
    });
  });
});

it.each([
  ['<resNFe/>', 'só o resumo'],
  ['<procEventoNFe/>', 'cancelamento ou uma correção'],
  ['<cteProc/>', 'transporte'],
  ['<pedido/>', 'não é uma nota fiscal'],
  ['<nfeProc><NFe>', 'incompleto ou com defeito'],
])('explica por que não lê %s', (xml, message) => {
  expect(() => read(xml)).toThrow(message);
});
