'use client';

import { Banknote, Clock, CreditCard, Landmark, TrendingDown, TrendingUp } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { AddForm } from '../../../../components/add-form';
import { type Choice, ChoiceField } from '../../../../components/choice-field';
import { Field, SelectField, text } from '../../../../components/form';
import { formatDate } from '../../../../lib/dates';
import {
  createEntry,
  createInstallments,
  createRecurring,
  createTitle,
} from '../../../../lib/financial-client';
import { invoiceChoices } from '../../../../lib/invoices';
import { parseReais } from '../../../../lib/money';
import type { Account, Card, Category, CategoryKind, Contact } from '../../../../lib/session';
import { useRequestId } from '../../../../lib/use-request-id';
import { INVALID_AMOUNT } from './options';
import { AccountPicker, CardPicker, CategoryPicker, ContactPicker } from './picker';

/** De onde o dinheiro saiu ou para onde foi. `later` ainda não foi pago nem recebido. */
export type Origin = 'cash' | 'bank' | 'card' | 'later';

const KINDS: Choice<CategoryKind>[] = [
  { value: 'EXPENSE', label: 'Saída', icon: TrendingDown },
  { value: 'INCOME', label: 'Entrada', icon: TrendingUp },
];

export const ORIGINS: Record<CategoryKind, { question: string; choices: Choice<Origin>[] }> = {
  EXPENSE: {
    question: 'De onde sai o dinheiro?',
    choices: [
      { value: 'cash', label: 'Caixa', hint: 'Dinheiro', icon: Banknote },
      { value: 'bank', label: 'Banco', hint: 'Pix, débito ou transferência', icon: Landmark },
      { value: 'card', label: 'Cartão de crédito', hint: 'Paga na fatura', icon: CreditCard },
      {
        value: 'later',
        label: 'Ainda não paguei',
        hint: 'Boleto, conta fixa ou fiado',
        icon: Clock,
      },
    ],
  },
  INCOME: {
    question: 'Onde entra o dinheiro?',
    choices: [
      { value: 'cash', label: 'Caixa', hint: 'Dinheiro', icon: Banknote },
      { value: 'bank', label: 'Banco', hint: 'Pix, transferência ou depósito', icon: Landmark },
      {
        value: 'later',
        label: 'Ainda não recebi',
        hint: 'Fiado, a prazo ou todo mês',
        icon: Clock,
      },
    ],
  },
};

interface AddMovementProps {
  companyId: string;
  /** Contas, cartões, categorias e cadastros: só os ativos. */
  accounts: Account[];
  cards: Card[];
  categories: Category[];
  contacts: Contact[];
  /** Cliente ou fornecedor já escolhido na tela. */
  contactId?: string | undefined;
  today: string;
  /** Origem marcada ao abrir. Sem ela, o banco ou, se não houver, o caixa. */
  start?: Origin;
}

/** O único formulário de entradas e saídas. A origem diz o que falta perguntar. */
export function AddMovement({
  companyId,
  accounts,
  cards,
  categories,
  contacts,
  contactId,
  today,
  start,
}: AddMovementProps) {
  const router = useRouter();
  const pathname = usePathname();
  const withRequestId = useRequestId();
  const banks = accounts.filter((account) => account.kind !== 'CASH');
  const initial = start ?? (banks.length > 0 ? 'bank' : 'cash');
  const [kind, setKind] = useState<CategoryKind>('EXPENSE');
  const [origin, setOrigin] = useState<Origin>(initial);

  const { question, choices } = ORIGINS[kind];
  const isExpense = kind === 'EXPENSE';
  const event = isExpense ? 'compra' : 'venda';

  async function submit(data: FormData) {
    const amount = parseReais(text(data, 'amount'));
    if (amount === null) return INVALID_AMOUNT;
    const movement = {
      amount,
      categoryId: text(data, 'categoryId'),
      description: text(data, 'description'),
      contactId: text(data, 'contactId') || null,
    };
    const paid = origin === 'cash' || origin === 'bank';
    const result = await withRequestId((id) => {
      if (paid) {
        const paymentDate = text(data, 'paymentDate');
        return createEntry(companyId, {
          ...movement,
          id,
          accountId: text(data, 'accountId'),
          paymentDate,
          competenceDate: text(data, 'competenceDate') || paymentDate,
        });
      }
      const installments = Number(text(data, 'installments'));
      const title = {
        ...movement,
        id,
        competenceDate: text(data, 'competenceDate'),
        dueDate: text(data, 'dueDate'),
        cardId: origin === 'card' ? text(data, 'cardId') : null,
      };
      if (data.has('repeats')) return createRecurring(companyId, title);
      return installments > 1
        ? createInstallments(companyId, { ...title, installments })
        : createTitle(companyId, title);
    });
    // Mostra onde ficou o que acabou de ser registrado.
    const target = paid
      ? '/financeiro'
      : data.has('repeats')
        ? '/financeiro/fixas'
        : origin === 'card'
          ? '/financeiro/cartoes'
          : '/financeiro/titulos';
    if (result.ok && pathname !== target) router.push(target);
    return result;
  }

  return (
    <AddForm
      label="Registrar entrada ou saída"
      submit={async (data) => {
        const result = await submit(data);
        if (result.ok) setOrigin(initial);
        return result;
      }}
    >
      <ChoiceField
        label="O que você vai registrar?"
        name="kind"
        choices={KINDS}
        value={kind}
        onChange={(value) => {
          setKind(value);
          // Não existe entrada no cartão de crédito.
          if (value === 'INCOME' && origin === 'card') setOrigin('bank');
        }}
      />
      <Field label="Valor (R$)" name="amount" autoComplete="off" maxLength={24} />
      <Field label="Descrição" name="description" autoComplete="off" maxLength={140} />
      <CategoryPicker companyId={companyId} kind={kind} categories={categories} />
      <ChoiceField
        label={question}
        name="origin"
        choices={choices}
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
          <PaidFields event={event} today={today} />
        </>
      )}
      {origin === 'card' && <CardFields companyId={companyId} cards={cards} today={today} />}
      {origin === 'later' && <LaterFields event={event} today={today} />}
      <ContactPicker companyId={companyId} kind={kind} contacts={contacts} initial={contactId} />
    </AddForm>
  );
}

