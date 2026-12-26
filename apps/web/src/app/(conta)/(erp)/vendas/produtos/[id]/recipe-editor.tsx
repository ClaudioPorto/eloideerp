'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Form, SelectField } from '../../../../../../components/form';
import { InlineForm } from '../../../../../../components/inline-form';
import { linkClass, secondaryButtonClass } from '../../../../../../components/ui';
import type { ActionResult } from '../../../../../../lib/api-client';
import { removeRecipe, saveRecipe } from '../../../../../../lib/sales-client';
import type { Product } from '../../../../../../lib/session';
import {
  isZero,
  measuresOf,
  parseMeasured,
  recipeMeasures,
  toMeasured,
  toRecipeMeasured,
} from '../../../../../../lib/stock';
import { isWhole } from '../../../../../../lib/units';
import { byId } from '../../../financeiro/options';
import { type Measured, MeasureField } from '../measure-field';
import { NewProductDialog } from '../product-forms';

const MAX_ITEMS = 50;
const OPENED_HINT = 'Do estoque sai a unidade inteira, mesmo que a ficha use só uma parte.';

interface Row extends Measured {
  key: number;
  productId: string;
}

interface RecipeEditorProps {
  companyId: string;
  product: Product;
  products: Product[];
}

export function RecipeEditor({ companyId, product, products }: RecipeEditorProps) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex w-full flex-col items-start gap-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={secondaryButtonClass}
      >
        {product.recipe ? 'Mudar a ficha técnica' : 'Montar a ficha técnica'}
      </button>
      {open && (
        <RecipeForm
          companyId={companyId}
          product={product}
          products={products}
          onSaved={() => setOpen(false)}
        />
      )}
      {product.recipe && (
        <InlineForm
          label="Apagar a ficha técnica"
          item={`de ${product.name}`}
          submitLabel="Confirmar"
          submit={() => removeRecipe(companyId, product.id)}
        >
          <p>{product.name} continua no cadastro, e o estoque não muda.</p>
        </InlineForm>
      )}
    </div>
  );
}

const invalid = (message: string): ActionResult => ({ ok: false, message });

