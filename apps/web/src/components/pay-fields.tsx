'use client';

import { useRef, useState } from 'react';
import type { ActionResult } from '../lib/api-client';
import { findSalaryCharges } from '../lib/company-client';
import { formatDocument, formatPhone } from '../lib/document';
import { parseReais } from '../lib/money';
import { typedAmount } from '../lib/quote';
import type { OwnerDefaults } from '../lib/owner-pay';
import type { PayData } from '../lib/salary';
import type { OwnerPay, SalaryCharges } from '../lib/session';
import { ChargeList } from './charge-list';
import { Field, text } from './form';

/** Em texto, o que a pessoa precisa corrigir. */
export function readPay(data: FormData): PayData | string {
  const monthlyIncome = parseReais(text(data, 'monthlyIncome'));
  if (monthlyIncome === null) return 'Informe o seu salário em reais, como 3.000,00.';
  const days = text(data, 'daysPerMonth').trim();
  if (!/^\d{1,2}$/.test(days) || Number(days) < 1 || Number(days) > 31) {
    return 'Informe os dias de trabalho só com números, como 22.';
  }
  const pay = { monthlyIncome, daysPerMonth: Number(days) };
  if (!data.has('payDay')) return pay;
  const payDay = Number(text(data, 'payDay'));
  if (!Number.isInteger(payDay) || payDay < 1 || payDay > 28) {
    return 'Informe o dia do pagamento, de 1 a 28.';
  }
  const [name, document, phone, specialty] = (
    ['ownerName', 'ownerCpf', 'ownerPhone', 'ownerSpecialty'] as const
  ).map((field) => text(data, field).trim()) as [string, string, string, string];
  const cpf = document.replace(/\D/g, '');
  if (cpf.length !== 11) return 'Confira o CPF: ele tem 11 números.';
  return { ...pay, payDay, owner: { name, document: cpf, phone, specialty } };
}

/** Lê os campos e envia; sem números que dê para entender, nem envia. */
export const submitPay =
  (send: (pay: PayData) => Promise<ActionResult>) =>
  async (data: FormData): Promise<ActionResult> => {
    const pay = readPay(data);
    return typeof pay === 'string' ? { ok: false, message: pay } : send(pay);
  };

/** Enquanto a pessoa não escolhe outro. */
const USUAL_PAY_DAY = 5;

interface PayFieldsProps {
  pay: OwnerPay | null;
  daysPerMonth: number | null;
  /** Só no MEI: pergunta também os dados de quem é dono e colaborador. */
  owner?: OwnerDefaults | null;
  autoFocus?: boolean;
}

/** Ao sair do campo do salário, os encargos aparecem calculados. */
export function PayFields({ pay, daysPerMonth, owner = null, autoFocus = false }: PayFieldsProps) {
  const [charges, setCharges] = useState<SalaryCharges | null>(pay);
  const latest = useRef('');

  async function show(typed: string) {
    const salary = parseReais(typed);
    latest.current = typed;
    if (salary === null || salary.startsWith('-')) return setCharges(null);
    // Uma resposta atrasada não troca a do valor mais novo.
    await findSalaryCharges(salary, (found) => {
      if (latest.current === typed) setCharges(found);
    });
  }

  return (
    <>
      {owner && <OwnerFields owner={owner} autoFocus={autoFocus} />}
      <Field
        label="Seu salário: quanto quer ganhar por mês (R$)"
        name="monthlyIncome"
        inputMode="decimal"
        autoComplete="off"
        autoFocus={autoFocus && !owner}
        maxLength={24}
        defaultValue={pay ? typedAmount(pay.salary) : ''}
        onBlur={(event) => void show(event.target.value)}
        hint="O que fica para você, além das contas."
      />
      <Field
        label="Quantos dias trabalha por mês"
        name="daysPerMonth"
        inputMode="numeric"
        autoComplete="off"
        maxLength={2}
        defaultValue={daysPerMonth ?? ''}
      />
      {owner && (
        <Field
          label="Em que dia do mês você recebe"
          name="payDay"
          type="number"
          inputMode="numeric"
          autoComplete="off"
          min={1}
          max={28}
          defaultValue={owner.payDay ?? USUAL_PAY_DAY}
          hint="Nesse dia, o sistema lembra de pagar o salário e reserva o dinheiro dos encargos. De 1 a 28."
        />
      )}
      <div aria-live="polite" className="flex flex-col gap-2 empty:hidden">
        {charges && (
          <>
            <p className="font-medium">Encargos deste salário</p>
            <ChargeList charges={charges} />
            <p className="text-sm">
              Quem é MEI não recebe 13º nem férias: guardando estes valores todo mês, você paga os
              seus. É uma estimativa, com o DAS de quem presta serviços.
            </p>
          </>
        )}
      </div>
    </>
  );
}

/**
 * Os dados da pessoa física. `autoComplete`: são de quem preenche. Um campo não pode se chamar
 * `ownerDocument`: esconderia a propriedade do formulário com esse nome.
 */
const OwnerFields = ({ owner, autoFocus }: { owner: OwnerDefaults; autoFocus: boolean }) => (
  <>
    <Field
      label="Seu nome"
      name="ownerName"
      autoComplete="name"
      autoFocus={autoFocus}
      maxLength={120}
      defaultValue={owner.name}
    />
    <Field
      label="Seu CPF"
      name="ownerCpf"
      inputMode="numeric"
      autoComplete="off"
      maxLength={14}
      defaultValue={formatDocument(owner.document)}
    />
    <Field
      label="Seu telefone com DDD, se quiser"
      name="ownerPhone"
      type="tel"
      autoComplete="tel-national"
      required={false}
      maxLength={24}
      defaultValue={formatPhone(owner.phone)}
    />
    <Field
      label="O que você faz na empresa"
      name="ownerSpecialty"
      autoComplete="off"
      maxLength={60}
      defaultValue={owner.specialty}
      hint="Por exemplo, Motorista ou Cabeleireira."
    />
  </>
);
