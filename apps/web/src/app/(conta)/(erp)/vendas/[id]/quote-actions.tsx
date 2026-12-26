'use client';

import { CircleCheck, Clock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AddForm } from '../../../../../components/add-form';
import { type Choice, ChoiceField } from '../../../../../components/choice-field';
import { Field, text } from '../../../../../components/form';
import { secondaryButtonClass } from '../../../../../components/ui';
import { approveQuote, declineQuote, reopenQuote } from '../../../../../lib/sales-client';
import type { Account, Category } from '../../../../../lib/session';
import { useRequestId } from '../../../../../lib/use-request-id';
import { EventDate, Installments } from '../../financeiro/add-movement';
import { AccountPicker, CategoryPicker } from '../../financeiro/picker';

type When = 'NOW' | 'LATER';

const WHEN: Choice<When>[] = [
  { value: 'NOW', label: 'Sim, já recebi', icon: CircleCheck },
  { value: 'LATER', label: 'Ainda não', hint: 'A prazo ou parcelado', icon: Clock },
];

interface ApproveQuoteProps {
  companyId: string;
  quoteId: string;
  /** Só as ativas. */
  accounts: Account[];
  categories: Category[];
  today: string;
}

/** Transforma o orçamento em venda. O valor e o cliente já vêm dele. */
export function ApproveQuote({
  companyId,
  quoteId,
  accounts,
  categories,
  today,
}: ApproveQuoteProps) {
  const withRequestId = useRequestId();
  const [when, setWhen] = useState<When>('NOW');
  return (
    <AddForm
      label="Cliente aprovou"
      submitLabel="Registrar venda"
      submit={(data) =>
        withRequestId((id) =>
          approveQuote(companyId, quoteId, {
            id,
            categoryId: text(data, 'categoryId'),
            saleDate: text(data, 'competenceDate'),
            payment:
              when === 'NOW'
                ? { when, accountId: text(data, 'accountId') }
                : {
                    when,
                    dueDate: text(data, 'dueDate'),
                    installments: Number(text(data, 'installments')),
                  },
          }),
        )
      }
    >
      <ChoiceField
        label="Você já recebeu?"
        name="when"
        choices={WHEN}
        value={when}
        onChange={setWhen}
      />
      {when === 'NOW' ? (
        <>
          <AccountPicker
            companyId={companyId}
            label="Onde entrou o dinheiro?"
            accounts={accounts}
            today={today}
          />
          <Field
            key="received"
            label="Data"
            name="competenceDate"
            type="date"
            autoComplete="off"
            defaultValue={today}
            max={today}
          />
        </>
      ) : (
        <>
          <Installments label="Número de parcelas" />
          <Field
            key="due"
            label="Vencimento"
            name="dueDate"
            type="date"
            autoComplete="off"
            hint="Se for parcelado, é o da primeira. As outras vencem uma por mês, no mesmo dia."
          />
          <EventDate event="venda" today={today} />
        </>
      )}
      <CategoryPicker companyId={companyId} kind="INCOME" categories={categories} />
    </AddForm>
  );
}

const ANSWERS = {
  decline: { label: 'Cliente recusou', send: declineQuote },
  reopen: { label: 'Reabrir orçamento', send: reopenQuote },
};

interface AnswerButtonProps {
  companyId: string;
  quoteId: string;
  answer: keyof typeof ANSWERS;
}

/** Recusar não pergunta nada, porque reabrir desfaz. */
export function AnswerButton({ companyId, quoteId, answer }: AnswerButtonProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const { label, send } = ANSWERS[answer];

  async function click() {
    setPending(true);
    setError(undefined);
    const result = await send(companyId, quoteId);
    setPending(false);
    if (result.ok) router.refresh();
    else setError(result.message);
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <button type="button" disabled={pending} onClick={click} className={secondaryButtonClass}>
        {label}
      </button>
      <p role="alert" className="font-medium text-acao empty:hidden">
        {error}
      </p>
    </div>
  );
}
