export type Unit =
  | 'UNIT'
  | 'PIECE'
  | 'PAIR'
  | 'KIT'
  | 'SET'
  | 'BOX'
  | 'PACK'
  | 'BUNDLE'
  | 'SACK'
  | 'BOTTLE'
  | 'CAN'
  | 'JAR'
  | 'ROLL'
  | 'SHEET'
  | 'PORTION'
  | 'DOZEN'
  | 'HUNDRED'
  | 'THOUSAND'
  | 'GRAM'
  | 'KILOGRAM'
  | 'TON'
  | 'MILLILITER'
  | 'LITER'
  | 'CUBIC_METER'
  | 'MILLIMETER'
  | 'CENTIMETER'
  | 'METER'
  | 'KILOMETER'
  | 'SQUARE_CENTIMETER'
  | 'SQUARE_METER'
  | 'HECTARE'
  | 'MINUTE'
  | 'HOUR'
  | 'DAY'
  | 'WEEK'
  | 'MONTH'
  | 'YEAR';

type Dimension = 'COUNT' | 'LOT' | 'MASS' | 'VOLUME' | 'LENGTH' | 'AREA' | 'TIME';

interface UnitInfo {
  dimension: Dimension;
  /** Como aparece na lista do cadastro. */
  name: string;
  one: string;
  many: string;
  /** Ao lado do número, sem espaços. */
  label: string;
  /** Plural de `label`, quando não é um símbolo. */
  labels?: string;
  /** Tamanho dentro da grandeza: 1 kg vale 1000 g. */
  size: bigint;
  /** Outras medidas em que a pessoa pode digitar, só da mesma grandeza. A primeira é a de leitura. */
  also: Unit[];
  /** Na ficha técnica, menos de uma aparece na medida menor: "250 g". */
  prefersSmall?: true;
}

/**
 * Unidades do cadastro. Diária, semana, mês e ano não se convertem, porque não têm um número fixo de
 * horas. As mesmas da API e do app.
 */
