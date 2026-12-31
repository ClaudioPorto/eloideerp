'use client';

import { Package, Pencil, Wrench } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { AddForm } from '../../../../../components/add-form';
import { type Choice, ChoiceField } from '../../../../../components/choice-field';
import { Checkbox } from '../../../../../components/checkbox';
import { Dialog } from '../../../../../components/dialog';
import { Field, Form, SelectField, text } from '../../../../../components/form';
import { FormDialog } from '../../../../../components/form-dialog';
import { RegistryActions } from '../../../../../components/registry-actions';
import { secondaryButtonClass } from '../../../../../components/ui';
import type { ActionResult } from '../../../../../lib/api-client';
import { parseReais } from '../../../../../lib/money';
import { parsePercent, PERCENT_MESSAGE } from '../../../../../lib/profit';
import { formatQuantity, parseQuantity, typedAmount } from '../../../../../lib/quote';
import { changeProduct, createProduct, type ProductData } from '../../../../../lib/sales-client';
import type { Contact, Product } from '../../../../../lib/session';
import {
  divideToEven,
  fromParts,
  isZero,
  measuresOf,
  parseMeasured,
  toSmallMeasured,
  toParts,
} from '../../../../../lib/stock';
import { isMass, isWhole, UNIT_GROUPS, UNITS } from '../../../../../lib/units';
import { useRequestId } from '../../../../../lib/use-request-id';
import { ContactPicker } from '../../financeiro/picker';

type Kind = Product['kind'];

const KINDS: Choice<Kind>[] = [
  { value: 'PRODUCT', label: 'Produto', icon: Package },
  { value: 'SERVICE', label: 'Serviço', icon: Wrench },
];

/** Em que se diz quanto vem em cada unidade. */
const CONTENT_MEASURES = {
  ml: 'LITER',
  L: 'LITER',
  g: 'KILOGRAM',
  kg: 'KILOGRAM',
} as const satisfies Record<string, Product['unit']>;
type ContentMeasure = keyof typeof CONTENT_MEASURES;

const invalid = (message: string): ActionResult => ({ ok: false, message });

/** Lê o formulário e envia; sem números que dê para entender, nem envia. */
export async function sendProduct(
  data: FormData,
  send: (product: ProductData) => Promise<ActionResult>,
): Promise<ActionResult> {
  const typedPrice = text(data, 'price').trim();
  const price = typedPrice ? parseReais(typedPrice) : null;
  if (typedPrice && price === null) {
    return invalid('Informe o preço em reais, como 1.234,56, ou deixe em branco.');
  }
  const typedCost = text(data, 'cost').trim();
  const cost = typedCost ? parseReais(typedCost) : null;
  if (typedCost && cost === null) {
    return invalid('Informe o custo em reais, como 1.234,56, ou deixe em branco.');
  }
  const typedProfit = text(data, 'profitPercent').trim();
  const profitPercent = typedProfit ? parsePercent(typedProfit) : null;
  if (typedProfit && profitPercent === null) return invalid(PERCENT_MESSAGE);
  const typedMin = text(data, 'minStock').trim();
  const minStock = typedMin ? parseQuantity(typedMin) : null;
  if (typedMin && minStock === null) {
    return invalid('Informe a quantidade do aviso, como 2 ou 1,5, ou deixe em branco.');
  }
  const unit = (text(data, 'unit') || 'UNIT') as Product['unit'];
  const content = readContent(data);
  const literWeight = readLiterWeight(data);
  if (content === undefined) return invalid('Informe quanto vem em cada unidade, como 300.');
  if (literWeight === undefined) {
    return invalid('Informe os dois números do peso, como 300 ml e 395 g, ou deixe em branco.');
  }
  const kind = text(data, 'kind') as Kind;
  return send({
    kind,
    forSale: data.has('forSale'),
    name: text(data, 'name'),
    price,
    cost,
    profitPercent,
    tracksStock: kind === 'SERVICE' || data.has('tracksStock'),
    unit,
    content,
    literWeight,
    minStock,
    ...(data.has('contactId') && { supplierId: text(data, 'contactId') || null }),
  });
}

