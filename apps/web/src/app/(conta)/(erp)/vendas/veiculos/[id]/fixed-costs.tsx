'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Field, SelectField, text } from '../../../../../../components/form';
import { InlineForm } from '../../../../../../components/inline-form';
import { ChargeList } from '../../../../../../components/charge-list';
import { AddForm } from '../../../../../../components/add-form';
import { secondaryButtonClass } from '../../../../../../components/ui';
import type { ActionResult } from '../../../../../../lib/api-client';
import { isDay } from '../../../../../../lib/dates';
import { parseReais } from '../../../../../../lib/money';
import { typedAmount } from '../../../../../../lib/quote';
import { changeVehicle } from '../../../../../../lib/sales-client';
import type { ExtraCost, OwnerPay, Vehicle, YearlyCosts } from '../../../../../../lib/session';
import { USUAL_DAYS, yearlyKmOf } from '../../../../../../lib/salary';
import { planText } from '../../../../../../lib/vehicle-bills';
import { formatKm, parseKm } from '../../../../../../lib/vehicles';
import { invalid } from '../vehicle-forms';

/** O que vem do cadastro da empresa. */
export interface PayReference {
  /** Nulo se a pessoa ainda não informou o salário. */
  pay: OwnerPay | null;
  daysPerMonth: number | null;
}

interface FixedCostsProps extends PayReference {
  companyId: string;
  vehicle: Vehicle;
}

const AMOUNTS = {
  insurance: { label: 'Seguro, por ano (R$)' },
  vehicleTax: { label: 'IPVA, por ano (R$)' },
  licensing: { label: 'Licenciamento, por ano (R$)' },
  otherYearly: { label: 'Outros, por ano (R$)' },
  purchasePrice: { label: 'Quanto pagou no veículo (R$)' },
  resalePrice: { label: 'Por quanto espera vender (R$)' },
} as const;

type Amount = keyof typeof AMOUNTS;
const YEARLY: Amount[] = ['insurance', 'vehicleTax', 'licensing', 'otherYearly'];
const DEPRECIATION: Amount[] = ['purchasePrice', 'resalePrice'];

/** Lê o formulário. Em texto, o que a pessoa precisa corrigir. */
export function readCosts(data: FormData): YearlyCosts | string {
  const amounts: Partial<Record<Amount, string | null>> = {};
  for (const name of [...YEARLY, ...DEPRECIATION]) {
    const typed = text(data, name).trim();
    const amount = typed ? parseReais(typed) : null;
    if (typed && amount === null) {
      const label = AMOUNTS[name].label.replace(' (R$)', '');
      return `Confira “${label}”: informe em reais, como 1.200,00, ou deixe em branco.`;
    }
    amounts[name] = amount;
  }
  const extras = readExtras(data);
  if (typeof extras === 'string') return extras;
  const years = text(data, 'yearsOfUse').trim();
  if (!/^\d{0,2}$/.test(years)) return 'Informe os anos só com números, como 5.';
  const dailyKm = parseKm(text(data, 'dailyKm'));
  if (!dailyKm) return 'Informe quantos km roda por dia, como 150.';
  return {
    ...(amounts as Record<Amount, string | null>),
    yearsOfUse: years ? Number(years) : null,
    dailyKm,
    includesSalary: data.has('includesSalary'),
    extras,
  };
}

type Kind = 'FINANCING' | 'SALARY' | 'OTHER';

const KINDS: Record<Kind, { name: string; hint: string }> = {
  FINANCING: {
    name: 'Financiamento',
    hint: 'As parcelas que faltam viram contas a pagar, uma por mês, até a última.',
  },
  SALARY: {
    name: 'Salário',
    hint: 'É o seu, do cadastro da empresa. O sistema calcula cada encargo.',
  },
  OTHER: { name: 'Outra conta', hint: 'Garagem, rastreador, lavagem, taxas.' },
};

/** Como o salário era digitado aqui, antes de vir do cadastro da empresa. */
const TYPED_SALARY = 'Salário e encargos';

const PERIODS: Record<ExtraCost['period'], string> = { MONTH: 'Por mês', YEAR: 'Por ano' };

