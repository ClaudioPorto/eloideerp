import { formatReais } from './money';
import type { MeiLimit } from './session';

/** Uma linha com a situação do limite, para o painel e a tela fiscal. */
export function limitHeadline({ status, usedPercent, remaining }: MeiLimit): string {
  return status === 'EXCEEDED' || status === 'EXCEEDED_TOLERANCE'
    ? `Você passou do limite do MEI em ${formatReais(remaining.replace('-', ''))}`
    : `Você usou ${usedPercent.replace('.', ',')}% do limite do MEI`;
}
