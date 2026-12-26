import type { Product } from '../../../../../lib/session';
import { isStockUnit, UNITS } from '../../../../../lib/stock';

/** O estoque passou a contar só em unidade ou quilo. Nada é convertido sozinho: a pessoa confere. */
export function OldUnitNotice({ product: { unit, kind, archived } }: { product: Product }) {
  if (isStockUnit(unit) || kind === 'SERVICE' || archived) return null;
  return (
    <p className="rounded-xl bg-alerta-claro px-4 py-3">
      <strong>Confira a unidade.</strong> Este item está em {UNITS[unit].name.toLowerCase()}, e o
      estoque agora conta em unidade ou em quilo. Em Editar, troque a unidade. Se ele já tiver
      estoque ou receita, cadastre outro com a unidade certa e arquive este.
    </p>
  );
}
