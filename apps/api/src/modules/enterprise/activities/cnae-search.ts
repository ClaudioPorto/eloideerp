export interface CnaeOption {
  code: string;
  name: string;
}

/** Como as pessoas chamam atividades cujo nome oficial é outro. */
const POPULAR_NAMES: Record<string, string> = {
  '1091102': 'padaria padeiro',
  '1412602': 'costureira',
  '2542000': 'serralheiro serralheria',
  '2512800': 'serralheiro portão janela',
  '3101200': 'marceneiro móveis planejados',
  '4321500': 'eletricista',
  '4322301': 'encanador',
  '4330404': 'pintor',
  '4399103': 'pedreiro',
  '4520001': 'oficina mecânico',
  '4520005': 'lava jato lava rápido',
  '4530703': 'loja de autopeças auto peças',
  '4711302': 'mercado',
  '4712100': 'mercado mercadinho mercearia',
  '4721102': 'padaria',
  '4781400': 'loja de roupas boutique',
  '4789004': 'pet shop',
  '4923001': 'taxista',
  '4923002': 'motorista de aplicativo uber 99',
  '4930201': 'frete caminhão',
  '4930202': 'frete caminhão',
  '5229099': 'motorista de aplicativo uber 99',
  '5320202': 'motoboy entregador',
  '5611203': 'lanchonete',
  '5620104': 'marmita quentinha',
  '9602501': 'salão de beleza cabeleireiro barbeiro barbearia',
  '9602502': 'salão de beleza esteticista',
};

const normalize = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** As que têm todas as palavras de `text`, ou o código que começa por ele. */
export function searchCnaes(all: CnaeOption[], text: string, max: number): CnaeOption[] {
  const digits = text.replace(/[\s./-]/g, '');
  if (/^\d+$/.test(digits)) return all.filter(({ code }) => code.startsWith(digits)).slice(0, max);
  const words = normalize(text).split(/\s+/);
  const has = (content: string) => words.every((word) => content.includes(word));
  const popular = all.filter(({ code }) => has(normalize(POPULAR_NAMES[code] ?? '')));
  const official = all.filter((item) => !popular.includes(item) && has(normalize(item.name)));
  return [...popular, ...official].slice(0, max);
}