/** Lê as contas extras, na ordem da tela. Em texto, o que a pessoa precisa corrigir. */
function readExtras(data: FormData): ExtraCost[] | string {
  const extras: ExtraCost[] = [];
  for (const key of data.getAll('extraKey').map(String)) {
    const field = (name: string) => text(data, `${name}-${key}`).trim();
    const name = field('extraName');
    const amount = parseReais(field('extraAmount'));
    if (amount === null || Number(amount) === 0) {
      return `Confira o valor de “${name}”: informe em reais, como 900,00.`;
    }
    const period = field('extraPeriod') as ExtraCost['period'];
    if (period === 'YEAR') {
      extras.push({ name, amount, period, bill: null });
      continue;
    }
    const nextDueDate = field('extraNextDueDate');
    if (!isDay(nextDueDate)) return `Informe o próximo vencimento de “${name}”.`;
    const isFinancing = data.has(`extraTotal-${key}`);
    const plan = isFinancing ? readPlan(field('extraTotal'), field('extraPaid')) : null;
    if (typeof plan === 'string') return plan;
    const typed = field('extraFinanced');
    const financedAmount = typed ? parseReais(typed) : null;
    if (typed && (financedAmount === null || Number(financedAmount) === 0)) {
      return 'Confira quanto financiou: informe em reais, como 30.000,00, ou deixe em branco.';
    }
    const recurringTitleId = field('extraRecurringTitleId');
    extras.push({
      ...{ name, amount, period, financedAmount },
      bill: { ...(recurringTitleId && { recurringTitleId }), nextDueDate, installments: plan },
    });
  }
  return extras;
}

/** Quantas parcelas são e quantas já foram pagas. Em texto, o que a pessoa precisa corrigir. */
function readPlan(typedTotal: string, typedPaid: string) {
  const [total, paid] = [typedTotal, typedPaid].map((typed) =>
    /^\d{1,3}$/.test(typed) ? Number(typed) : null,
  ) as [number | null, number | null];
  if (!total) return 'Informe quantas parcelas são no total, como 48.';
  if (paid === null) return 'Informe quantas parcelas já pagou. Se nenhuma, informe 0.';
  if (paid >= total) {
    return 'As parcelas já pagas precisam ser menos que o total. Se já quitou, tire a conta.';
  }
  return { total, paid };
}

/** Informa, muda ou tira o que o veículo custa por ano. */
export function FixedCostsActions(props: FixedCostsProps) {
  const { companyId, vehicle, pay, daysPerMonth } = props;
  const submit = async (data: FormData): Promise<ActionResult> => {
    const fixedCosts = readCosts(data);
    if (typeof fixedCosts === 'string') return invalid(fixedCosts);
    return changeVehicle(companyId, vehicle.id, { fixedCosts });
  };
  if (!vehicle.fixedCosts) {
    return (
      <AddForm label="Informar custos do ano" submit={submit}>
        <CostFields costs={null} pay={pay} daysPerMonth={daysPerMonth} />
      </AddForm>
    );
  }
  return (
    <div className="flex gap-2">
      <InlineForm
        label="Editar"
        item="custos do ano"
        look="edit"
        submitLabel="Salvar"
        submit={submit}
      >
        <CostFields costs={vehicle.fixedCosts} pay={pay} daysPerMonth={daysPerMonth} />
      </InlineForm>
      <InlineForm
        label="Tirar"
        item="custos do ano"
        look="cancel"
        submitLabel="Confirmar"
        submit={() => changeVehicle(companyId, vehicle.id, { fixedCosts: null })}
      >
        <p>
          Saem do custo por km. O que já foi vendido não muda. As contas de todo mês do veículo
          param de repetir, e o que já venceu e não foi pago continua em aberto.
        </p>
      </InlineForm>
    </div>
  );
}

interface CostFieldsProps extends PayReference {
  costs: (YearlyCosts & { yearlyKm: number }) | null;
  /** Em uma janela, o primeiro campo já recebe o que se digita. */
  autoFocus?: boolean;
}

