'use client';

import { Field, SelectField, text } from '../../../components/form';
import type { ActionResult } from '../../../lib/api-client';
import { createAccount, createCard } from '../../../lib/financial-client';
import { parseReais } from '../../../lib/money';
import type { Account, AccountKind, Card } from '../../../lib/session';
import { ACCOUNT_KINDS } from '../(erp)/financeiro/cadastros/labels';
import { AddRowButton, Row } from './row-list';
import {
  type FilledRow,
  problem,
  StepForm,
  type StepProps,
  useExtraRows,
  useRows,
} from './step-form';

interface MoneyStepProps extends StepProps {
  /** Só os ativos. */
  accounts: Account[];
  cards: Card[];
  today: string;
}

const BANK_KINDS = Object.fromEntries(
  Object.entries(ACCOUNT_KINDS).filter(([kind]) => kind !== 'CASH'),
);
const CASH = 'caixa';
const CARD = 'cartao';

export function MoneyStep({ companyId, next, accounts, cards, today }: MoneyStepProps) {
  const { saved, saveRows } = useRows();
  const hasCash = accounts.some(({ kind }) => kind === 'CASH');
  const hasBank = accounts.some(({ kind }) => kind !== 'CASH');
  const banks = useExtraRows('banco', hasBank ? 0 : 1);
  const showCash = !hasCash && !saved.includes(CASH);
  const bankKeys = banks.keys.filter((key) => !saved.includes(key));
  const showCard = cards.length === 0 && !saved.includes(CARD);

  async function submit(data: FormData): Promise<ActionResult> {
    const rows: FilledRow[] = [];
    const openingDate = text(data, 'openingDate');
    for (const key of [...(showCash ? [CASH] : []), ...bankKeys]) {
      const isCash = key === CASH;
      const typed = text(data, `balance-${key}`).trim();
      const name = text(data, `name-${key}`).trim();
      // Um campo só preenchido mostra que a pessoa quer cadastrar.
      if (!typed && (isCash || !name)) continue;
      if (!name) return problem('Informe o nome do banco que tem saldo e está sem nome.');
      const openingBalance = parseReais(typed);
      if (openingBalance === null) {
        return problem(`${name}: informe quanto tem hoje em reais, como 1.234,56 ou 0.`);
      }
      const kind = isCash ? 'CASH' : (text(data, `kind-${key}`) as AccountKind);
      const account = { name, kind, openingBalance, openingDate };
      rows.push({ key, name, send: (id) => createAccount(companyId, { id, ...account }) });
    }
    if (rows.length === 0 && accounts.length === 0) {
      return problem('Preencha o dinheiro em mãos ou um banco. Se não há nada hoje, informe 0.');
    }
    const cardName = text(data, `name-${CARD}`).trim();
    const closingDay = Number(text(data, 'closingDay'));
    const dueDay = Number(text(data, 'dueDay'));
    if (cardName || closingDay || dueDay) {
      if (!cardName || !closingDay || !dueDay) {
        return problem('Complete o nome, o fechamento e o vencimento do cartão.');
      }
      const card = { name: cardName, closingDay, dueDay };
      rows.push({
        ...{ key: CARD, name: cardName },
        send: (id) => createCard(companyId, { id, ...card }),
      });
    }
    return saveRows(rows);
  }

  return (
    <StepForm next={next} submit={submit}>
      <Field
        label="Saldos de que dia?"
        name="openingDate"
        type="date"
        autoComplete="off"
        defaultValue={today}
        max={today}
        hint="Vale o que havia no começo deste dia. O sistema conta as entradas e saídas a partir dele, e a data não pode ser mudada depois."
      />
      {showCash && (
        <Row title="Dinheiro em mãos">
          <Field
            label="Nome"
            name={`name-${CASH}`}
            autoComplete="off"
            maxLength={60}
            defaultValue="Dinheiro"
          />
          <BalanceField rowKey={CASH} hint="Deixe em branco se não usa dinheiro." />
        </Row>
      )}
      {bankKeys.map((key, index) => (
        <Row key={key} title={index === 0 ? 'Banco' : `Outro banco ${index}`}>
          <Field
            label="Nome do banco"
            name={`name-${key}`}
            autoComplete="off"
            required={false}
            maxLength={60}
            hint="Onde você recebe por Pix ou dos aplicativos."
          />
          <SelectField label="Tipo" name={`kind-${key}`} options={BANK_KINDS} />
          <BalanceField rowKey={key} />
        </Row>
      ))}
      <AddRowButton onClick={banks.addRow}>Adicionar outro banco</AddRowButton>
      {showCard && (
        <Row title="Cartão de crédito, se usa um">
          <Field
            label="Nome do cartão"
            name={`name-${CARD}`}
            autoComplete="off"
            required={false}
            maxLength={60}
            hint="Um apelido, como o nome do banco. Não informe o número."
          />
          <div className="grid grid-cols-2 items-end gap-3">
            <DayField label="Dia do fechamento" name="closingDay" />
            <DayField label="Dia do vencimento" name="dueDay" />
          </div>
        </Row>
      )}
    </StepForm>
  );
}

const BalanceField = ({ rowKey, hint }: { rowKey: string; hint?: string }) => (
  <Field
    label="Quanto tem (R$)"
    name={`balance-${rowKey}`}
    inputMode="decimal"
    autoComplete="off"
    required={false}
    maxLength={24}
    {...(hint && { hint })}
  />
);

export const DayField = ({ label, name }: { label: string; name: string }) => (
  <Field
    label={label}
    name={name}
    type="number"
    inputMode="numeric"
    autoComplete="off"
    required={false}
    min={1}
    max={31}
  />
);