export const UNITS: Record<Unit, UnitInfo> = {
  UNIT: {
    dimension: 'COUNT',
    name: 'Unidade',
    one: 'unidade',
    many: 'unidades',
    label: 'un',
    size: 1n,
    also: [],
  },
  PIECE: {
    dimension: 'COUNT',
    name: 'Peça',
    one: 'peça',
    many: 'peças',
    label: 'pç',
    size: 1n,
    also: [],
  },
  PAIR: {
    dimension: 'COUNT',
    name: 'Par',
    one: 'par',
    many: 'pares',
    label: 'par',
    labels: 'pares',
    size: 1n,
    also: [],
  },
  KIT: {
    dimension: 'COUNT',
    name: 'Kit',
    one: 'kit',
    many: 'kits',
    label: 'kit',
    labels: 'kits',
    size: 1n,
    also: [],
  },
  SET: {
    dimension: 'COUNT',
    name: 'Conjunto',
    one: 'conjunto',
    many: 'conjuntos',
    label: 'cj',
    size: 1n,
    also: [],
  },
  BOX: {
    dimension: 'COUNT',
    name: 'Caixa',
    one: 'caixa',
    many: 'caixas',
    label: 'cx',
    size: 1n,
    also: [],
  },
  PACK: {
    dimension: 'COUNT',
    name: 'Pacote',
    one: 'pacote',
    many: 'pacotes',
    label: 'pct',
    size: 1n,
    also: [],
  },
  BUNDLE: {
    dimension: 'COUNT',
    name: 'Fardo',
    one: 'fardo',
    many: 'fardos',
    label: 'fd',
    size: 1n,
    also: [],
  },
  SACK: {
    dimension: 'COUNT',
    name: 'Saco',
    one: 'saco',
    many: 'sacos',
    label: 'sc',
    size: 1n,
    also: [],
  },
  BOTTLE: {
    dimension: 'COUNT',
    name: 'Garrafa',
    one: 'garrafa',
    many: 'garrafas',
    label: 'gf',
    size: 1n,
    also: [],
  },
  CAN: {
    dimension: 'COUNT',
    name: 'Lata',
    one: 'lata',
    many: 'latas',
    label: 'lt',
    size: 1n,
    also: [],
  },
  JAR: {
    dimension: 'COUNT',
    name: 'Pote',
    one: 'pote',
    many: 'potes',
    label: 'pote',
    labels: 'potes',
    size: 1n,
    also: [],
  },
  ROLL: {
    dimension: 'COUNT',
    name: 'Rolo',
    one: 'rolo',
    many: 'rolos',
    label: 'rl',
    size: 1n,
    also: [],
  },
  SHEET: {
    dimension: 'COUNT',
    name: 'Folha',
    one: 'folha',
    many: 'folhas',
    label: 'fl',
    size: 1n,
    also: [],
  },
  PORTION: {
    dimension: 'COUNT',
    name: 'Porção',
    one: 'porção',
    many: 'porções',
    label: 'porção',
    labels: 'porções',
    size: 1n,
    also: [],
  },
  DOZEN: {
    dimension: 'LOT',
    name: 'Dúzia (12 unidades)',
    one: 'dúzia',
    many: 'dúzias',
    label: 'dz',
    size: 12n,
    also: ['UNIT'],
    prefersSmall: true,
  },
  HUNDRED: {
    dimension: 'LOT',
    name: 'Cento (100 unidades)',
    one: 'cento',
    many: 'centos',
    label: 'cento',
    labels: 'centos',
    size: 100n,
    also: ['UNIT'],
    prefersSmall: true,
  },
  THOUSAND: {
    dimension: 'LOT',
    name: 'Milheiro (1.000 unidades)',
    one: 'milheiro',
    many: 'milheiros',
    label: 'milheiro',
    labels: 'milheiros',
    size: 1_000n,
    also: ['UNIT'],
    prefersSmall: true,
  },
  GRAM: {
    dimension: 'MASS',
    name: 'Grama (g)',
    one: 'grama',
    many: 'gramas',
    label: 'g',
    size: 1n,
    also: ['KILOGRAM'],
  },
  KILOGRAM: {
    dimension: 'MASS',
    name: 'Quilo (kg)',
    one: 'quilo',
    many: 'quilos',
    label: 'kg',
    size: 1_000n,
    also: ['GRAM'],
    prefersSmall: true,
  },
  TON: {
    dimension: 'MASS',
    name: 'Tonelada (t)',
    one: 'tonelada',
    many: 'toneladas',
    label: 't',
    size: 1_000_000n,
    also: ['KILOGRAM', 'GRAM'],
    prefersSmall: true,
  },
  MILLILITER: {
    dimension: 'VOLUME',
    name: 'Mililitro (ml)',
    one: 'mililitro',
    many: 'mililitros',
    label: 'ml',
    size: 1n,
    also: ['LITER'],
  },
  LITER: {
    dimension: 'VOLUME',
    name: 'Litro (L)',
    one: 'litro',
    many: 'litros',
    label: 'L',
    size: 1_000n,
    also: ['MILLILITER'],
    prefersSmall: true,
  },
  CUBIC_METER: {
    dimension: 'VOLUME',
    name: 'Metro cúbico (m³)',
    one: 'metro cúbico',
    many: 'metros cúbicos',
    label: 'm³',
    size: 1_000_000n,
    also: ['LITER'],
  },
  MILLIMETER: {
    dimension: 'LENGTH',
    name: 'Milímetro (mm)',
    one: 'milímetro',
    many: 'milímetros',
    label: 'mm',
    size: 1n,
    also: ['CENTIMETER', 'METER'],
  },
  CENTIMETER: {
    dimension: 'LENGTH',
    name: 'Centímetro (cm)',
    one: 'centímetro',
    many: 'centímetros',
    label: 'cm',
    size: 10n,
    also: ['METER'],
  },
  METER: {
    dimension: 'LENGTH',
    name: 'Metro (m)',
    one: 'metro',
    many: 'metros',
    label: 'm',
    size: 1_000n,
    also: ['CENTIMETER'],
    prefersSmall: true,
  },
  KILOMETER: {
    dimension: 'LENGTH',
    name: 'Quilômetro (km)',
    one: 'quilômetro',
    many: 'quilômetros',
    label: 'km',
    size: 1_000_000n,
    also: ['METER'],
  },
  SQUARE_CENTIMETER: {
    dimension: 'AREA',
    name: 'Centímetro quadrado (cm²)',
    one: 'centímetro quadrado',
    many: 'centímetros quadrados',
    label: 'cm²',
    size: 1n,
    also: ['SQUARE_METER'],
  },
  SQUARE_METER: {
    dimension: 'AREA',
    name: 'Metro quadrado (m²)',
    one: 'metro quadrado',
    many: 'metros quadrados',
    label: 'm²',
    size: 10_000n,
    also: ['SQUARE_CENTIMETER'],
  },
  HECTARE: {
    dimension: 'AREA',
    name: 'Hectare (ha)',
    one: 'hectare',
    many: 'hectares',
    label: 'ha',
    size: 100_000_000n,
    also: ['SQUARE_METER'],
  },
  MINUTE: {
    dimension: 'TIME',
    name: 'Minuto',
    one: 'minuto',
    many: 'minutos',
    label: 'min',
    size: 1n,
    also: ['HOUR'],
  },
  HOUR: {
    dimension: 'TIME',
    name: 'Hora',
    one: 'hora',
    many: 'horas',
    label: 'h',
    size: 60n,
    also: ['MINUTE'],
    prefersSmall: true,
  },
  DAY: {
    dimension: 'TIME',
    name: 'Diária',
    one: 'diária',
    many: 'diárias',
    label: 'diária',
    labels: 'diárias',
    size: 1n,
    also: [],
  },
  WEEK: {
    dimension: 'TIME',
    name: 'Semana',
    one: 'semana',
    many: 'semanas',
    label: 'semana',
    labels: 'semanas',
    size: 1n,
    also: [],
  },
  MONTH: {
    dimension: 'TIME',
    name: 'Mês',
    one: 'mês',
    many: 'meses',
    label: 'mês',
    labels: 'meses',
    size: 1n,
    also: [],
  },
  YEAR: {
    dimension: 'TIME',
    name: 'Ano',
    one: 'ano',
    many: 'anos',
    label: 'ano',
    labels: 'anos',
    size: 1n,
    also: [],
  },
};

/** O que se conta e só sai inteiro. A dúzia, o cento e o milheiro aceitam fração. */
export const isWhole = (unit: Unit) => UNITS[unit].dimension === 'COUNT';

/** O que se pesa pode ser comprado ou usado em volume, pelo peso do litro. */
export const isMass = (unit: Unit) => UNITS[unit].dimension === 'MASS';

const GROUPS: [title: string, dimensions: Dimension[]][] = [
  ['Contagem e embalagem', ['COUNT', 'LOT']],
  ['Peso', ['MASS']],
  ['Volume', ['VOLUME']],
  ['Comprimento e distância', ['LENGTH']],
  ['Área', ['AREA']],
  ['Tempo', ['TIME']],
];

/** Para o campo do cadastro, por grupo. */
export const UNIT_GROUPS: Record<string, Record<string, string>> = Object.fromEntries(
  GROUPS.map(([title, dimensions]) => [
    title,
    Object.fromEntries(
      Object.entries(UNITS)
        .filter(([, { dimension }]) => dimensions.includes(dimension))
        .map(([unit, { name }]) => [unit, name]),
    ),
  ]),
);