export function CostFields({ costs, pay, daysPerMonth, autoFocus = true }: CostFieldsProps) {
  const days = daysPerMonth ?? USUAL_DAYS;
  // Quem informou os km do ano, antes, vê quanto isso dá por dia.
  const [dailyKm, setDailyKm] = useState(() =>
    costs ? String(costs.dailyKm ?? Math.max(Math.round(costs.yearlyKm / days / 12), 1)) : '',
  );
  const typedKm = parseKm(dailyKm);
  const amount = (name: Amount, focused = false) => (
    <Field
      key={name}
      name={name}
      autoComplete="off"
      required={false}
      maxLength={24}
      autoFocus={focused}
      defaultValue={costs?.[name] ? typedAmount(costs[name]) : ''}
      {...AMOUNTS[name]}
    />
  );
  return (
    <>
      <p className="text-sm">Preencha o que tiver e deixe o resto em branco.</p>
      {YEARLY
        // As outras contas entram logo abaixo, cada uma com o seu nome.
        .filter((name) => name !== 'otherYearly' || costs?.otherYearly)
        .map((name, index) => amount(name, autoFocus && index === 0))}
      <ExtraFields
        extras={costs?.extras ?? []}
        hasSalary={costs?.includesSalary ?? false}
        pay={pay}
      />
      <p className="text-sm">
        O veículo perde valor com o tempo. Para contar essa perda, preencha os três campos a seguir.
      </p>
      {DEPRECIATION.map((name) => amount(name))}
      <Field
        label="Daqui a quantos anos, contando da compra"
        name="yearsOfUse"
        inputMode="numeric"
        autoComplete="off"
        required={false}
        maxLength={2}
        defaultValue={costs?.yearsOfUse ?? ''}
      />
      <Field
        label="Quantos km roda por dia de trabalho, mais ou menos"
        name="dailyKm"
        inputMode="numeric"
        autoComplete="off"
        maxLength={9}
        value={dailyKm}
        onChange={(event) => setDailyKm(event.target.value)}
        hint="Com três meses de km anotados, o sistema passa a usar o que você roda de verdade."
      />
      <p aria-live="polite">
        {typedKm ? (
          <>
            Em {days} dias por mês, são{' '}
            <strong>{formatKm(yearlyKmOf(typedKm, days))} por ano</strong>.
          </>
        ) : (
          `O sistema calcula os km do ano com ${days} dias de trabalho por mês.`
        )}{' '}
        {daysPerMonth === null && 'Para mudar os dias, informe o seu salário e os dias em Empresa.'}
      </p>
    </>
  );
}

const MAX_EXTRAS = 20;

interface ExtraFieldsProps {
  extras: ExtraCost[];
  hasSalary: boolean;
  pay: OwnerPay | null;
}

interface ExtraRow {
  key: number;
  kind: Kind;
  extra?: ExtraCost;
}

const kindOf = ({ name }: ExtraCost): Kind =>
  name === KINDS.FINANCING.name ? 'FINANCING' : name === TYPED_SALARY ? 'SALARY' : 'OTHER';

/** Financiamento, salário e o que mais não tem campo próprio, quantas contas forem. */
function ExtraFields({ extras, hasSalary, pay }: ExtraFieldsProps) {
  const nextKey = useRef(extras.length + 1);
  const [rows, setRows] = useState<ExtraRow[]>(() => {
    const saved = extras.map((extra, key): ExtraRow => ({ key, extra, kind: kindOf(extra) }));
    const salary: ExtraRow = { key: extras.length, kind: 'SALARY' };
    return hasSalary ? [...saved, salary] : saved;
  });
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-1 font-medium">Outras contas</legend>
      <p className="text-sm">
        Financiamento, o seu salário, garagem e outras. As de todo mês entram nas suas contas fixas:
        se já cadastrou alguma delas lá, não repita aqui.
      </p>
      {rows.map(({ key, kind, extra }, index) => (
        <ExtraField
          key={key}
          rowKey={key}
          position={index + 1}
          extra={extra}
          kind={kind}
          pay={pay}
          onKind={(next) =>
            setRows(rows.map((row) => (row.key === key ? { ...row, kind: next } : row)))
          }
          onRemove={() => setRows(rows.filter((row) => row.key !== key))}
        />
      ))}
      {rows.length < MAX_EXTRAS && (
        <button
          type="button"
          onClick={() => setRows([...rows, { key: nextKey.current++, kind: 'FINANCING' }])}
          className={`${secondaryButtonClass} self-start`}
        >
          <Plus aria-hidden="true" className="size-5" />
          Adicionar conta
        </button>
      )}
    </fieldset>
  );
}

interface ExtraFieldProps {
  rowKey: number;
  position: number;
  extra: ExtraCost | undefined;
  kind: Kind;
  pay: OwnerPay | null;
  onKind: (kind: Kind) => void;
  onRemove: () => void;
}

