'use client';

import { Pencil, RefreshCw, RotateCcw, Trash2, Truck, Users } from 'lucide-react';
import { useState } from 'react';
import { AddForm } from '../../../../components/add-form';
import { ChoiceField } from '../../../../components/choice-field';
import { Field, SelectField, text, TextAreaField } from '../../../../components/form';
import { FormDialog } from '../../../../components/form-dialog';
import { RowButton } from '../../../../components/row-button';
import { AGREEMENT_KINDS, agreementCode, deadlineOf, yearAfter } from '../../../../lib/agreements';
import type { ActionResult } from '../../../../lib/api-client';
import { formatDate } from '../../../../lib/dates';
import { parseReais } from '../../../../lib/money';
import { typedAmount } from '../../../../lib/quote';
import { type AgreementData, changeAgreement, createAgreement } from '../../../../lib/sales-client';
import type { Agreement, AgreementKind, Contact } from '../../../../lib/session';
import { useRequestId } from '../../../../lib/use-request-id';
import { ContactPicker } from '../financeiro/picker';

const INVALID_AMOUNT: ActionResult = {
  ok: false,
  message: 'Informe o valor em reais, como 1.234,56, ou deixe em branco.',
};

/** `undefined` quando não dá para entender. Em branco é `null`. */
function readAmount(data: FormData): string | null | undefined {
  const typed = text(data, 'amount').trim();
  return typed ? (parseReais(typed) ?? undefined) : null;
}

/** Lê o formulário e envia; com um valor que não dá para entender, nem envia. */
async function sendAgreement(
  data: FormData,
  send: (agreement: AgreementData) => Promise<ActionResult>,
): Promise<ActionResult> {
  const amount = readAmount(data);
  if (amount === undefined) return INVALID_AMOUNT;
  return send({
    party: text(data, 'party') as Agreement['party'],
    contactId: text(data, 'contactId'),
    kind: text(data, 'kind') as AgreementKind,
    description: text(data, 'description'),
    startDate: text(data, 'startDate'),
    // O campo não aparece quando é só garantia.
    endDate: text(data, 'endDate') || null,
    warrantyUntil: text(data, 'warrantyUntil') || null,
    amount,
    billing: amount === null ? null : (text(data, 'billing') as Agreement['billing']),
    notes: text(data, 'notes'),
  });
}

interface FormProps {
  companyId: string;
  /** Só os ativos. */
  contacts: Contact[];
}

export function AddAgreement({ today, ...props }: FormProps & { today: string }) {
  const withRequestId = useRequestId();
  return (
    <AddForm
      label="Novo contrato"
      submit={(data) =>
        withRequestId((id) =>
          sendAgreement(data, (agreement) =>
            createAgreement(props.companyId, { ...agreement, id }),
          ),
        )
      }
    >
      <AgreementFields {...props} startDate={today} />
    </AddForm>
  );
}

export function AgreementActions({ agreement, ...props }: FormProps & { agreement: Agreement }) {
  const [open, setOpen] = useState<'renew' | 'edit' | 'end'>();
  const { id, ended, startDate } = agreement;
  const code = agreementCode(agreement);
  const close = () => setOpen(undefined);
  const endLabel = ended ? 'Reabrir' : 'Encerrar';
  return (
    <>
      {!ended && deadlineOf(agreement) && (
        <RowButton icon={RefreshCw} label="Renovar" item={code} onClick={() => setOpen('renew')} />
      )}
      <RowButton icon={Pencil} label="Editar" item={code} onClick={() => setOpen('edit')} />
      <RowButton
        icon={ended ? RotateCcw : Trash2}
        label={endLabel}
        item={code}
        tone={ended ? 'neutral' : 'danger'}
        onClick={() => setOpen('end')}
      />
      {open === 'renew' && (
        <Renewal companyId={props.companyId} agreement={agreement} onClose={close} />
      )}
      {open === 'edit' && (
        <FormDialog
          title={`Editar ${code}`}
          submitLabel="Salvar"
          submit={(data) =>
            sendAgreement(data, (change) => changeAgreement(props.companyId, id, change))
          }
          onClose={close}
        >
          <AgreementFields {...props} startDate={startDate} agreement={agreement} />
        </FormDialog>
      )}
      {open === 'end' && (
        <FormDialog
          title={`${endLabel} ${code}`}
          submitLabel={ended ? 'Confirmar' : 'Confirmar encerramento'}
          submit={() => changeAgreement(props.companyId, id, { ended: !ended })}
          onClose={close}
        >
          <p>
            {ended
              ? 'Volta a valer, com as mesmas datas.'
              : 'Deixa de pedir renovação. Ele continua na lista, e você pode reabrir quando quiser.'}
          </p>
        </FormDialog>
      )}
    </>
  );
}

