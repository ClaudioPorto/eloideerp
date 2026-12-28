/** Notas fictícias dos testes. Nenhum dado é de uma empresa ou de uma nota real. */

export const SUPPLIER = { name: 'Atacado Fictício Ltda', document: '11222333000181' };

/** Completa a chave com o dígito verificador. */
export function withCheckDigit(base: string): string {
  let sum = 0;
  for (let index = 0; index < base.length; index++) {
    sum += (base.charCodeAt(base.length - 1 - index) - 48) * (2 + (index % 8));
  }
  const rest = sum % 11;
  return `${base}${rest < 2 ? 0 : 11 - rest}`;
}

/** Chave de uma NF-e do fornecedor fictício. */
export const accessKey = (month = '2501', number = 1234, issuer = SUPPLIER.document) =>
  withCheckDigit(`35${month}${issuer}55001${String(number).padStart(9, '0')}112345678`);

interface InvoiceOptions {
  key?: string;
  issueDate?: string;
  recipient?: string;
  dueDates?: [string, string];
}

/** Duas caixas de refrigerante, um quilo e meio de queijo e uma entrega; 150,50 em duas vezes. */
export function invoiceXml({
  key = accessKey(),
  issueDate = '2025-01-10',
  recipient = '12ABC34501DE35',
  dueDates = ['2025-02-10', '2025-03-10'],
}: InvoiceOptions = {}): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe${key}" versao="4.00">
<ide><mod>55</mod><serie>1</serie><nNF>${Number(key.slice(25, 34))}</nNF><dhEmi>${issueDate}T10:00:00-03:00</dhEmi><tpAmb>1</tpAmb><finNFe>1</finNFe></ide>
<emit><CNPJ>${SUPPLIER.document}</CNPJ><xNome>${SUPPLIER.name}</xNome><enderEmit><fone>1133334444</fone></enderEmit></emit>
<dest><CNPJ>${recipient}</CNPJ><xNome>Empresa Fictícia</xNome><email>empresa@example.com</email></dest>
<det nItem="1"><prod><cProd>789</cProd><xProd>REFRIG LATA 350ML C/12</xProd><uCom>CX</uCom><qCom>2.0000</qCom><vUnCom>45.0000000000</vUnCom><vProd>90.00</vProd><vFrete>5.00</vFrete><vDesc>2.00</vDesc></prod><imposto><ICMS><ICMS10><vICMSST>3.50</vICMSST></ICMS10></ICMS><IPI><IPITrib><vIPI>1.00</vIPI></IPITrib></IPI></imposto></det>
<det nItem="2"><prod><cProd>790</cProd><xProd>QUEIJO MINAS KG</xProd><uCom>KG</uCom><qCom>1.5000</qCom><vUnCom>22.0000</vUnCom><vProd>33.00</vProd></prod><imposto/></det>
<det nItem="3"><prod><cProd>900</cProd><xProd>Entrega</xProd><uCom>UN</uCom><qCom>1.0000</qCom><vUnCom>20.00</vUnCom><vProd>20.00</vProd></prod><imposto><ISSQN><vISSQN>1.00</vISSQN></ISSQN></imposto></det>
<total><ICMSTot><vNF>150.50</vNF></ICMSTot></total>
<cobr><dup><nDup>001</nDup><dVenc>${dueDates[0]}</dVenc><vDup>75.25</vDup></dup><dup><nDup>002</nDup><dVenc>${dueDates[1]}</dVenc><vDup>75.25</vDup></dup></cobr>
<pag><detPag><indPag>1</indPag><tPag>15</tPag><vPag>150.50</vPag></detPag></pag>
</infNFe></NFe><protNFe><infProt><cStat>100</cStat></infProt></protNFe></nfeProc>`;
}

const row = (cells: string[]) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;

/** A mesma compra impressa: um DANFE de uma página. */
export function invoiceHtml({
  key = accessKey(),
  issueDate = '10/01/2025',
  dueDates = ['10/02/2025', '10/03/2025'],
}: InvoiceOptions = {}): string {
  const box = (label: string, value: string) =>
    `<div class="box"><small>${label}</small><b>${value}</b></div>`;
  return `<!doctype html><meta charset="utf-8"><title>DANFE</title><style>
