'use client';

import { useState } from 'react';
import { Checkbox } from '../../../components/checkbox';
import { Field, SelectField, text } from '../../../components/form';
import type { ActionResult } from '../../../lib/api-client';
import { createCategory } from '../../../lib/financial-client';
import { classifyCategory } from '../../../lib/fiscal-client';
import type {
  Category,
  CategoryKind,
  RevenueActivity,
  RevenueCategory,
} from '../../../lib/session';
import type { CategorySuggestion } from '../../../lib/setup';
import { ACTIVITIES } from '../(erp)/fiscal/activities';
import { AddRowButton } from './row-list';
import {
  type FilledRow,
  problem,
  StepForm,
  type StepProps,
  useExtraRows,
  useRows,
} from './step-form';

interface CategoriesStepProps extends StepProps {
  /** Só as ativas. */
  categories: Category[];
  suggestions: CategorySuggestion[];
  /** Receitas que já existem e ainda não dizem como contam no limite do MEI. */
  unclassified: RevenueCategory[];
  /** Sem o módulo fiscal, não pergunta como a receita conta. */
  hasFiscal: boolean;
  year: number;
}

const KINDS: { kind: CategoryKind; title: string; add: string }[] = [
  { kind: 'INCOME', title: 'De onde vem o dinheiro', add: 'Adicionar outra receita' },
  { kind: 'EXPENSE', title: 'Com o que você gasta', add: 'Adicionar outra despesa' },
];

export function CategoriesStep(props: CategoriesStepProps) {
  const { companyId, next, categories, suggestions, unclassified, hasFiscal, year } = props;
  const { saved, saveRows } = useRows();
  const [off, setOff] = useState<string[]>([]);
  const income = useExtraRows('receita');
  const expense = useExtraRows('despesa');
  const extras = { INCOME: income, EXPENSE: expense };
  const visible = (key: string) => !saved.includes(key);

  async function submit(data: FormData): Promise<ActionResult> {
    const rows: FilledRow[] = [];
    const kinds = new Set(categories.map(({ kind }) => kind));
    const classify = (id: string, key: string) =>
      classifyCategory(companyId, id, { fromYear: year, activity: text(data, `activity-${key}`) });
    for (const { id, name } of unclassified) {
      rows.push({ key: id, name, send: () => classify(id, id) });
    }
    for (const { kind } of KINDS) {
      const chosen = [
        ...suggestions
          .filter((item) => item.kind === kind && visible(item.name) && !off.includes(item.name))
          .map(({ name }) => ({ key: name, name })),
        ...extras[kind].keys
          .filter(visible)
          .map((key) => ({ key, name: text(data, `name-${key}`).trim() })),
      ].filter(({ name }) => name);
      if (chosen.length > 0) kinds.add(kind);
      for (const { key, name } of chosen) {
        rows.push({
          ...{ key, name },
          send: async (id) => {
            const created = await createCategory(companyId, { id, name, kind, parentId: null });
            return created.ok && kind === 'INCOME' && hasFiscal ? classify(id, key) : created;
          },
        });
      }
    }
    if (!kinds.has('INCOME')) return problem('Escolha ou escreva pelo menos uma receita.');
    if (!kinds.has('EXPENSE')) return problem('Escolha ou escreva pelo menos uma despesa.');
    return saveRows(rows);
  }

  return (
    <StepForm next={next} submit={submit}>
      {KINDS.map(({ kind, title, add }) => (
        <fieldset key={kind} className="flex min-w-0 flex-col gap-2">
          <legend className="mb-1 text-lg font-semibold">{title}</legend>
          {kind === 'INCOME' &&
            unclassified
              .filter(({ id }) => visible(id))
              .map(({ id, name }) => (
                <ActivityField key={id} rowKey={id} name={name} activity={null} />
              ))}
          {suggestions
            .filter((item) => item.kind === kind && visible(item.name))
            .map(({ name, activity }) => {
              const isOn = !off.includes(name);
              return (
                <div key={name} className="flex flex-col gap-2">
                  <Checkbox
                    checked={isOn}
                    onChange={(checked) =>
                      setOff(checked ? off.filter((item) => item !== name) : [...off, name])
                    }
                  >
                    {name}
                  </Checkbox>
                  {isOn && kind === 'INCOME' && hasFiscal && (
                    <ActivityField rowKey={name} name={name} activity={activity} />
                  )}
                </div>
              );
            })}
          {extras[kind].keys.filter(visible).map((key, index) => (
            <div key={key} className="flex flex-col gap-2">
              <Field
                label={
                  kind === 'INCOME' ? `Outra receita ${index + 1}` : `Outra despesa ${index + 1}`
                }
                name={`name-${key}`}
                autoComplete="off"
                required={false}
                maxLength={60}
              />
              {kind === 'INCOME' && hasFiscal && (
                <ActivityField rowKey={key} name="esta receita" activity="SERVICE" />
              )}
            </div>
          ))}
          <AddRowButton onClick={extras[kind].addRow}>{add}</AddRowButton>
        </fieldset>
      ))}
    </StepForm>
  );
}

interface ActivityFieldProps {
  rowKey: string;
  name: string;
  activity: RevenueActivity | null;
}

const ActivityField = ({ rowKey, name, activity }: ActivityFieldProps) => (
  <SelectField
    label={`No limite do MEI, ${name} conta como`}
    name={`activity-${rowKey}`}
    defaultValue={activity ?? ''}
    options={{ ...(activity ? {} : { '': 'Escolha' }), ...ACTIVITIES }}
    hint="Serve para acompanhar o limite do ano. Dá para mudar em Fiscal."
  />
);