interface DateProps {
  event: string;
  today: string;
}

function PaidFields({ event, today }: DateProps) {
  const [other, setOther] = useState(false);
  return (
    <>
      <Field
        label="Data"
        name="paymentDate"
        type="date"
        autoComplete="off"
        defaultValue={today}
        max={today}
      />
      <Checkbox checked={other} onChange={setOther}>
        A {event} foi em outro dia
      </Checkbox>
      {other && <EventDate event={event} today={today} />}
    </>
  );
}

interface CheckboxProps {
  name?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}

export function Checkbox({ name, checked, onChange, children }: CheckboxProps) {
  return (
    <label className="flex min-h-11 items-center gap-3">
      <input
        type="checkbox"
        name={name}
        checked={checked}
        onChange={() => onChange(!checked)}
        className="size-5 accent-acao"
      />
      {children}
    </label>
  );
}

export function EventDate({ event, today }: DateProps) {
  return (
    <Field
      label={`Data da ${event}`}
      name="competenceDate"
      type="date"
      autoComplete="off"
      defaultValue={today}
    />
  );
}

export function Installments({ label }: { label: string }) {
  return (
    <Field
      label={label}
      name="installments"
      type="number"
      inputMode="numeric"
      autoComplete="off"
      min={1}
      max={60}
      defaultValue={1}
      hint="Deixe 1 se não for parcelado."
    />
  );
}

interface CardFieldsProps {
  companyId: string;
  cards: Card[];
  today: string;
  /** Se a compra pode se repetir todo mês. */
  canRepeat?: boolean;
}

export function CardFields({ companyId, cards, today, canRepeat = true }: CardFieldsProps) {
  const [cardId, setCardId] = useState(cards[0]?.id);
  // O cartão que acabou de ser cadastrado: os dias dele já calculam a fatura.
  const [created, setCreated] = useState<Card>();
  const [date, setDate] = useState(today);
  const card = cards.find(({ id }) => id === cardId) ?? created ?? cards[0];
  const [repeats, setRepeats] = useState(false);
  const invoice = card && date && !repeats ? invoiceChoices(date, card) : null;
  return (
    <>
      <CardPicker companyId={companyId} cards={cards} onChange={setCardId} onCreate={setCreated} />
      {canRepeat && (
        <Checkbox name="repeats" checked={repeats} onChange={setRepeats}>
          Repete todo mês
        </Checkbox>
      )}
      <Field
        label={repeats ? 'Data da primeira compra' : 'Data da compra'}
        name="competenceDate"
        type="date"
        autoComplete="off"
        value={date}
        onChange={(event) => setDate(event.target.value)}
        hint={repeats ? 'Cada mês entra sozinho na fatura certa.' : undefined}
      />
      {!repeats && <Installments label="Em quantas vezes?" />}
      {invoice && (
        <SelectField
          // Outra data ou outro cartão muda a fatura provável.
          key={`${card?.id}-${date}`}
          label="Entra na fatura que vence em"
          name="dueDate"
          options={Object.fromEntries(invoice.choices.map((day) => [day, formatDate(day)]))}
          defaultValue={invoice.expected}
          hint="Já calculada pelo fechamento. Troque se o banco colocou em outra. Parcelado, é a primeira."
        />
      )}
    </>
  );
}

export function LaterFields({
  event,
  today,
  canRepeat = true,
}: DateProps & { canRepeat?: boolean }) {
  const [repeats, setRepeats] = useState(false);
  return (
    <>
      {canRepeat && (
        <Checkbox name="repeats" checked={repeats} onChange={setRepeats}>
          Repete todo mês
        </Checkbox>
      )}
      {!repeats && <Installments label="Número de parcelas" />}
      <Field
        label={repeats ? 'Primeiro vencimento' : 'Vencimento'}
        name="dueDate"
        type="date"
        autoComplete="off"
        hint={
          repeats
            ? 'Cada mês aparece sozinho 30 dias antes, com o mesmo dia de vencimento.'
            : 'Se for parcelado, é o da primeira. As outras vencem uma por mês, no mesmo dia.'
        }
      />
      {!repeats && <EventDate event={event} today={today} />}
    </>
  );
}
