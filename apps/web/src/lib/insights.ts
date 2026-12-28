import { formatReais, subtractAmounts } from './money';
import { resultItems } from './result';
import type { Result } from './session';
import { shareOf } from './table';
import { trendOf } from './trend';

/** Uma frase sobre os números da tela. */
export interface Insight {
  tone: 'good' | 'warning' | 'info';
  text: string;
}

/** Quanto uma despesa precisa crescer, em reais, para merecer uma frase. */
const MIN_GROWTH = 1;

/** O que o resultado de um período diz, comparado com o anterior. */
export function resultInsights(
  now: Pick<Result, 'income' | 'expense' | 'result' | 'categories' | 'adjustments'>,
  before: Result | null,
  previousText: string,
): Insight[] {
  const { income, expense, result } = now;
  if (Number(income) === 0 && Number(expense) === 0) return [];
  const insights: Insight[] = [];
  if (Number(result) < 0) {
    insights.push({
      tone: 'warning',
      text: `As despesas passaram das receitas em ${formatReais(result.replace('-', ''))}.`,
    });
  } else if (Number(income) > 0) {
    insights.push({
      tone: 'good',
      text: `Sobraram ${formatReais(result)}: ${shareOf(Number(result), Number(income))} das receitas.`,
    });
  }
  const growth = trendOf(income, before?.income);
  if (growth && growth.direction !== 'same') {
    insights.push({
      tone: growth.isGood ? 'good' : 'warning',
      text: `As receitas ${growth.isGood ? 'cresceram' : 'caíram'} ${growth.text.slice(1)} em comparação com ${previousText}.`,
    });
  }
  const expenses = resultItems(now, 'EXPENSE').filter(({ amount }) => Number(amount) > 0);
  const [largest] = expenses;
  if (largest && expenses.length > 1) {
    insights.push({
      tone: 'info',
      text: `O maior gasto é ${largest.name}: ${shareOf(Number(largest.amount), Number(expense))} das despesas.`,
    });
  }
  if (before && Number(before.expense) > 0) {
    const previous = new Map(resultItems(before, 'EXPENSE').map(({ id, amount }) => [id, amount]));
    const [grown] = expenses
      .map(({ id, name, amount }) => ({
        name,
        more: subtractAmounts(amount, previous.get(id) ?? '0.00'),
      }))
      .filter(({ more }) => Number(more) >= MIN_GROWTH)
      .sort((a, b) => Number(b.more) - Number(a.more));
    if (grown) {
      insights.push({
        tone: 'warning',
        text: `${grown.name} foi a despesa que mais cresceu: ${formatReais(grown.more)} a mais.`,
      });
    }
  }
  return insights;
}
