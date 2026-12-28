import type { Decimal } from '@prisma/client/runtime/client';

/**
 * Declaração de Prestação de Serviços (DPS), leiaute 1.02: o pedido que vira a NFS-e. Só o que um
 * MEI informa. O Anexo I proíbe a ele alíquota, retenção, benefício e código municipal.
 *
 * Fica de fora o grupo IBSCBS: o leiaute o pede ao Simples Nacional a partir de 2027, e a
 * Resolução CGSN 190/2026 dispensa o MEI do destaque. Confirmar antes de transmitir.
 */
export interface Dps {
  environment: 'production' | 'test';
  /** Município do MEI no CNPJ, código do IBGE. */
  cityCode: string;
  /** Onde o serviço foi prestado, código do IBGE. */
  serviceCityCode: string;
  cnpj: string;
  /** De 1 a 49999: a faixa de quem emite por sistema próprio. */
  series: number;
  /** Não se repete na mesma série. */
  number: number;
  issuedAt: Date;
  /** Dia do serviço, como 2026-12-28. */
  competenceDate: string;
  serviceCode: string;
  description: string;
  notes: string | null;
  amount: Decimal;
  discount: Decimal;
  /** Só quem tem CPF ou CNPJ. */
  recipient: { name: string; document: string; address: Address | null } | null;
}

export interface Address {
  cityCode: string;
  postalCode: string;
  street: string;
  number: string;
  complement: string | null;
  district: string;
}

export const NFSE_NAMESPACE = 'http://www.sped.fazenda.gov.br/nfse';

/** "DPS", município, tipo de inscrição (2 é CNPJ), CNPJ, série e número. */
export const dpsId = ({ cityCode, cnpj, series, number }: Dps): string =>
  `DPS${cityCode}2${cnpj}${String(series).padStart(5, '0')}${String(number).padStart(15, '0')}`;

/** O elemento `infDPS`, já na forma canônica que a assinatura exige. */
export function dpsInfo(dps: Dps): string {
  const { recipient, amount, discount, notes } = dps;
  if (recipient?.document.length === 14 && !recipient.address) {
    throw new Error('A NFS-e para empresa precisa do endereço do cliente (regra E0235).');
  }
  if (!discount.isZero() && discount.gte(amount)) {
    throw new Error('O desconto precisa ser menor que o valor do serviço (regra E0431).');
  }
  // A ordem é a do esquema oficial.
  const content = [
    tag('tpAmb', dps.environment === 'production' ? '1' : '2'),
    tag('dhEmi', brazilTime(dps.issuedAt)),
    tag('verAplic', 'EloideERP'),
    tag('serie', String(dps.series)),
    tag('nDPS', String(dps.number)),
    tag('dCompet', dps.competenceDate),
    // Emitida pelo prestador, nota regular.
    tag('tpEmit', '1'),
    tag('finNFSe', '0'),
    tag('cLocEmi', dps.cityCode),
    // Optante MEI, sem regime especial.
    group('prest', [
      tag('CNPJ', dps.cnpj),
      group('regTrib', [tag('opSimpNac', '2'), tag('regEspTrib', '0')]),
    ]),
    recipient && recipientGroup(recipient),
    // Quem recebe o serviço é o próprio cliente.
    tag('indDest', '0'),
    group('serv', [
      group('locPrest', [tag('cLocPrestacao', dps.serviceCityCode)]),
      group('cServ', [tag('cTribNac', dps.serviceCode), tag('xDescServ', dps.description)]),
      notes && group('infoCompl', [tag('xInfComp', notes)]),
    ]),
    group('valores', [
      group('vServPrest', [tag('vServ', amount.toFixed(2))]),
      !discount.isZero() && group('vDescCondIncond', [tag('vDescIncond', discount.toFixed(2))]),
      group('trib', [
        // Os códigos 99 não têm incidência de ISSQN (regra E0532). Nada fica retido.
        group('tribMun', [
          tag('tribISSQN', dps.serviceCode.startsWith('99') ? '4' : '1'),
          tag('tpRetISSQN', '1'),
        ]),
        group('totTrib', [tag('indTotTrib', '0')]),
      ]),
    ]),
  ];
  return `<infDPS xmlns="${NFSE_NAMESPACE}" Id="${dpsId(dps)}">${join(content)}</infDPS>`;
}

function recipientGroup({ name, document, address }: NonNullable<Dps['recipient']>): string {
  return group('toma', [
    tag(document.length === 14 ? 'CNPJ' : 'CPF', document),
    tag('xNome', name),
    address &&
      group('end', [
        group('endNac', [tag('cMun', address.cityCode), tag('CEP', address.postalCode)]),
        tag('xLgr', address.street),
        tag('nro', address.number),
        address.complement && tag('xCpl', address.complement),
        tag('xBairro', address.district),
      ]),
  ]);
}

type Part = string | false | null | undefined;

const join = (parts: Part[]): string => parts.filter(Boolean).join('');
const group = (name: string, parts: Part[]): string => `<${name}>${join(parts)}</${name}>`;
const tag = (name: string, value: string): string => `<${name}>${escapeText(value)}</${name}>`;

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

/** Tira o que o XML não aceita e iguala as quebras de linha, que mudariam a assinatura. */
const escapeText = (value: string): string =>
  value
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[&<>]/g, (char) => ENTITIES[char]!);

/** Horário de Brasília, sem horário de verão desde 2019. */
const brazilTime = (date: Date): string =>
  `${new Date(date.getTime() - 3 * 3_600_000).toISOString().slice(0, 19)}-03:00`;