/** `undefined` quando não dá para entender. */
function readContent(data: FormData): Product['content'] | undefined {
  const typed = text(data, 'content').trim();
  if (!typed) return null;
  const measure = text(data, 'contentMeasure') as ContentMeasure;
  const unit = CONTENT_MEASURES[measure];
  const quantity = parseMeasured(typed, measuresOf(unit), measure);
  return quantity === null || isZero(quantity) ? undefined : { quantity, unit };
}

/** "300 ml pesam 395 g" vira o peso de um litro. `undefined` quando não dá para entender. */
function readLiterWeight(data: FormData): string | null | undefined {
  const [volume, weight] = [text(data, 'volume').trim(), text(data, 'weight').trim()];
  if (!volume && !weight) return null;
  const [ml, g] = [parseQuantity(volume), parseQuantity(weight)];
  if (ml === null || g === null || isZero(ml) || isZero(g)) return undefined;
  const liter = divideToEven(toParts(g) * 1000n, toParts(ml));
  return liter > 0n ? fromParts(liter * 1000n) : undefined;
}

interface SupplierOptions {
  companyId: string;
  /** Fornecedores para escolher: só os ativos. */
  contacts: Contact[];
}

export function AddProduct({ companyId, contacts }: SupplierOptions) {
  const router = useRouter();
  const withRequestId = useRequestId();
  const created = useRef('');
  return (
    <AddForm
      label="Novo produto ou serviço"
      submit={(data) =>
        withRequestId((id) => {
          created.current = id;
          return sendProduct(data, (product) => createProduct(companyId, { id, ...product }));
        })
      }
      andContinue={{
        label: 'Salvar e completar',
        hint: 'Abre o cadastro para você montar a ficha técnica e informar o resto.',
        onSuccess: () => router.push(`/vendas/produtos/${created.current}`),
      }}
    >
      <ProductFields suppliers={{ companyId, contacts }} />
    </AddForm>
  );
}

interface NewProductDialogProps extends Omit<ProductFieldsProps, 'suppliers'> {
  companyId: string;
  title: string;
  onCreate: (product: Product) => void;
  onClose: () => void;
}

/** Cadastra sem sair do formulário em que a pessoa está. */
export function NewProductDialog({
  companyId,
  title,
  onCreate,
  onClose,
  ...fields
}: NewProductDialogProps) {
  const router = useRouter();
  const withRequestId = useRequestId();
  return (
    <Dialog title={title} onClose={onClose}>
      <Form
        submitLabel="Cadastrar"
        submit={(data) =>
          withRequestId((id) =>
            sendProduct(data, async (data) => {
              const result = await createProduct(companyId, { id, ...data });
              if (result.ok) {
                const name = data.name.trim();
                onCreate({
                  ...data,
                  id,
                  name,
                  recipe: null,
                  costing: { unit: data.cost, items: [] },
                  stock: null,
                  onOrder: '0',
                  forecast: null,
                  supplier: null,
                  suppliers: [],
                  createdAt: new Date().toISOString(),
                  archived: false,
                });
              }
              return result;
            }),
          )
        }
        onSuccess={() => {
          onClose();
          router.refresh();
        }}
      >
        <ProductFields {...fields} />
      </Form>
    </Dialog>
  );
}

interface ProductEditProps {
  companyId: string;
  product: Product;
}

/** Os fornecedores mudam na tela do produto, onde cada um tem embalagem e preço. */
export function ProductActions({ companyId, product }: ProductEditProps) {
  return (
    <RegistryActions
      name={product.name}
      archived={product.archived}
      editLabel="Editar"
      submitLabel="Salvar"
      submit={(data) => saveProduct(data, { companyId, product })}
      archive={(archived) => changeProduct(companyId, product.id, { archived })}
    >
      <ProductFields initial={typedProduct(product)} />
    </RegistryActions>
  );
}

