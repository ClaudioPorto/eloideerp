'use client';

import { useRef, useState } from 'react';
import type { ActionResult } from '../lib/api-client';
import { findSalaryCharges } from '../lib/company-client';
import { parseReais } from '../lib/money';
import { typedAmount } from '../lib/quote';
import type { OwnerPay, SalaryCharges } from '../lib/session';
import { ChargeList } from './charge-list';
import { Field, text } from './form';

/** O salário do dono e os dias de trabalho, que valem para a empresa toda. */
export interface PayData {
  monthlyIncome: string;
  daysPerMonth: number;
}

/** Em texto, o que a pessoa precisa corrigir. */
export function readPay(data: FormData): PayData | string {
  const monthlyIncome = parseReais(text(data, 'monthlyIncome'));
  if (monthlyIncome === null) return 'Informe o seu salário em reais, como 3.000,00.';
  const days = text(data, 'daysPerMonth').trim();
  if (!/^\d{1,2}$/.test(days) || Number(days) < 1 || Number(days) > 31) {
    return 'Informe os dias de trabalho só com números, como 22.';
  }
  return { monthlyIncome, daysPerMonth: Number(days) };
}

/** Lê os campos e envia; sem números que dê para entender, nem envia. */
export const submitPay =
  (send: (pay: PayData) => Promise<ActionResult>) =>
  async (data: FormData): Promise<ActionResult> => {
    const pay = readPay(data);
    return typeof pay === 'string' ? { ok: false, message: pay } : send(pay);
  };

interface PayFieldsProps {
  pay: OwnerPay | null;
  daysPerMonth: number | null;
  autoFocus?: boolean;
}

/** Ao sair do campo do salário, os encargos aparecem calculados. */
export function PayFields({ pay, daysPerMonth, autoFocus = false }: PayFieldsProps) {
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
      <Field
        label="Seu salário: quanto quer ganhar por mês (R$)"
        name="monthlyIncome"
        inputMode="decimal"
        autoComplete="off"
        autoFocus={autoFocus}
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
