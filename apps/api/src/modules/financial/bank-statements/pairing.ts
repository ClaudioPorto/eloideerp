import { daysBetween } from '../../../shared/time/civil-date.ts';

/** O que os dois lados têm em comum. `amount` tem sinal: positivo entra na conta. */
export interface Movement {
  id: string;
  date: string;
  /** Como na API: "-1234.56". */
  amount: string;
}

/** O banco pode mostrar o movimento alguns dias antes ou depois: fim de semana, boleto. */
const SUGGESTION_DAYS = 5;

/** Mais longe que isto, a pessoa dificilmente está falando do mesmo pagamento. */
export const CANDIDATE_DAYS = 60;
const MAX_CANDIDATES = 10;

const distance = (a: string, b: string) => Math.abs(daysBetween(a, b));

/** Agrupa pelo valor, para não comparar cada linha com todos os registros. */
function byAmount<Item extends Movement>(items: Item[]): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const group = groups.get(item.amount);
    if (group) group.push(item);
    else groups.set(item.amount, [item]);
  }
  return groups;
}

/** Para cada linha, os de mesmo valor, do dia mais próximo ao mais distante. */
export function findCandidates<Item extends Movement>(items: Item[]): (line: Movement) => Item[] {
  const groups = byAmount(items);
  return ({ amount, date }) =>
    (groups.get(amount) ?? [])
      .filter((item) => distance(item.date, date) <= CANDIDATE_DAYS)
      .sort((a, b) => distance(a.date, date) - distance(b.date, date))
      .slice(0, MAX_CANDIDATES);
}

/**
 * Sugere um registro para cada linha, sem usar o mesmo em duas. As datas mais próximas escolhem
 * primeiro. O resultado vai do `id` da linha ao do registro.
 */
export function suggestPairs(lines: Movement[], records: Movement[]): Map<string, string> {
  const groups = byAmount(records);
  const pairs = lines
    .flatMap((line) =>
      (groups.get(line.amount) ?? []).map((record) => ({
        lineId: line.id,
        recordId: record.id,
        days: distance(line.date, record.date),
      })),
    )
    .filter(({ days }) => days <= SUGGESTION_DAYS)
    .sort((a, b) => a.days - b.days);
  const suggested = new Map<string, string>();
  const used = new Set<string>();
  for (const { lineId, recordId } of pairs) {
    if (suggested.has(lineId) || used.has(recordId)) continue;
    suggested.set(lineId, recordId);
    used.add(recordId);
  }
  return suggested;
}