/** Muda o cadastro na tela do produto. */
export function EditProduct({ companyId, product }: ProductEditProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={`${secondaryButtonClass} self-start`}
      >
        <Pencil aria-hidden="true" className="size-5 shrink-0" />
        Editar cadastro
      </button>
      {open && (
        <FormDialog
          title={`Editar ${product.name}`}
          submitLabel="Salvar"
          submit={(data) => saveProduct(data, { companyId, product })}
          onClose={() => setOpen(false)}
        >
          <ProductFields initial={typedProduct(product)} />
        </FormDialog>
      )}
    </>
  );
}

const saveProduct = (data: FormData, { companyId, product }: ProductEditProps) =>
  sendProduct(data, (change) => changeProduct(companyId, product.id, change));

/** O cadastro com os números como a pessoa digita. */
function typedProduct(product: Product): ProductFieldsProps['initial'] {
  const { price, cost, minStock, profitPercent } = product;
  return {
    ...product,
    price: price === null ? '' : typedAmount(price),
    cost: cost === null ? '' : typedAmount(cost),
    profitPercent: profitPercent === null ? '' : typedAmount(profitPercent),
    minStock: minStock === null ? '' : formatQuantity(minStock),
  };
}

interface ProductFieldsProps {
  /** Com ele, não pergunta se é produto ou serviço. */
  kind?: Kind;
  /** No orçamento só entra o que é vendido, e a pergunta não aparece. */
  alwaysSold?: boolean;
  /** Sem eles, o fornecedor não é perguntado. */
  suppliers?: SupplierOptions;
  /** Números como a pessoa digita. */
  initial?: Partial<
    Pick<
      Product,
      'kind' | 'forSale' | 'unit' | 'content' | 'literWeight' | 'recipe' | 'tracksStock'
    > &
      Record<'name' | 'price' | 'cost' | 'minStock' | 'profitPercent', string>
  >;
}

