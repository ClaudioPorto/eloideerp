'use client';

import { useState } from 'react';
import { ChoiceField } from '../../../../components/choice-field';
import { Field, text } from '../../../../components/form';
import type { PurchaseExpense } from '../../../../lib/sales-client';
import type { Account, Card, Category } from '../../../../lib/session';
import { CardFields, LaterFields, type Origin, ORIGINS } from './add-movement';
import { AccountPicker, CategoryPicker } from './picker';

export interface PurchaseOptions {
  /** Só os ativos. */
  accounts: Account[];
  cards: Card[];
  categories: Category[];
}

/** Categoria, de onde sai o dinheiro e a data de uma compra registrada em outra tela. */
export function PurchaseFields({
  companyId,
  accounts,
  cards,
  categories,
  today,
  event = 'compra',
}: PurchaseOptions & {
  companyId: string;
  today: string;
  /** O que está sendo pago, para o nome da data. */
  event?: string;
}) {
  const [origin, setOrigin] = useState<Origin>(
    accounts.some(({ kind }) => kind !== 'CASH') ? 'bank' : 'cash',
  );
  return (
    <>
      <CategoryPicker companyId={companyId} kind="EXPENSE" categories={categories} />
      <ChoiceField
        label={ORIGINS.EXPENSE.question}
        name="origin"
        choices={ORIGINS.EXPENSE.choices}
        value={origin}
        onChange={setOrigin}
      />
      {(origin === 'cash' || origin === 'bank') && (
        <>
          <AccountPicker
            companyId={companyId}
            label={origin === 'cash' ? 'Qual caixa?' : 'Qual banco?'}
            place={origin}
            accounts={accounts}
            today={today}
          />
          <Field
            label="Data"
            name="competenceDate"
            type="date"
            autoComplete="off"
            defaultValue={today}
            max={today}
          />
        </>
      )}
      {origin === 'card' && (
        <CardFields companyId={companyId} cards={cards} today={today} canRepeat={false} />
      )}
      {origin === 'later' && <LaterFields event={event} today={today} canRepeat={false} />}
    </>
  );
}

/** O que a pessoa escolheu em `PurchaseFields`. */
export function readPurchase(data: FormData): Omit<PurchaseExpense, 'id' | 'amount'> {
  const origin = text(data, 'origin') as Origin;
  return {
    categoryId: text(data, 'categoryId'),
    purchaseDate: text(data, 'competenceDate'),
    payment:
      origin === 'cash' || origin === 'bank'
        ? { when: 'NOW', accountId: text(data, 'accountId') }
        : {
            when: 'LATER',
            dueDate: text(data, 'dueDate'),
            installments: Number(text(data, 'installments')),
            cardId: origin === 'card' ? text(data, 'cardId') : null,
          },
  };
}
