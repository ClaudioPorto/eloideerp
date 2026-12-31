'use client';

import { Field, SelectField, text } from '../../../components/form';
import type { ActionResult } from '../../../lib/api-client';
import { parseReais } from '../../../lib/money';
import type { Category } from '../../../lib/session';
import { type BillSuggestion, expenseCategoryFor, nextDueDate } from '../../../lib/setup';
import { DayField } from './money-step';
import { useSetupStore } from './setup-store';
import { AddRowButton, Row } from './row-list';
import {
  type FilledRow,
  problem,
  StepForm,
  type StepProps,
  useExtraRows,
  useRows,
} from './step-form';

interface BillsStepProps extends StepProps {
  suggestions: BillSuggestion[];
  /** Só as ativas. */
  categories: Category[];
  today: string;
}

export function BillsStep(props: BillsStepProps) {
  const store = useSetupStore();
  const { next, suggestions, categories, today } = props;
  const { saved, saveRows } = useRows();
  const extra = useExtraRows('outra');
  const extraKeys = extra.keys.filter((key) => !saved.includes(key));
  const shown = suggestions.filter(({ name }) => !saved.includes(name));
  const expenses = Object.fromEntries(
    categories.filter(({ kind }) => kind === 'EXPENSE').map(({ id, name }) => [id, name]),
  );
  const hasCategory = Object.keys(expenses).length > 0;

  async function submit(data: FormData): Promise<ActionResult> {
    const rows: FilledRow[] = [];
    for (const key of hasCategory ? [...shown.map(({ name }) => name), ...extraKeys] : []) {
      const row = readBill(data, key, today);
      if (typeof row === 'string') return problem(row);
      if (row) {
        rows.push({
          ...{ key, name: row.description },
          send: (id) => store.createRecurring({ id, ...row }),
        });
      }
    }
    return saveRows(rows);
  }

  return (
    <StepForm next={next} submit={submit} skip="Pular esta etapa">
      {hasCategory ? (
        <>
          <p>
            Preencha só as que você paga todo mês. O sistema cria uma conta a pagar em cada mês e
            avisa do vencimento.
          </p>
          {shown.map(({ name, category }) => {
            const { id, name: categoryName } = expenseCategoryFor(category, categories)!;
            return (
              <Row key={name} title={name}>
                <input type="hidden" name={`name-${name}`} value={name} />
                <input type="hidden" name={`category-${name}`} value={id} />
                <BillFields rowKey={name} />
                <p className="text-sm">Entra em {categoryName}.</p>
              </Row>
            );
          })}
          {extraKeys.map((key, index) => (
            <Row key={key} title={`Outra conta ${index + 1}`}>
              <Field
                label="Que conta é?"
                name={`name-${key}`}
                autoComplete="off"
                required={false}
                maxLength={60}
              />
              <SelectField label="Categoria" name={`category-${key}`} options={expenses} />
              <BillFields rowKey={key} />
            </Row>
          ))}
          <AddRowButton onClick={extra.addRow}>Adicionar outra conta</AddRowButton>
        </>
      ) : (
        <p>Para cadastrar contas, escolha antes as categorias de despesa.</p>
      )}
    </StepForm>
  );
}

const BillFields = ({ rowKey }: { rowKey: string }) => (
  <div className="grid grid-cols-2 items-end gap-3">
    <Field
      label="Valor por mês (R$)"
      name={`amount-${rowKey}`}
      inputMode="decimal"
      autoComplete="off"
      required={false}
      maxLength={24}
    />
    <DayField label="Vence no dia" name={`day-${rowKey}`} />
  </div>
);

/** `null` se a linha ficou sem valor. Em texto, o que a pessoa precisa corrigir. */
function readBill(data: FormData, key: string, today: string) {
  const description = text(data, `name-${key}`).trim();
  const typed = text(data, `amount-${key}`).trim();
  const day = Number(text(data, `day-${key}`));
  if (!typed && !day) {
    return !description || description === key ? null : `${description}: informe o valor.`;
  }
  if (!description) return 'Diga que conta é a que tem valor e está sem nome.';
  const amount = parseReais(typed);
  if (amount === null) return `${description}: informe o valor em reais, como 120,00.`;
  if (!day) return `${description}: informe o dia do vencimento, de 1 a 31.`;
  const dueDate = nextDueDate(today, day);
  return {
    ...{ description, amount, dueDate },
    competenceDate: dueDate,
    categoryId: text(data, `category-${key}`),
    contactId: null,
    cardId: null,
  };
}