export function ProductFields({
  kind: onlyKind,
  alwaysSold = false,
  suppliers,
  initial = {},
}: ProductFieldsProps) {
  const [kind, setKind] = useState(initial.kind ?? onlyKind ?? 'PRODUCT');
  const [sold, setSold] = useState(initial.forSale ?? true);
  const [tracked, setTracked] = useState(initial.tracksStock ?? true);
  const [unit, setUnit] = useState(initial.unit ?? 'UNIT');
  return (
    <>
      {onlyKind ? (
        <input type="hidden" name="kind" value={kind} />
      ) : (
        <ChoiceField label="O que é?" name="kind" choices={KINDS} value={kind} onChange={setKind} />
      )}
      {alwaysSold ? (
        <input type="hidden" name="forSale" value="on" />
      ) : (
        <div>
          <Checkbox name="forSale" checked={sold} onChange={setSold}>
            Eu vendo este item
          </Checkbox>
          <p className="text-sm">
            O que você vende aparece nos orçamentos. Vendido ou não, ele pode entrar na ficha
            técnica de outro.
          </p>
        </div>
      )}
      <Field
        label="Nome"
        name="name"
        autoComplete="off"
        autoFocus
        maxLength={140}
        defaultValue={initial.name}
        {...(sold && { hint: 'Como aparece no orçamento para o cliente.' })}
      />
      <SelectField
        label={sold ? (kind === 'SERVICE' ? 'Cobrado por' : 'Vendido por') : 'Medido em'}
        name="unit"
        groups={UNIT_GROUPS}
        value={unit}
        onChange={(event) => setUnit(event.target.value as Product['unit'])}
        hint="Não muda depois que tiver estoque ou ficha técnica."
      />
      {sold && (
        <Field
          label={
            unit !== 'UNIT'
              ? `Preço em reais por ${UNITS[unit].label}, se tiver`
              : 'Preço em reais, se tiver'
          }
          name="price"
          inputMode="decimal"
          autoComplete="off"
          required={false}
          maxLength={24}
          defaultValue={initial.price}
          hint="Deixe em branco se o preço muda a cada venda."
        />
      )}
      {initial.recipe ? (
        // Guarda o que já estava: volta a valer se a ficha técnica for tirada.
        <input type="hidden" name="cost" value={initial.cost} />
      ) : (
        <Field
          label={
            unit !== 'UNIT'
              ? `Quanto custa para você por ${UNITS[unit].label}, se souber`
              : 'Quanto custa para você, se souber'
          }
          name="cost"
          inputMode="decimal"
          autoComplete="off"
          required={false}
          maxLength={24}
          defaultValue={initial.cost}
          hint="Serve para ver o lucro. Em branco, vale o preço do fornecedor principal ou a soma da ficha técnica."
        />
      )}
      {sold ? (
        <Field
          label="Lucro desejado sobre o custo (%), se for diferente do da empresa"
          name="profitPercent"
          inputMode="decimal"
          autoComplete="off"
          required={false}
          maxLength={8}
          defaultValue={initial.profitPercent}
          hint="Com 30, o que custa R$ 1,00 é vendido por R$ 1,30. Em branco, vale o lucro definido em Empresa."
        />
      ) : (
        <input type="hidden" name="profitPercent" value={initial.profitPercent ?? ''} />
      )}
      {kind !== 'SERVICE' && (
        <div>
          <Checkbox name="tracksStock" checked={tracked} onChange={setTracked}>
            Controlar estoque
          </Checkbox>
          <p className="text-sm">
            Desmarque para o que só tem custo, como a gasolina: não há saldo, aviso de falta nem
            sugestão de compra. O que já foi registrado continua guardado.
          </p>
        </div>
      )}
      {kind !== 'SERVICE' && tracked && (
        <Field
          label={`Avisar para repor quando chegar a (${UNITS[unit].label}), se quiser`}
          name="minStock"
          inputMode="decimal"
          autoComplete="off"
          required={false}
          maxLength={10}
          defaultValue={initial.minStock}
          hint="Em branco, o sistema calcula pelo que você vende e usa."
        />
      )}
      {kind !== 'SERVICE' && suppliers && (
        <ContactPicker {...suppliers} kind="EXPENSE" current={null} />
      )}
      {kind !== 'SERVICE' && isWhole(unit) && (
        <ContentField unit={unit} content={initial.content ?? null} />
      )}
      {kind !== 'SERVICE' && isMass(unit) && (
        <WeightField literWeight={initial.literWeight ?? null} />
      )}
    </>
  );
}

function ContentField({ unit, content }: Pick<Product, 'unit' | 'content'>) {
  const initial = content && toSmallMeasured(content.quantity, content.unit);
  return (
    <div className="grid grid-cols-[1fr_6rem] gap-3">
      <Field
        label={`Quanto vem em cada ${UNITS[unit].one}, se quiser`}
        name="content"
        inputMode="decimal"
        autoComplete="off"
        required={false}
        maxLength={10}
        defaultValue={initial?.quantity ?? ''}
        hint="Uma lata de 300 ml, por exemplo. Assim a ficha técnica pode pedir em ml ou g. Outro tamanho é outro produto."
      />
      <SelectField
        label="Medida"
        name="contentMeasure"
        options={Object.fromEntries(Object.keys(CONTENT_MEASURES).map((label) => [label, label]))}
        defaultValue={initial?.measure ?? 'ml'}
      />
    </div>
  );
}

function WeightField({ literWeight }: { literWeight: string | null }) {
  const number = { inputMode: 'decimal', autoComplete: 'off', required: false } as const;
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1 font-medium">Peso da embalagem, se vier em ml ou litro</legend>
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Volume (ml)"
          name="volume"
          maxLength={10}
          defaultValue={literWeight ? '1000' : ''}
          {...number}
        />
        <Field
          label="Peso (g)"
          name="weight"
          maxLength={10}
          defaultValue={literWeight ? formatQuantity(fromParts(toParts(literWeight) * 1000n)) : ''}
          {...number}
        />
      </div>
      <p className="text-sm">
        Serve para passar de ml para quilo. Por exemplo, 300 ml de leite condensado pesam 395 g. Em
        branco, 1 litro vale 1 kg.
      </p>
    </fieldset>
  );
}
