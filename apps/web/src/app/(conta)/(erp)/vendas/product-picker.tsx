'use client';

import { useState } from 'react';
import { SelectField } from '../../../../components/form';
import { linkClass } from '../../../../components/ui';
import { typedAmount } from '../../../../lib/quote';
import type { Product } from '../../../../lib/session';
import { byId } from '../financeiro/options';
import { NewProductDialog } from './produtos/product-forms';

export interface ItemData {
  /** O que a venda baixa do estoque. `null` se foi só digitado. */
  productId: string | null;
  description: string;
  unitPrice: string;
}

interface ProductPickerProps {
  companyId: string;
  /** Só os ativos que se vendem. */
  products: Product[];
  /** O que está digitado no item. */
  item: ItemData;
  onPick: (item: ItemData) => void;
  onCreate: (product: Product) => void;
}

/** Preenche um item do orçamento com o que está cadastrado, ou cadastra o que foi digitado. */
export function ProductPicker({ companyId, products, item, onPick, onCreate }: ProductPickerProps) {
  const [open, setOpen] = useState(false);
  const pick = (product: Product | undefined) =>
    onPick({
      productId: product?.id ?? null,
      description: product?.name ?? '',
      unitPrice: product?.price ? typedAmount(product.price) : '',
    });
  const ofKind = (kind: Product['kind']) =>
    byId(products.filter((product) => product.kind === kind));
  return (
    <div className="flex flex-col items-start gap-1">
      {products.length > 0 && (
        <div className="w-full">
          <SelectField
            label="Escolher da sua lista"
            name="product"
            required={false}
            options={{ '': 'Escolha, ou digite abaixo' }}
            groups={{ Produtos: ofKind('PRODUCT'), Serviços: ofKind('SERVICE') }}
            value={item.productId ?? ''}
            onChange={(event) => pick(products.find(({ id }) => id === event.target.value))}
          />
        </div>
      )}
      {item.productId === null && (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={`${linkClass} min-h-11`}
        >
          Cadastrar na sua lista
        </button>
      )}
      {open && (
        <NewProductDialog
          title="Novo produto ou serviço"
          companyId={companyId}
          kinds={['PRODUCT', 'SERVICE']}
          initial={{ name: item.description, price: item.unitPrice }}
          onCreate={(product) => {
            onCreate(product);
            pick(product);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
