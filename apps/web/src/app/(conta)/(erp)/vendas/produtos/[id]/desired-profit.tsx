'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { linkClass, secondaryButtonClass } from '../../../../../../components/ui';
import { formatReais } from '../../../../../../lib/money';
import { formatPercent, profitPercentOf } from '../../../../../../lib/profit';
import { changeProduct } from '../../../../../../lib/sales-client';
import type { Product, ProfitGoal } from '../../../../../../lib/session';
import { UNITS } from '../../../../../../lib/units';
import { formatUnitCost } from '../../../../../../lib/vehicles';

interface DesiredProfitProps {
  companyId: string;
  product: Product;
  goal: ProfitGoal;
}

/** O preço que dá o lucro desejado, com um botão para passar a cobrar esse valor. */
export function DesiredProfit({ companyId, product, goal }: DesiredProfitProps) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const target = goal.products.find(({ productId }) => productId === product.id);
  if (!target) {
    return (
      <p>
        Quer uma sugestão de preço?{' '}
        <Link href="/empresa" className={linkClass}>
          Defina o lucro desejado
        </Link>{' '}
        da empresa, ou só deste item em Editar cadastro.
      </p>
    );
  }
  const { price, cost, isOwn, isFromVehicle, profitPercent } = target;
  if (price === null || cost === null) {
    return (
      <p>
        Lucro desejado: {formatPercent(profitPercent)}. O preço sugerido aparece quando o custo
        {isFromVehicle ? ' por km do veículo principal' : ''} estiver completo.
      </p>
    );
  }
  const current = product.price && profitPercentOf(product.price, cost);
  const per = product.unit === 'UNIT' ? '' : ` por ${UNITS[product.unit].label}`;

  async function apply(price: string) {
    setSaving(true);
    const result = await changeProduct(companyId, product.id, { price });
    setSaving(false);
    setMessage(result.ok ? 'Preço atualizado.' : result.message);
    if (result.ok) router.refresh();
  }

  return (
    <div className="flex flex-col items-start gap-2 rounded-xl bg-acao-claro px-4 py-3">
      <p>
        Preço para o lucro desejado: <strong>{formatReais(price)}</strong>
        {per}
      </p>
      <p className="text-sm">
        Custo de {formatUnitCost(cost)} mais {formatPercent(profitPercent)}
        {isOwn ? ', o lucro deste item' : ', o lucro da empresa'}.
        {isFromVehicle
          ? ' O custo é o do veículo principal, com as contas da empresa.'
          : ' As contas fixas não estão neste custo: o lucro também ajuda a pagá-las.'}
        {current && ` O preço de hoje dá ${formatPercent(current)}.`}
      </p>
      {price !== product.price && (
        <button
          type="button"
          disabled={saving}
          onClick={() => void apply(price)}
          className={secondaryButtonClass}
        >
          Usar este preço
        </button>
      )}
      <p role="status" className="text-sm empty:hidden">
        {message}
      </p>
    </div>
  );
}
