import { formatReais, toCents } from '../lib/money';

/** Lucro em uma lista. Prejuízo vem escrito e em vermelho, sem depender só da cor nem do sinal. */
export const ProfitAmount = ({ value }: { value: string }) =>
  toCents(value) < 0n ? (
    <span className="font-semibold text-acao">Prejuízo de {formatReais(value.slice(1))}</span>
  ) : (
    formatReais(value)
  );
