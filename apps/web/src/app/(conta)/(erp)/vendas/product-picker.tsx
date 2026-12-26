'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Dialog } from '../../../../components/dialog';
import { Form, SelectField } from '../../../../components/form';
import { linkClass } from '../../../../components/ui';
import { typedAmount } from '../../../../lib/quote';
import { createProduct } from '../../../../lib/sales-client';
import type { Product } from '../../../../lib/session';
import { useRequestId } from '../../../../lib/use-request-id';
import { byId } from '../financeiro/options';
import { ProductFields, sendProduct } from './produtos/product-forms';

export interface ItemData {
  description: string;
  unitPrice: string;
}

interface ProductPickerProps {
  companyId: string;
  /** Só os ativos. */
  products: Product[];
  /** O que está digitado no item. */
  item: ItemData;
  onPick: (item: ItemData) => void;
  onCreate: (product: Product) => void;
}

/** Preenche um item do orçamento com o que está cadastrado, ou cadastra o que foi digitado. */
export function ProductPicker({ companyId, products, item, onPick, onCreate }: ProductPickerProps) {
  const router = useRouter();
  const withRequestId = useRequestId();
  const [open, setOpen] = useState(false);
  const pick = (product: Product | undefined) =>
    onPick({
      description: product?.name ?? '',
      unitPrice: product?.price ? typedAmount(product.price) : '',
    });
  const ofKind = (kind: Product['kind']) =>
    byId(products.filter((product) => product.kind === kind));
  const chosen = products.find(({ name }) => name === item.description.trim());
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
            value={chosen?.id ?? ''}
            onChange={(event) => pick(products.find(({ id }) => id === event.target.value))}
          />
        </div>
      )}
      {!chosen && (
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
        <Dialog title="Novo produto ou serviço" onClose={() => setOpen(false)}>
          <Form
            submitLabel="Cadastrar"
            submit={(data) =>
              withRequestId((id) =>
                sendProduct(data, async (data) => {
                  const result = await createProduct(companyId, { id, ...data });
                  if (result.ok) {
                    const product = { ...data, id, name: data.name.trim(), archived: false };
                    onCreate(product);
                    pick(product);
                  }
                  return result;
                }),
              )
            }
            onSuccess={() => {
              setOpen(false);
              router.refresh();
            }}
          >
            <ProductFields initial={{ name: item.description, price: item.unitPrice }} />
          </Form>
        </Dialog>
      )}
    </div>
  );
}
