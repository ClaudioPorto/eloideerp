'use client';

import { useState } from 'react';
import { AddForm } from '../../../../../../components/add-form';
import { InlineForm } from '../../../../../../components/inline-form';
import { produce, undoProduction } from '../../../../../../lib/sales-client';
import type { Product } from '../../../../../../lib/session';
import {
  canMake,
  formatStock,
  isZero,
  measuresOf,
  parseMeasured,
  recipeNeeds,
  shortages,
  toMeasured,
} from '../../../../../../lib/stock';
import { useRequestId } from '../../../../../../lib/use-request-id';
import { ShortageList } from '../../shortage-list';
import { MeasureField } from '../measure-field';

interface ProduceProps {
  companyId: string;
  product: Product;
  products: Product[];
}

/** Registra o que foi feito. Se faltar ingrediente, avisa antes, mas deixa registrar. */
export function Produce({ companyId, product, products }: ProduceProps) {
  const withRequestId = useRequestId();
  const recipe = product.recipe!;
  const [amount, setAmount] = useState(toMeasured(recipe.yield, product.unit));
  const quantity = parseMeasured(amount.quantity, measuresOf(product.unit), amount.measure);
  const valid = quantity !== null && !isZero(quantity);
  const missing = valid ? shortages(products, recipeNeeds(recipe, quantity)) : [];
  const possible = canMake(products, recipe);
  return (
    <AddForm
      label="Registrar produção"
      submitLabel={missing.length > 0 ? 'Registrar mesmo assim' : 'Registrar'}
      submit={() =>
        valid
          ? withRequestId((id) => produce(companyId, product.id, { id, quantity }))
          : Promise.resolve({ ok: false, message: 'Informe quanto você fez, como 2 ou 1,5.' })
      }
    >
      <MeasureField
        label="Quanto você fez?"
        measures={measuresOf(product.unit)}
        value={amount}
        onChange={setAmount}
      />
      {possible !== null && (
        <p>
          {isZero(possible)
            ? 'O que você tem no estoque não dá para fazer nada agora.'
            : `Com o que você tem no estoque, dá para fazer ${formatStock(possible, product.unit)}.`}
        </p>
      )}
      <div role="status" className="empty:hidden">
        {missing.length > 0 && (
          <div className="rounded-xl bg-alerta-claro p-4">
            <p className="font-medium">Falta para essa quantidade:</p>
            <ShortageList
              items={missing}
              search={{ produzir: product.id, quantidade: quantity ?? '' }}
            />
          </div>
        )}
      </div>
    </AddForm>
  );
}

interface UndoProductionProps {
  companyId: string;
  productId: string;
  productionId: string;
  quantity: string;
}

export function UndoProduction({
  companyId,
  productId,
  productionId,
  quantity,
}: UndoProductionProps) {
  return (
    <InlineForm
      label="Desfazer"
      item={`a produção de ${quantity}`}
      submitLabel="Confirmar"
      submit={() => undoProduction(companyId, productId, productionId)}
    >
      <p>Os ingredientes voltam para o estoque.</p>
    </InlineForm>
  );
}
