import { getQuote, type Product } from '../../../../../lib/session';
import { type Need, recipeNeeds } from '../../../../../lib/stock';

export type Search = Record<string, string | string[] | undefined>;

interface Demand {
  needs: Need[];
  /** Completa "o que você precisa para". */
  reason: string;
  /** Leva o mesmo pedido para a próxima tela. */
  search: Record<string, string>;
}

const one = (value: Search[string]) => (typeof value === 'string' ? value : '');

/** O que falta para um orçamento ou uma produção, vindo do link da tela em que a falta apareceu. */
export async function readDemand(
  companyId: string,
  products: Product[],
  search: Search,
): Promise<Demand | null> {
  const [quoteId, productId, quantity] = [
    one(search.orcamento),
    one(search.produzir),
    one(search.quantidade),
  ];
  if (quoteId) {
    const quote = await getQuote(companyId, quoteId);
    if (quote?.status !== 'OPEN') return null;
    const needs: Need[] = quote.items.flatMap(({ productId, quantity }) =>
      productId ? [{ productId, quantity }] : [],
    );
    return { needs, reason: `o orçamento ${quote.number}`, search: { orcamento: quoteId } };
  }
  const product = products.find(({ id }) => id === productId);
  if (!product?.recipe || !/^\d{1,6}(\.\d{1,3})?$/.test(quantity)) return null;
  return {
    needs: recipeNeeds(product.recipe, quantity),
    reason: `fazer ${product.name}`,
    search: { produzir: productId, quantidade: quantity },
  };
}
