'use client';

import { Eye, MessageCircle, Pencil, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { type Choice, ChoiceField } from '../../../../components/choice-field';
import { FormDialog } from '../../../../components/form-dialog';
import { RowButton } from '../../../../components/row-button';
import { secondaryButtonClass } from '../../../../components/ui';
import { APPOINTMENT_STATUS, confirmationLink, whoServes } from '../../../../lib/agenda';
import { formatLongDay } from '../../../../lib/dates';
import { formatReais } from '../../../../lib/money';
import { changeAppointment } from '../../../../lib/sales-client';
import type { Appointment, AppointmentStatus } from '../../../../lib/session';
import {
  AppointmentFields,
  type People,
  PriceField,
  readAppointment,
  sendPrice,
} from './appointment-form';
import { STATUS_ICONS } from './status-icons';

const CHOICES = Object.entries(APPOINTMENT_STATUS).map(([value, { label }]) => ({
  value,
  label,
  icon: STATUS_ICONS[value as AppointmentStatus],
})) as Choice<AppointmentStatus>[];

interface AppointmentProps extends People {
  appointment: Appointment;
}

type Open = 'status' | 'edit' | 'cancel';

/** Ações na linha da lista. */
export function AppointmentActions(props: AppointmentProps) {
  const { title, status } = props.appointment;
  const [open, setOpen] = useState<Open>();
  return (
    <>
      <RowButton
        icon={Eye}
        label="Ver e mudar a situação"
        item={`de ${title}`}
        onClick={() => setOpen('status')}
      />
      <RowButton icon={Pencil} label="Editar" item={title} onClick={() => setOpen('edit')} />
      {status !== 'CANCELLED' && (
        <RowButton
          icon={Trash2}
          label="Cancelar"
          item={title}
          tone="danger"
          onClick={() => setOpen('cancel')}
        />
      )}
      <AppointmentDialogs {...props} open={open} onOpen={setOpen} />
    </>
  );
}

/** Abre o compromisso a partir do quadro da semana ou dos próximos. */
export function AppointmentButton({
  className,
  children,
  ...props
}: AppointmentProps & { className: string; children: ReactNode }) {
  const [open, setOpen] = useState<Open>();
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen('status')}
        className={className}
      >
        {children}
      </button>
      <AppointmentDialogs {...props} open={open} onOpen={setOpen} />
    </>
  );
}

function AppointmentDialogs({
  companyId,
  appointment,
  contacts,
  collaborators,
  open,
  onOpen,
}: AppointmentProps & { open: Open | undefined; onOpen: (open: Open | undefined) => void }) {
  const { id, title, date } = appointment;
  const close = () => onOpen(undefined);
  if (open === 'edit') {
    return (
      <FormDialog
        title={`Editar ${title}`}
        submitLabel="Salvar"
        submit={(data) =>
          sendPrice(data, (amount) =>
            changeAppointment(companyId, id, { ...readAppointment(data), amount }),
          )
        }
        onClose={close}
      >
        <AppointmentFields
          companyId={companyId}
          contacts={contacts}
          collaborators={collaborators}
          date={date}
          appointment={appointment}
        />
      </FormDialog>
    );
  }
  if (open === 'cancel') {
    return (
      <FormDialog
        title={`Cancelar ${title}`}
        submitLabel="Confirmar cancelamento"
        submit={() => changeAppointment(companyId, id, { status: 'CANCELLED' })}
        onClose={close}
      >
        <p>O agendamento continua na lista como cancelado, e você pode voltar atrás.</p>
      </FormDialog>
    );
  }
  if (open !== 'status') return null;
  const phone = contacts.find((contact) => contact.id === appointment.contact?.id)?.phone;
  return (
    <StatusDialog
      companyId={companyId}
      appointment={appointment}
      confirmation={appointment.status === 'PENDING' ? confirmationLink(appointment, phone) : null}
      onEdit={() => onOpen('edit')}
      onClose={close}
    />
  );
}

interface StatusDialogProps {
  companyId: string;
  appointment: Appointment;
  /** Conversa no WhatsApp, se ainda falta confirmar e há um celular. */
  confirmation: string | null;
  onEdit: () => void;
  onClose: () => void;
}

function StatusDialog({
  companyId,
  appointment,
  confirmation,
  onEdit,
  onClose,
}: StatusDialogProps) {
  const { id, title, contact, date, start, end, place, notes, amount, commissionPaid } =
    appointment;
  const [status, setStatus] = useState(appointment.status);
  // Ao concluir com alguém do cadastro, o valor é a base da comissão.
  const asksPrice = status === 'DONE' && appointment.collaborator !== null && !commissionPaid;
  const details = [
    ['Cliente', contact?.name],
    ['Quando', `${formatLongDay(date)}, das ${start} às ${end}`],
    ['Local', place],
    ['Quem atende', whoServes(appointment)],
    ['Valor do serviço', amount && formatReais(amount)],
    ['Observações', notes],
  ].filter(([, value]) => value);
  return (
    <FormDialog
      title={title}
      submitLabel="Salvar situação"
      submit={(data) =>
        asksPrice
          ? sendPrice(data, (price) => changeAppointment(companyId, id, { status, amount: price }))
          : changeAppointment(companyId, id, { status })
      }
      onClose={onClose}
    >
      <dl className="flex flex-col gap-2 wrap-anywhere">
        {details.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-primaria">{label}</dt>
            <dd className="whitespace-pre-line">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-3">
        {confirmation && (
          <a
            href={confirmation}
            target="_blank"
            rel="noreferrer"
            className={`${secondaryButtonClass} flex-1`}
          >
            <MessageCircle aria-hidden="true" className="size-5 shrink-0 text-sucesso" />
            Pedir confirmação no WhatsApp
          </a>
        )}
        <button type="button" onClick={onEdit} className={`${secondaryButtonClass} flex-1`}>
          <Pencil aria-hidden="true" className="size-5 shrink-0" />
          Editar
        </button>
      </div>
      <ChoiceField
        label="Situação"
        name="status"
        choices={CHOICES}
        value={status}
        onChange={setStatus}
      />
      {asksPrice && <PriceField amount={amount} />}
      {commissionPaid && (
        <p className="text-sm">
          A comissão deste serviço já foi paga. Para mudar a situação, o valor ou quem atende,
          desfaça antes o pagamento em Cadastros, Colaboradores.
        </p>
      )}
    </FormDialog>
  );
}
