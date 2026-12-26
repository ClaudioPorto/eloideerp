'use client';

import { Banknote, Clock, CreditCard, Landmark, TrendingDown, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { AddForm } from '../../../../components/add-form';
import { type Choice, ChoiceField } from '../../../../components/choice-field';
import { Field, SelectField, text } from '../../../../components/form';
import { linkClass } from '../../../../components/ui';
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
import { byId, INVALID_AMOUNT } from './options';

/** De onde o dinheiro saiu ou para onde foi. `later` ainda não foi pago nem recebido. */
export type Origin = 'cash' | 'bank' | 'card' | 'later';

const KINDS: Choice<CategoryKind>[] = [
  { value: 'EXPENSE', label: 'Saída', icon: TrendingDown },
  { value: 'INCOME', label: 'Entrada', icon: TrendingUp },
];

const ORIGINS: Record<CategoryKind, { question: string; choices: Choice<Origin>[] }> = {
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
  const cash = accounts.filter((account) => account.kind === 'CASH');
  const banks = accounts.filter((account) => account.kind !== 'CASH');
  const initial = start ?? (banks.length > 0 ? 'bank' : 'cash');
  const [kind, setKind] = useState<CategoryKind>('EXPENSE');
  const [origin, setOrigin] = useState<Origin>(initial);

  const { question, choices } = ORIGINS[kind];
  const isExpense = kind === 'EXPENSE';
  const event = isExpense ? 'compra' : 'venda';
  const ofKind = categories.filter((category) => category.kind === kind);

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
      {ofKind.length > 0 ? (
        <SelectField key={kind} label="Categoria" name="categoryId" options={byId(ofKind)} />
      ) : (
        <Missing action="Cadastrar categoria">
          Falta uma categoria de {isExpense ? 'despesa' : 'receita'}.
        </Missing>
      )}
      <ChoiceField
        label={question}
        name="origin"
        choices={choices}
        value={origin}
        onChange={setOrigin}
      />
      {origin === 'cash' &&
        (cash.length > 0 ? (
          <SelectField key="cash" label="Qual caixa?" name="accountId" options={byId(cash)} />
        ) : (
          <Missing action="Cadastrar caixa">Você ainda não cadastrou o caixa.</Missing>
        ))}
      {origin === 'bank' &&
        (banks.length > 0 ? (
          <SelectField key="bank" label="Qual banco?" name="accountId" options={byId(banks)} />
        ) : (
          <Missing action="Cadastrar banco">Você ainda não cadastrou um banco.</Missing>
        ))}
      {(origin === 'cash' || origin === 'bank') && <PaidFields event={event} today={today} />}
      {origin === 'card' &&
        (cards.length > 0 ? (
          <CardFields cards={cards} today={today} />
        ) : (
          <Missing action="Cadastrar cartão">Você ainda não cadastrou um cartão.</Missing>
        ))}
      {origin === 'later' && <LaterFields event={event} today={today} />}
      {contacts.length > 0 ? (
        <SelectField
          label={isExpense ? 'Fornecedor, se quiser' : 'Cliente, se quiser'}
          name="contactId"
          required={false}
          defaultValue={contactId}
          options={{ '': 'Não informar', ...byId(contacts) }}
        />
      ) : (
        <p className="text-sm">
          Para informar o {isExpense ? 'fornecedor' : 'cliente'},{' '}
          <Link href="/financeiro/clientes" className={linkClass}>
            cadastre o primeiro
          </Link>
          .
        </p>
      )}
    </AddForm>
  );
}

function Missing({ action, children }: { action: string; children: ReactNode }) {
  return (
    <p className="rounded-xl bg-areia p-4">
      {children}{' '}
      <Link href="/financeiro/cadastros" className={linkClass}>
        {action}
      </Link>
    </p>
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

function Checkbox({ name, checked, onChange, children }: CheckboxProps) {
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

function EventDate({ event, today }: DateProps) {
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

function Installments({ label }: { label: string }) {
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

function CardFields({ cards, today }: { cards: Card[]; today: string }) {
  const [cardId, setCardId] = useState(cards[0]?.id);
  const [date, setDate] = useState(today);
  const card = cards.find(({ id }) => id === cardId) ?? cards[0];
  const [repeats, setRepeats] = useState(false);
  const invoice = card && date && !repeats ? invoiceChoices(date, card) : null;
  return (
    <>
      <SelectField
        label="Qual cartão?"
        name="cardId"
        options={byId(cards)}
        value={card?.id}
        onChange={(event) => setCardId(event.target.value)}
      />
      <Checkbox name="repeats" checked={repeats} onChange={setRepeats}>
        Repete todo mês
      </Checkbox>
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

function LaterFields({ event, today }: DateProps) {
  const [repeats, setRepeats] = useState(false);
  return (
    <>
      <Checkbox name="repeats" checked={repeats} onChange={setRepeats}>
        Repete todo mês
      </Checkbox>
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
