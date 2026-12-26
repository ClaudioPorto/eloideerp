import { Chip } from '../../../../components/icon-tile';
import type { Quote } from '../../../../lib/session';

/** Situação do orçamento. Vencido continua podendo ser aprovado. */
export function QuoteStatus({ quote, today }: { quote: Quote; today: string }) {
  if (quote.status === 'APPROVED')
    return (
      <Chip dot tone="success">
        Aprovado
      </Chip>
    );
  if (quote.status === 'DECLINED')
    return (
      <Chip dot tone="neutral">
        Recusado
      </Chip>
    );
  return quote.validUntil && quote.validUntil < today ? (
    <Chip dot tone="warning">
      Validade vencida
    </Chip>
  ) : (
    <Chip dot tone="warning">
      Esperando resposta
    </Chip>
  );
}