body{font:11px Arial,sans-serif;margin:24px;width:740px;background:#fff}
.line{display:flex;border:1px solid #000;border-bottom:0}.box{flex:1;border-right:1px solid #000;padding:3px 5px}
small{display:block;font-size:8px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #000;padding:3px 4px;font-size:10px;text-align:left;vertical-align:top}
th{font-size:8px}h2{font-size:10px;margin:8px 0 2px}</style>
<div class="line">${box('RECEBEMOS DE ATACADO FICTICIO LTDA OS PRODUTOS E/OU SERVIÇOS CONSTANTES DA NOTA FISCAL', '&nbsp;')}${box('NF-e', `Nº 000.00${Number(key.slice(25, 34)).toLocaleString('pt-BR').padStart(5, '0')} SÉRIE 001`)}</div>
<div class="line">${box('IDENTIFICAÇÃO DO EMITENTE', 'ATACADO FICTICIO LTDA')}${box('DANFE', 'Documento Auxiliar da Nota Fiscal Eletrônica')}</div>
<div class="line">${box('CHAVE DE ACESSO', key.replace(/(.{4})(?=.)/g, '$1 '))}</div>
<div class="line">${box('INSCRIÇÃO ESTADUAL', '111.222.333.444')}${box('CNPJ', '11.222.333/0001-81')}</div>
<h2>DESTINATÁRIO / REMETENTE</h2>
<div class="line">${box('NOME / RAZÃO SOCIAL', 'EMPRESA FICTICIA')}${box('CNPJ / CPF', '12.ABC.345/01DE-35')}${box('DATA DA EMISSÃO', issueDate)}</div>
<h2>FATURA / DUPLICATA</h2>
<div class="line">${box('Num. 001', `Venc. ${dueDates[0]}`)}${box('Valor', 'R$ 75,25')}${box('Num. 002', `Venc. ${dueDates[1]}`)}${box('Valor', 'R$ 75,25')}</div>
<h2>CÁLCULO DO IMPOSTO</h2>
<div class="line">${box('BASE DE CÁLC. DO ICMS', '0,00')}${box('VALOR DO ICMS', '0,00')}${box('VALOR TOTAL DOS PRODUTOS', '150,50')}</div>
<div class="line">${box('VALOR DO FRETE', '0,00')}${box('DESCONTO', '0,00')}${box('VALOR TOTAL DA NOTA', '150,50')}</div>
<h2>DADOS DOS PRODUTOS / SERVIÇOS</h2>
<table><tr>${['CÓDIGO', 'DESCRIÇÃO DO PRODUTO / SERVIÇO', 'NCM/SH', 'CST', 'CFOP', 'UN', 'QUANT', 'VALOR UNIT', 'VALOR TOTAL', 'B.CÁLC ICMS', 'VALOR ICMS', 'ALÍQ. ICMS'].map((title) => `<th>${title}</th>`).join('')}</tr>
${row(['789', 'REFRIG LATA 350ML C/12<br>SABOR LARANJA', '22021000', '060', '5405', 'CX', '2,0000', '48,7500', '97,50', '0,00', '0,00', '0,00'])}
${row(['790', 'QUEIJO MINAS KG', '04061010', '000', '5102', 'KG', '1,5000', '22,0000', '33,00', '0,00', '0,00', '0,00'])}
${row(['900', 'ENTREGA', '00000000', '041', '5933', 'UN', '1,0000', '20,0000', '20,00', '0,00', '0,00', '0,00'])}
</table><h2>DADOS ADICIONAIS</h2><div class="line">${box('INFORMAÇÕES COMPLEMENTARES', 'Pedido 10')}${box('RESERVADO AO FISCO', '&nbsp;')}</div>`;
}
