import { Package } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../../components/area';
import { PageHeader } from '../../../../../../components/page-header';
import { cardClass, cardTitleClass, linkClass } from '../../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../../lib/dates';
import { formatQuantity } from '../../../../../../lib/quote';
import {
  type Company,
  getContacts,
  getStockMovements,
  type Product,
  type StockMovement,
} from '../../../../../../lib/session';
import {
  alertText,
  formatRecipe,
  formatStock,
  isZero,
  recipeNeeds,
  stockAlert,
  usersOf,
} from '../../../../../../lib/stock';
import { UNITS } from '../../../../../../lib/units';
import { formatUnitCost, isTrip, profitOf } from '../../../../../../lib/vehicles';
import { findProduct } from '../find-product';
import { EditProduct } from '../product-forms';
import { Produce, UndoProduction } from './production';
import { RecipeEditor } from './recipe-editor';
import { Forecast } from './forecast';
import { Suppliers } from './suppliers';
import { UpdateStock } from './update-stock';

// Título fixo: um que dependesse do produto sumiria por um instante a cada atualização da tela.
export const metadata: Metadata = { title: 'Estoque e ficha técnica' };

export default async function ProductPage({ params }: PageProps<'/vendas/produtos/[id]'>) {
  const found = await findProduct((await params).id);
  if (!found) return <Area capability="FINANCIAL">{() => null}</Area>;
  const { company, product, products } = found;
  const isProduct = product.kind === 'PRODUCT';
  const users = usersOf(products, product.id);
  const [movements, contacts] = await Promise.all([
    getStockMovements(company.id, product.id),
    getContacts(company.id),
  ]);
  return (
    <>
      <PageHeader
        icon={Package}
        title={product.name}
        parent={{ href: '/vendas/produtos', label: 'Produtos e serviços' }}
      />
      <EditProduct companyId={company.id} product={product} />
      {users.length > 0 && <Users users={users} />}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Cost product={product} />
        {isProduct && <Stock company={company} product={product} />}
        {isProduct && product.tracksStock && <Forecast product={product} />}
        <Recipe company={company} product={product} products={products} />
        {isProduct && !product.recipe && (
          <Suppliers companyId={company.id} product={product} contacts={contacts} />
        )}
      </div>
      <History companyId={company.id} product={product} movements={movements} />
    </>
  );
}