interface RenewalProps {
  companyId: string;
  agreement: Agreement;
  onClose: () => void;
}

/** Só a data nova e o valor, que são o que costuma mudar. */
function Renewal({ companyId, agreement, onClose }: RenewalProps) {
  const { id, kind, startDate, amount, billing } = agreement;
  const deadline = deadlineOf(agreement)!;
  return (
    <FormDialog
      title={`Renovar ${agreementCode(agreement)}`}
      submitLabel="Renovar"
      submit={async (data) => {
        const next = readAmount(data);
        if (next === undefined) return INVALID_AMOUNT;
        const until = text(data, 'until');
        return changeAgreement(companyId, id, {
          ...(kind === 'WARRANTY' ? { warrantyUntil: until } : { endDate: until }),
          ...(next !== null && { amount: next, billing: billing ?? 'TOTAL' }),
        });
      }}
      onClose={onClose}
    >
      <p>O prazo atual vai até {formatDate(deadline)}. Confira o novo prazo e o valor.</p>
      <Field
        label="Passa a valer até"
        name="until"
        type="date"
        min={startDate}
        max="2099-12-31"
        defaultValue={yearAfter(deadline)}
      />
      <Field
        label={billing === 'MONTHLY' ? 'Valor por mês em reais' : 'Valor em reais, se tiver'}
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        required={false}
        maxLength={24}
        defaultValue={amount ? typedAmount(amount) : ''}
      />
    </FormDialog>
  );
}

function AgreementFields({
  companyId,
  contacts,
  startDate,
  agreement,
}: FormProps & { startDate: string; agreement?: Agreement }) {
  const [party, setParty] = useState<Agreement['party']>(agreement?.party ?? 'CUSTOMER');
  const [kind, setKind] = useState<AgreementKind>(agreement?.kind ?? 'SERVICE');
  const isWarranty = kind === 'WARRANTY';
  const date = { type: 'date', min: '2000-01-01', max: '2099-12-31' };
  return (
    <>
      <ChoiceField
        label="Com quem é?"
        name="party"
        choices={[
          { value: 'CUSTOMER', label: 'Cliente', icon: Users },
          { value: 'SUPPLIER', label: 'Fornecedor', icon: Truck },
        ]}
        value={party}
        onChange={setParty}
      />
      <ContactPicker
        key={party}
        companyId={companyId}
        kind={party === 'CUSTOMER' ? 'INCOME' : 'EXPENSE'}
        contacts={contacts}
        current={agreement?.party === party ? agreement.contact : null}
        required
      />
      <SelectField
        label="Tipo"
        name="kind"
        options={AGREEMENT_KINDS}
        value={kind}
        onChange={(event) => setKind(event.target.value as AgreementKind)}
      />
      <Field
        label="O que foi combinado?"
        name="description"
        autoComplete="off"
        maxLength={140}
        defaultValue={agreement?.description}
        hint="Por exemplo, Manutenção mensal do ar-condicionado."
      />
      <Field label="Começa em" name="startDate" {...date} defaultValue={startDate} />
      {!isWarranty && (
        <Field
          label="Termina em, se tiver prazo"
          name="endDate"
          {...date}
          required={false}
          defaultValue={agreement?.endDate ?? ''}
        />
      )}
      <Field
        label={isWarranty ? 'Garantia até' : 'Garantia até, se tiver'}
        name="warrantyUntil"
        {...date}
        required={isWarranty}
        defaultValue={agreement?.warrantyUntil ?? ''}
      />
      <Field
        label="Valor em reais, se tiver"
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        required={false}
        maxLength={24}
        defaultValue={agreement?.amount ? typedAmount(agreement.amount) : ''}
        hint="Só para consulta. Para cobrar ou pagar, registre no Financeiro."
      />
      <SelectField
        label="Esse valor é"
        name="billing"
        options={{ TOTAL: 'Do contrato inteiro', MONTHLY: 'Por mês' }}
        defaultValue={agreement?.billing ?? 'TOTAL'}
      />
      <TextAreaField
        label="Observações, se quiser"
        name="notes"
        required={false}
        rows={3}
        maxLength={1000}
        defaultValue={agreement?.notes ?? ''}
      />
    </>
  );
}
