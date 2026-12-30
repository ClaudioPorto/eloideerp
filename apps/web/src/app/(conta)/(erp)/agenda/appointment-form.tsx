'use client';

import { useState } from 'react';
import { AddForm } from '../../../../components/add-form';
import { Field, text, TextAreaField } from '../../../../components/form';
import { hourAfter } from '../../../../lib/agenda';
import type { ActionResult } from '../../../../lib/api-client';
import { parseReais } from '../../../../lib/money';
import { typedAmount } from '../../../../lib/quote';
import { type AppointmentData, createAppointment } from '../../../../lib/sales-client';
import type { Appointment, Contact } from '../../../../lib/session';
import { useRequestId } from '../../../../lib/use-request-id';
import { ContactPicker } from '../financeiro/picker';
import { CollaboratorPicker } from '../colaboradores/collaborator-picker';

const INVALID_PRICE: ActionResult = {
  ok: false,
  message: 'Informe o valor do serviço em reais, como 80,00, ou deixe em branco.',
};

/** Valor do serviço, `null` se está em branco ou `undefined` se não dá para entender. */
function readPrice(data: FormData): string | null | undefined {
  const typed = text(data, 'amount').trim();
  return typed ? (parseReais(typed) ?? undefined) : null;
}

/** Envia com o valor do serviço; se ele não fizer sentido, nem envia. */
export async function sendPrice(
  data: FormData,
  send: (amount: string | null) => Promise<ActionResult>,
): Promise<ActionResult> {
  const amount = readPrice(data);
  return amount === undefined ? INVALID_PRICE : send(amount);
}

export const readAppointment = (data: FormData): Omit<AppointmentData, 'amount'> => ({
  contactId: text(data, 'contactId') || null,
  collaboratorId: text(data, 'collaboratorId') || null,
  title: text(data, 'title'),
  date: text(data, 'date'),
  start: text(data, 'start'),
  end: text(data, 'end'),
  place: text(data, 'place'),
  notes: text(data, 'notes'),
});

/** Quem pode ser escolhido. */
export interface People {
  companyId: string;
  /** Só os ativos. */
  contacts: Contact[];
  /** Só os ativos. */
  collaborators: Contact[];
}

interface AddAppointmentProps extends People {
  /** Dia que já vem escolhido. */
  date: string;
  /** Colaborador que já vem escolhido. */
  collaboratorId?: string | undefined;
}

export function AddAppointment(props: AddAppointmentProps) {
  const withRequestId = useRequestId();
  return (
    <AddForm
      label="Novo agendamento"
      submit={(data) =>
        sendPrice(data, (amount) =>
          withRequestId((id) =>
            createAppointment(props.companyId, { ...readAppointment(data), amount, id }),
          ),
        )
      }
    >
      <AppointmentFields {...props} />
    </AddForm>
  );
}

export function AppointmentFields({
  companyId,
  contacts,
  collaborators,
  date,
  collaboratorId,
  appointment,
}: AddAppointmentProps & { appointment?: Appointment }) {
  const [start, setStart] = useState(appointment?.start ?? '09:00');
  const [end, setEnd] = useState(appointment?.end ?? '10:00');
  return (
    <>
      <Field
        label="O que vai ser feito?"
        name="title"
        autoComplete="off"
        maxLength={140}
        defaultValue={appointment?.title}
        hint="Por exemplo, Visita técnica."
      />
      <ContactPicker
        companyId={companyId}
        kind="INCOME"
        contacts={contacts}
        current={appointment?.contact ?? null}
      />
      <CollaboratorPicker
        companyId={companyId}
        collaborators={collaborators}
        current={appointment?.collaborator ?? null}
        initial={collaboratorId}
        written={appointment?.assignee ?? null}
      />
      <Field
        label="Dia"
        name="date"
        type="date"
        min="2000-01-01"
        max="2099-12-31"
        defaultValue={date}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Começa às"
          name="start"
          type="time"
          value={start}
          onChange={({ target }) => {
            setStart(target.value);
            // Um término antes do começo não vale: sugere uma hora de duração.
            if (target.value && end <= target.value) setEnd(hourAfter(target.value));
          }}
        />
        <Field
          label="Termina às"
          name="end"
          type="time"
          value={end}
          onChange={({ target }) => setEnd(target.value)}
        />
      </div>
      <PriceField amount={appointment?.amount ?? null} />
      <Field
        label="Local, se quiser"
        name="place"
        autoComplete="off"
        required={false}
        maxLength={200}
        defaultValue={appointment?.place ?? ''}
      />
      <TextAreaField
        label="Observações, se quiser"
        name="notes"
        required={false}
        rows={3}
        maxLength={1000}
        defaultValue={appointment?.notes ?? ''}
      />
    </>
  );
}

export const PriceField = ({ amount }: { amount: string | null }) => (
  <Field
    label="Valor do serviço (R$), se quiser"
    name="amount"
    inputMode="decimal"
    autoComplete="off"
    required={false}
    maxLength={24}
    defaultValue={amount ? typedAmount(amount) : ''}
    hint="Serve para calcular a comissão. Não registra a entrada no Financeiro."
  />
);
