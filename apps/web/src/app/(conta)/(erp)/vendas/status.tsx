import { Chip } from '../../../../components/icon-tile';
import type { Quote } from '../../../../lib/session';

/** Situação do orçamento. Vencido continua podendo ser aprovado. */
export function QuoteStatus({ quote, today }: { quote: Quote; today: string }) {
  if (quote.status === 'APPROVED') return <Chip tone="success">Aprovado</Chip>;
  if (quote.status === 'DECLINED') return <Chip tone="neutral">Recusado</Chip>;
  return quote.validUntil && quote.validUntil < today ? (
    <Chip tone="warning">Validade vencida</Chip>
  ) : (
    <Chip tone="warning">Esperando resposta</Chip>
  );
}
