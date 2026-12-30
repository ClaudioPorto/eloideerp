'use client';

import { useState } from 'react';
import { AddForm } from '../../../../components/add-form';
import { Field, text, TextAreaField } from '../../../../components/form';
import { hourAfter } from '../../../../lib/agenda';
import { type AppointmentData, createAppointment } from '../../../../lib/sales-client';
import type { Appointment, Contact, Professional } from '../../../../lib/session';
import { useRequestId } from '../../../../lib/use-request-id';
import { ContactPicker } from '../financeiro/picker';
import { ProfessionalPicker } from '../profissionais/professional-forms';

export const readAppointment = (data: FormData): AppointmentData => ({
  contactId: text(data, 'contactId') || null,
  professionalId: text(data, 'professionalId') || null,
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
  professionals: Professional[];
}

interface AddAppointmentProps extends People {
  /** Dia que já vem escolhido. */
  date: string;
  /** Profissional que já vem escolhido. */
  professionalId?: string | undefined;
}

export function AddAppointment(props: AddAppointmentProps) {
  const withRequestId = useRequestId();
  return (
    <AddForm
      label="Novo agendamento"
      submit={(data) =>
        withRequestId((id) => createAppointment(props.companyId, { ...readAppointment(data), id }))
      }
    >
      <AppointmentFields {...props} />
    </AddForm>
  );
}

export function AppointmentFields({
  companyId,
  contacts,
  professionals,
  date,
  professionalId,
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
      <ProfessionalPicker
        companyId={companyId}
        professionals={professionals}
        current={appointment?.professional ?? null}
        initial={professionalId}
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