/** Em quais fichas técnicas este item entra. */
function Users({ users }: { users: Product[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4">
      <p>É insumo de:</p>
      <ul className="flex flex-wrap gap-x-4">
        {users.map(({ id, name }) => (
          <li key={id} className="wrap-anywhere">
            <Link
              href={`/vendas/produtos/${id}`}
              className={`${linkClass} inline-flex min-h-11 items-center`}
            >
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface SectionProps {
  company: Company;
  product: Product;
}

/** Quanto custa e quanto sobra em cada unidade. Só para a empresa. */
function Cost({ product }: { product: Product }) {
  const { costing, unit, price, forSale, recipe } = product;
  const per = unit === 'UNIT' ? '' : ` por ${UNITS[unit].label}`;
  const sold = forSale ? price : null;
  return (
    <section aria-labelledby="custo" className={`${cardClass} flex min-w-0 flex-col gap-3`}>
      <h2 id="custo" className={cardTitleClass}>
        Custo e lucro
      </h2>
      {costing.unit === null ? (
        <p>
          {recipe
            ? 'Falta o custo de algum item da ficha técnica. Informe-o no cadastro dele ou no preço do fornecedor.'
            : 'Informe quanto custa para você no cadastro, ou o preço do fornecedor principal.'}
        </p>
      ) : (
        <dl className="flex flex-col divide-y divide-areia">
          <CostRow label={`Custo${per}`} value={costing.unit} />
          {sold !== null && (
            <>
              <CostRow label={`Preço${per}`} value={sold} />
              <CostRow label={`Sobra${per}`} value={profitOf(sold, costing.unit)} strong />
            </>
          )}
        </dl>
      )}
      {isTrip(product) && (
        <p>
          Nas viagens, vale o custo por km do veículo escolhido.{' '}
          <Link href="/vendas/veiculos" className={linkClass}>
            Ver os veículos
          </Link>
        </p>
      )}
    </section>
  );
}

function CostRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt>{label}</dt>
      <dd className={strong ? 'text-lg font-bold' : 'font-medium'}>{formatUnitCost(value)}</dd>
    </div>
  );
}

function Stock({ company, product }: SectionProps) {
  const { stock, unit, onOrder, tracksStock } = product;
  const alert = stockAlert(product);
  return (
    <section
      aria-labelledby="estoque"
      className={`${cardClass} flex min-w-0 flex-col items-start gap-3`}
    >
      <h2 id="estoque" className={cardTitleClass}>
        Estoque
      </h2>
      {!tracksStock ? (
        <p>Você escolheu não controlar o estoque deste item. Para mudar, edite o cadastro.</p>
      ) : stock === null ? (
        <p>
          Você ainda não informou quanto tem. Sem isso, este item não entra nos avisos de falta.
        </p>
      ) : (
        <p className="text-3xl font-bold">{formatStock(stock, unit)}</p>
      )}
      {alert && (
        <p className="rounded-xl bg-alerta-claro px-4 py-2 font-medium">
          {alertText(alert, product)}
        </p>
      )}
      {!isZero(onOrder) && (
        <p>
          <Link href="/vendas/compras" className={linkClass}>
            {formatStock(onOrder, unit)} a caminho
          </Link>
        </p>
      )}
      {tracksStock && <UpdateStock companyId={company.id} product={product} />}
    </section>
  );
}

function Recipe({ company, product, products }: SectionProps & { products: Product[] }) {
  const { recipe, unit, kind } = product;
  const isService = kind === 'SERVICE';
  return (
    <section
      aria-labelledby="ficha"
      className={`${cardClass} flex min-w-0 flex-col items-start gap-3`}
    >
      <h2 id="ficha" className={cardTitleClass}>
        Ficha técnica
      </h2>
      {recipe ? (
        <>
          <p>
            {isService && unit === 'UNIT' ? (
              forServices(recipe.yield)
            ) : isService ? (
              <>
                Para <strong>{formatStock(recipe.yield, unit)}</strong>
              </>
            ) : (
              <>
                Para fazer <strong>{formatStock(recipe.yield, unit)}</strong>
              </>
            )}
            , você usa:
          </p>
          <Ingredients recipe={recipe} quantity={recipe.yield} products={products} />
          {isService ? (
            <p className="text-sm">Quando você vende, isto sai do estoque.</p>
          ) : (
            product.tracksStock && (
              <Produce companyId={company.id} product={product} products={products} />
            )
          )}
        </>
      ) : (
        <p>
          {isService ? 'Se este serviço gasta algo' : 'Se você faz este item'}, diga o que ele leva
          e quanto. Assim o sistema baixa os insumos e avisa o que falta comprar.
        </p>
      )}
      <RecipeEditor companyId={company.id} product={product} products={products} />
    </section>
  );
}

const forServices = (quantity: string) =>
  quantity === '1' ? 'Para cada serviço' : `Para ${formatQuantity(quantity)} serviços`;

interface IngredientsProps {
  recipe: NonNullable<Product['recipe']>;
  quantity: string;
  products: Product[];
}

/** O que a ficha leva e, dentro de cada item que também é feito, o que ele leva. */
function Ingredients({ recipe, quantity, products }: IngredientsProps) {
  return (
    <ul className="flex w-full flex-col divide-y divide-areia">
      {recipeNeeds(recipe, quantity).map((need) => {
        const product = products.find(({ id }) => id === need.productId);
        if (!product) return null;
        return (
          <li key={product.id} className="py-1">
            <div className="flex flex-wrap items-center justify-between gap-x-4 wrap-anywhere">
              <Link
                href={`/vendas/produtos/${product.id}`}
                className={`${linkClass} inline-flex min-h-11 items-center`}
              >
                {product.name}
              </Link>
              <span className="font-medium">{formatRecipe(need.quantity, product)}</span>
            </div>
            {product.recipe && (
              <div className="border-l-2 border-areia pl-4">
                <Ingredients recipe={product.recipe} quantity={need.quantity} products={products} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

interface HistoryProps {
  companyId: string;
  product: Product;
  movements: StockMovement[];
}

function History({ companyId, product, movements }: HistoryProps) {
  if (movements.length === 0) return null;
  return (
    <section aria-labelledby="historico" className="flex flex-col gap-3">
      <h2 id="historico" className="text-xl font-semibold">
        O que entrou e saiu
      </h2>
      <ul className={`${cardClass} flex flex-col divide-y divide-areia`}>
        {movements.map((movement) => {
          const { id, quantity, note, production, createdAt } = movement;
          const origin = originOf(movement);
          const made = production?.productId === product.id && !quantity.startsWith('-');
          return (
            <li
              key={id}
              className="flex justify-between gap-4 py-3 wrap-anywhere first:pt-0 last:pb-0"
            >
              <div>
                <p>
                  {origin ? (
                    <Link href={origin.href} className={linkClass}>
                      {origin.label}
                    </Link>
                  ) : (
                    describe(movement, product)
                  )}
                </p>
                <p className="text-sm">
                  {formatDate(todayInBrazil(new Date(createdAt)))}
                  {note && `, ${note}`}
                </p>
                {production && made && !production.reversed && (
                  <UndoProduction
                    companyId={companyId}
                    productId={product.id}
                    productionId={production.id}
                    quantity={formatStock(production.quantity, product.unit)}
                  />
                )}
              </div>
              <p className="shrink-0 font-medium">
                {quantity.startsWith('-') || quantity === '0' ? '' : '+'}
                {formatStock(quantity, product.unit)}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Venda, compra ou troca que mexeu no estoque. */
function originOf({ quote, purchaseOrder, purchaseInvoice, vehicle, quantity }: StockMovement) {
  if (purchaseInvoice) {
    const what = quantity.startsWith('-') ? 'Importação desfeita: nota' : 'Chegou na nota';
    return {
      href: `/financeiro/notas/${purchaseInvoice.id}`,
      label: `${what} ${purchaseInvoice.number ?? 'sem número'}`,
    };
  }
  if (vehicle) {
    const what = quantity.startsWith('-') ? 'Posto em' : 'Devolvido: a troca foi desfeita em';
    return { href: `/vendas/veiculos/${vehicle.id}`, label: `${what} ${vehicle.name}` };
  }
  if (quote) return { href: `/vendas/${quote.id}`, label: `Venda do orçamento ${quote.number}` };
  return (
    purchaseOrder && {
      href: `/vendas/compras/${purchaseOrder.id}`,
      label: `Chegou do pedido de compra ${purchaseOrder.number}`,
    }
  );
}

function describe({ kind, quantity, counted, production }: StockMovement, product: Product) {
  if (production) {
    const out = quantity.startsWith('-');
    if (production.productId === product.id) {
      if (out) return 'Produção desfeita';
      return production.reversed ? 'Produzido (desfeito depois)' : 'Produzido';
    }
    return out
      ? `Usado para fazer ${production.productName}`
      : `Devolvido: ${production.productName} não foi feito`;
  }
  if (kind === 'COUNT') return `Contagem: tinha ${formatStock(counted ?? '0', product.unit)}`;
  return kind === 'ENTRY' ? 'Chegou' : 'Saiu ou perdeu';
}
