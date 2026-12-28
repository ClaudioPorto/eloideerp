'use client';

import { useState } from 'react';
import { ChoiceField } from '../../../../../../components/choice-field';
import { Field, text } from '../../../../../../components/form';
import { linkClass } from '../../../../../../components/ui';
import type { ReadInvoice } from '../../../../../../lib/invoice-reader/types';
import { formatReais, parseReais, sumAmounts } from '../../../../../../lib/money';
import { type DraftInstallment, splitInstallments } from '../../../../../../lib/purchase-invoices';
import { typedAmount } from '../../../../../../lib/quote';
import type { InvoiceData } from '../../../../../../lib/sales-client';
import { CardFields, type Origin, ORIGINS } from '../../add-movement';
import { AccountPicker, CategoryPicker } from '../../picker';
import { type PurchaseOptions, readPurchase } from '../../purchase-fields';

const MAX_INSTALLMENTS = 60;

interface InvoicePaymentProps extends PurchaseOptions {
  companyId: string;
  today: string;
  issueDate: string;
  /** `null` enquanto não dá para entender o que foi digitado. */
  total: string | null;
  read: ReadInvoice;
}

/** Categoria e forma de pagamento, já com o que a nota diz. */
export function InvoicePayment({
  companyId,
  accounts,
  cards,
  categories,
  today,
  issueDate,
  total,
  read,
}: InvoicePaymentProps) {
  const [origin, setOrigin] = useState<Origin>(
    read.installments.length > 0
      ? 'later'
      : (read.paidWith ?? (accounts.some(({ kind }) => kind !== 'CASH') ? 'bank' : 'cash')),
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
            key={issueDate}
            label="Pago em"
            name="competenceDate"
            type="date"
            autoComplete="off"
            defaultValue={issueDate}
            max={today}
          />
        </>
      )}
      {origin === 'card' && (
        <CardFields
          key={issueDate}
          companyId={companyId}
          cards={cards}
          today={issueDate}
          canRepeat={false}
        />
      )}
      {origin === 'later' && <Schedule total={total} read={read} />}
    </>
  );
}

/** Em quantas vezes, com o vencimento e o valor de cada parcela. */
function Schedule({ total, read }: Pick<InvoicePaymentProps, 'total' | 'read'>) {
  const [count, setCount] = useState(String(read.installments.length || 1));
  const [firstDueDate, setFirstDueDate] = useState(read.installments[0]?.dueDate ?? '');
  // As da nota ou as que a pessoa mudou. Sem elas, o total é dividido por igual.
  const [chosen, setChosen] = useState<DraftInstallment[] | null>(
    read.installments.length > 0
      ? read.installments.map(({ dueDate, amount }) => ({ dueDate, amount: typedAmount(amount) }))
      : null,
  );
  const parts = Math.min(Math.max(Number(count) || 1, 1), MAX_INSTALLMENTS);
  const installments = chosen ?? splitInstallments(total ?? '0.00', parts, firstDueDate);
  const amounts = installments.flatMap(({ amount }) => parseReais(amount) ?? []);
  const sum = amounts.length === installments.length ? sumAmounts(amounts) : null;

  function change(index: number, part: Partial<DraftInstallment>) {
    // O primeiro vencimento leva os outros junto, enquanto a pessoa não mudou nenhum.
    if (index === 0 && !chosen && part.dueDate !== undefined) setFirstDueDate(part.dueDate);
    else {
      setChosen(installments.map((item, other) => (other === index ? { ...item, ...part } : item)));
    }
  }

  return (
    <>
      <Field
        label="Em quantas vezes?"
        name="installments"
        type="number"
        inputMode="numeric"
        autoComplete="off"
        min={1}
        max={MAX_INSTALLMENTS}
        value={count}
        onChange={({ target }) => {
          setCount(target.value);
          setChosen(null);
        }}
      />
      <ol className="flex flex-col gap-3">
        {installments.map(({ dueDate, amount }, index) => {
          const which = installments.length > 1 ? ` da ${index + 1}ª parcela` : '';
          return (
            <li key={index} className="grid gap-3 sm:grid-cols-2">
              <Field
                label={`Vencimento${which}`}
                name="dueDate"
                type="date"
                autoComplete="off"
                value={dueDate}
                onChange={({ target }) => change(index, { dueDate: target.value })}
              />
              <Field
                label={`Valor${which} (R$)`}
                name="installmentAmount"
                inputMode="decimal"
                autoComplete="off"
                maxLength={24}
                value={amount}
                onChange={({ target }) => change(index, { amount: target.value })}
              />
            </li>
          );
        })}
      </ol>
      <div role="status" className="empty:hidden">
        {total && sum !== total && (
          <p className="rounded-xl bg-alerta-claro px-4 py-2 font-medium">
            {sum ? `As parcelas somam ${formatReais(sum)}` : 'Falta o valor de uma parcela'}, e a
            nota é de {formatReais(total)}.{' '}
            <button
              type="button"
              onClick={() => setChosen(null)}
              className={`${linkClass} min-h-6`}
            >
              Dividir por igual
            </button>
          </p>
        )}
      </div>
    </>
  );
}

/** O que a pessoa escolheu em `InvoicePayment`. */
export function readInvoicePayment(
  data: FormData,
  issueDate: string,
): Omit<NonNullable<InvoiceData['expense']>, 'id' | 'amount'> {
  if ((text(data, 'origin') as Origin) !== 'later') return readPurchase(data);
  const amounts = data.getAll('installmentAmount');
  return {
    categoryId: text(data, 'categoryId'),
    purchaseDate: issueDate,
    payment: {
      when: 'SCHEDULE',
      installments: data.getAll('dueDate').map((dueDate, index) => ({
        dueDate: String(dueDate),
        // O que não dá para entender segue como está, e a API explica.
        amount: parseReais(String(amounts[index])) ?? String(amounts[index]),
      })),
    },
  };
}