function RecipeForm({
  companyId,
  product,
  products,
  onSaved,
}: RecipeEditorProps & { onSaved: () => void }) {
  const router = useRouter();
  const { recipe, unit } = product;
  const [makes, setMakes] = useState(toMeasured(recipe?.yield ?? '1', unit));
  const nextKey = useRef(recipe?.items.length ?? 1);
  const find = (id: string, list = products) => list.find((item) => item.id === id);
  const [rows, setRows] = useState<Row[]>(
    recipe?.items.map(({ productId, quantity }, key) => ({
      key,
      productId,
      ...toRecipeMeasured(quantity, find(productId)!),
    })) ?? [{ key: 0, productId: '', quantity: '', measure: '' }],
  );
  // O que acabou de ser cadastrado aparece antes de a tela ser atualizada.
  const [added, setAdded] = useState<Product[]>([]);
  const [creating, setCreating] = useState<number>();
  const current = new Set(recipe?.items.map(({ productId }) => productId));
  const all = [
    ...products,
    ...added.filter(({ id }) => !products.some((item) => item.id === id)),
  ].filter(({ id, archived }) => id !== product.id && (!archived || current.has(id)));

  const change = (key: number, part: Partial<Row>) =>
    setRows((rows) => rows.map((row) => (row.key === key ? { ...row, ...part } : row)));
  const choose = (key: number, productId: string, chosen: Product | undefined) =>
    change(key, { productId, measure: chosen ? recipeMeasures(chosen)[0]!.label : '' });

  async function submit(): Promise<ActionResult> {
    const made = parseMeasured(makes.quantity, measuresOf(unit), makes.measure);
    if (made === null || isZero(made)) {
      return invalid('Informe para quanto é esta ficha, como 2 ou 1,5.');
    }
    const items: NonNullable<Product['recipe']>['items'] = [];
    for (const { productId, quantity: typed, measure } of rows) {
      const chosen = all.find(({ id }) => id === productId);
      if (!chosen) return invalid('Escolha o insumo de cada linha, ou tire a que sobrou.');
      const quantity = parseMeasured(typed, recipeMeasures(chosen), measure, 6);
      if (quantity === null || isZero(quantity)) {
        return invalid(`${chosen.name}: informe a quantidade, como 2 ou 1,5.`);
      }
      items.push({ productId, quantity });
    }
    return saveRecipe(companyId, product.id, { yield: made, items });
  }

  const ofKind = (kind: Product['kind'], row: Row) =>
    byId(
      all.filter(
        ({ id, ...item }) =>
          item.kind === kind &&
          !rows.some((other) => other.key !== row.key && other.productId === id),
      ),
    );
  return (
    <div className="w-full">
      <Form
        submitLabel="Salvar ficha técnica"
        submit={submit}
        onSuccess={() => {
          onSaved();
          router.refresh();
        }}
      >
        <MeasureField
          label={
            product.kind === 'PRODUCT'
              ? 'Quanto esta ficha faz?'
              : unit === 'UNIT'
                ? 'Para quantos serviços?'
                : 'Esta ficha é para quanto?'
          }
          measures={measuresOf(unit)}
          value={makes}
          onChange={setMakes}
        />
        <fieldset className="flex min-w-0 flex-col gap-4">
          <legend className="mb-2 font-semibold">O que ela leva</legend>
          {rows.map((row, index) => {
            const chosen = find(row.productId, all);
            return (
              <fieldset
                key={row.key}
                className="flex min-w-0 flex-col gap-3 rounded-xl border border-areia p-4"
              >
                <legend className="px-1 text-sm font-medium">Insumo {index + 1}</legend>
                <SelectField
                  label="Insumo"
                  name="productId"
                  options={{ '': 'Escolha' }}
                  groups={{
                    Produtos: ofKind('PRODUCT', row),
                    Serviços: ofKind('SERVICE', row),
                  }}
                  value={row.productId}
                  onChange={(event) =>
                    choose(row.key, event.target.value, find(event.target.value, all))
                  }
                />
                {!row.productId && (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => setCreating(row.key)}
                    className={`${linkClass} min-h-11 self-start`}
                  >
                    Cadastrar um novo
                  </button>
                )}
                {chosen && (
                  <MeasureField
                    label="Quantidade"
                    measures={recipeMeasures(chosen)}
                    hint={
                      chosen.kind === 'PRODUCT' && isWhole(chosen.unit) ? OPENED_HINT : undefined
                    }
                    value={row}
                    onChange={({ quantity, measure }) => change(row.key, { quantity, measure })}
                  />
                )}
                {rows.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Tirar insumo ${index + 1}`}
                    onClick={() => setRows(rows.filter(({ key }) => key !== row.key))}
                    className="flex min-h-11 items-center gap-2 self-end font-medium text-acao"
                  >
                    <Trash2 aria-hidden="true" className="size-5" strokeWidth={1.75} />
                    Tirar
                  </button>
                )}
              </fieldset>
            );
          })}
          {rows.length < MAX_ITEMS && (
            <button
              type="button"
              onClick={() =>
                setRows([
                  ...rows,
                  { key: nextKey.current++, productId: '', quantity: '', measure: '' },
                ])
              }
              className={`${secondaryButtonClass} self-start`}
            >
              <Plus aria-hidden="true" className="size-5" />
              Mais um insumo
            </button>
          )}
        </fieldset>
      </Form>
      {creating !== undefined && (
        <NewProductDialog
          title="Novo insumo"
          initial={{ forSale: false }}
          companyId={companyId}
          onClose={() => setCreating(undefined)}
          onCreate={(created) => {
            setAdded([...added, created]);
            choose(creating, created.id, created);
          }}
        />
      )}
    </div>
  );
}
