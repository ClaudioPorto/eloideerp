import { Package } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Area } from '../../../../../../components/area';
import { PageHeader } from '../../../../../../components/page-header';
import { cardClass, cardTitleClass, linkClass } from '../../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../../lib/dates';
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
} from '../../../../../../lib/stock';
import { findProduct } from '../find-product';
import { Produce, UndoProduction } from './production';
import { OldUnitNotice } from '../old-unit';
import { RecipeEditor } from './recipe-editor';
import { Suppliers } from './suppliers';
import { UpdateStock } from './update-stock';

// Título fixo: um que dependesse do produto sumiria por um instante a cada atualização da tela.
export const metadata: Metadata = { title: 'Estoque e receita' };

export default async function ProductPage({ params }: PageProps<'/vendas/produtos/[id]'>) {
  const found = await findProduct((await params).id);
  if (!found) return <Area capability="FINANCIAL">{() => null}</Area>;
  const { company, product, products } = found;
  if (product.kind === 'SERVICE') redirect('/vendas/produtos');
  const [movements, contacts] = await Promise.all([
    getStockMovements(company.id, product.id),
    getContacts(company.id),
  ]);
  return (
    <>
      <PageHeader
        icon={Package}
        title={product.name}
        parent={{ href: '/vendas/produtos', label: 'Produtos e estoque' }}
      />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Stock company={company} product={product} />
        <Recipe company={company} product={product} products={products} />
        {!product.recipe && (
          <Suppliers companyId={company.id} product={product} contacts={contacts} />
        )}
      </div>
      <History companyId={company.id} product={product} movements={movements} />
    </>
  );
}

interface SectionProps {
  company: Company;
  product: Product;
}

function Stock({ company, product }: SectionProps) {
  const { stock, unit, minStock, onOrder } = product;
  const alert = stockAlert(product);
  return (
    <section
      aria-labelledby="estoque"
      className={`${cardClass} flex min-w-0 flex-col items-start gap-3`}
    >
      <h2 id="estoque" className={cardTitleClass}>
        Estoque
      </h2>
      {stock === null ? (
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
      {minStock !== null && (
        <p className="text-sm">Aviso quando chegar a {formatStock(minStock, unit)}.</p>
      )}
      {!isZero(onOrder) && (
        <p>
          <Link href="/vendas/compras" className={linkClass}>
            {formatStock(onOrder, unit)} a caminho
          </Link>
        </p>
      )}
      <OldUnitNotice product={product} />
      <UpdateStock companyId={company.id} product={product} />
    </section>
  );
}

function Recipe({ company, product, products }: SectionProps & { products: Product[] }) {
  const { recipe, unit } = product;
  return (
    <section
      aria-labelledby="receita"
      className={`${cardClass} flex min-w-0 flex-col items-start gap-3`}
    >
      <h2 id="receita" className={cardTitleClass}>
        Ficha técnica
      </h2>
      {recipe ? (
        <>
          <p>
            Para fazer <strong>{formatStock(recipe.yield, unit)}</strong>, você usa:
          </p>
          <Ingredients recipe={recipe} quantity={recipe.yield} products={products} />
          <Produce companyId={company.id} product={product} products={products} />
        </>
      ) : (
        <p>
          Se você faz este item, diga o que ele leva e quanto. Assim o sistema baixa os ingredientes
          e avisa o que falta comprar.
        </p>
      )}
      <RecipeEditor companyId={company.id} product={product} products={products} />
    </section>
  );
}

interface IngredientsProps {
  recipe: NonNullable<Product['recipe']>;
  quantity: string;
  products: Product[];
}

/** O que a receita leva e, dentro de cada item que também é feito, o que ele leva. */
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

/** Venda ou compra que mexeu no estoque. */
function originOf({ quote, purchaseOrder }: StockMovement) {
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
