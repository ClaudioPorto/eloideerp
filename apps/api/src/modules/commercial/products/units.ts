import type { ProductUnit } from '../../../generated/prisma/enums.ts';

/** O que se conta e só sai inteiro. A dúzia, o cento e o milheiro aceitam fração: meio cento são 50. */
const WHOLE: ReadonlySet<ProductUnit> = new Set<ProductUnit>([
  'UNIT',
  'PIECE',
  'PAIR',
  'KIT',
  'SET',
  'BOX',
  'PACK',
  'BUNDLE',
  'SACK',
  'BOTTLE',
  'CAN',
  'JAR',
  'ROLL',
  'SHEET',
  'PORTION',
]);

const MASS: ReadonlySet<ProductUnit> = new Set<ProductUnit>(['GRAM', 'KILOGRAM', 'TON']);

export const isWhole = (unit: ProductUnit) => WHOLE.has(unit);

/** O que se pesa pode ser comprado ou usado em volume, pelo peso do litro. */
export const isMass = (unit: ProductUnit) => MASS.has(unit);