function ExtraField(props: ExtraFieldProps) {
  const { rowKey, position, extra, kind, pay, onKind, onRemove } = props;
  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-xl border border-areia p-4">
      <legend className="px-1 text-sm font-medium">Conta {position}</legend>
      <SelectField
        label="O que é?"
        name="extraKind"
        options={Object.fromEntries(Object.entries(KINDS).map(([key, { name }]) => [key, name]))}
        value={kind}
        onChange={(event) => onKind(event.target.value as Kind)}
        hint={KINDS[kind].hint}
      />
      {kind === 'SALARY' ? (
        <>
          <input type="hidden" name="includesSalary" value="1" />
          {pay ? (
            <ChargeList charges={pay} salary={pay.salary} />
          ) : (
            <p>Informe antes o seu salário e os dias de trabalho, em Empresa.</p>
          )}
        </>
      ) : (
        <AmountFields key={kind} rowKey={rowKey} kind={kind} extra={extra} />
      )}
      <button
        type="button"
        aria-label={`Tirar conta ${position}`}
        onClick={onRemove}
        className="flex min-h-11 items-center gap-2 self-start font-medium text-acao"
      >
        <Trash2 aria-hidden="true" className="size-5" strokeWidth={1.75} />
        Tirar
      </button>
    </fieldset>
  );
}

interface AmountFieldsProps {
  rowKey: number;
  kind: Kind;
  extra: ExtraCost | undefined;
}

/** O valor e o vencimento. O financiamento tem parcelas; as outras repetem sem limite. */
function AmountFields({ rowKey, kind, extra }: AmountFieldsProps) {
  const isFinancing = kind === 'FINANCING';
  const bill = extra?.bill;
  const [amount, setAmount] = useState(extra ? typedAmount(extra.amount) : '');
  const [period, setPeriod] = useState(isFinancing ? 'MONTH' : (extra?.period ?? 'MONTH'));
  const [nextDueDate, setNextDueDate] = useState(bill?.nextDueDate ?? '');
  const [total, setTotal] = useState(String(bill?.installments?.total ?? ''));
  const [paid, setPaid] = useState(String(bill?.installments?.paid ?? ''));
  const plan = isFinancing ? readPlan(total.trim(), paid.trim()) : null;
  const summary = typeof plan === 'string' ? null : planText(nextDueDate, parseReais(amount), plan);
  const name = (field: string) => `${field}-${rowKey}`;
  const count = { inputMode: 'numeric', autoComplete: 'off', maxLength: 3 } as const;
  return (
    <>
      <input type="hidden" name="extraKey" value={rowKey} />
      {bill?.recurringTitleId && (
        <input type="hidden" name={name('extraRecurringTitleId')} value={bill.recurringTitleId} />
      )}
      {isFinancing ? (
        <>
          <input type="hidden" name={name('extraName')} value={KINDS.FINANCING.name} />
          <input type="hidden" name={name('extraPeriod')} value="MONTH" />
        </>
      ) : (
        <Field
          label="Nome da conta"
          name={name('extraName')}
          autoComplete="off"
          maxLength={60}
          defaultValue={extra?.name}
        />
      )}
      <div className="grid grid-cols-2 items-end gap-3">
        <Field
          label={isFinancing ? 'Valor da parcela (R$)' : 'Valor (R$)'}
          name={name('extraAmount')}
          inputMode="decimal"
          autoComplete="off"
          maxLength={24}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
        {!isFinancing && (
          <SelectField
            label="Período"
            name={name('extraPeriod')}
            options={PERIODS}
            value={period}
            onChange={(event) => setPeriod(event.target.value as ExtraCost['period'])}
          />
        )}
        {isFinancing && (
          <>
            <Field
              label="Vencimento da próxima parcela"
              name={name('extraNextDueDate')}
              type="date"
              value={nextDueDate}
              onChange={(event) => setNextDueDate(event.target.value)}
            />
            <Field
              label="Total de parcelas"
              name={name('extraTotal')}
              value={total}
              onChange={(event) => setTotal(event.target.value)}
              {...count}
            />
            <Field
              label="Parcelas já pagas"
              name={name('extraPaid')}
              value={paid}
              onChange={(event) => setPaid(event.target.value)}
              {...count}
            />
          </>
        )}
      </div>
      {!isFinancing && period === 'MONTH' && (
        <Field
          label="Próximo vencimento"
          name={name('extraNextDueDate')}
          type="date"
          value={nextDueDate}
          onChange={(event) => setNextDueDate(event.target.value)}
        />
      )}
      {isFinancing && (
        <Field
          label="Quanto financiou, se souber (R$)"
          name={name('extraFinanced')}
          inputMode="decimal"
          autoComplete="off"
          required={false}
          maxLength={24}
          defaultValue={extra?.financedAmount ? typedAmount(extra.financedAmount) : ''}
          hint="Está no contrato. Se preencher também a perda de valor, aqui embaixo, o custo por km conta só os juros, e não o preço do veículo duas vezes."
        />
      )}
      {period === 'MONTH' && (
        <p aria-live="polite" className="text-sm font-medium">
          {summary}
        </p>
      )}
    </>
  );
}
