// Interface pública do módulo. Outros módulos só podem importar deste arquivo.
export { CommercialModule } from './commercial.module.ts';
export { ProductsService } from './products/products.service.ts';
export { QUANTITY_API, quantitySchema } from './quantity.ts';
export { lineTotal, type QuoteLine, quoteTotal } from './quotes/quote-total.ts';
export { QuotesService } from './quotes/quotes.service.ts';
