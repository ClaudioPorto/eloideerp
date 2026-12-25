'use client';

import { Field, text } from '../../../../../components/form';
import { RegistryActions } from '../../../../../components/registry-actions';
import { changeCard } from '../../../../../lib/financial-client';
import type { Card } from '../../../../../lib/session';

export const readCard = (data: FormData) => ({
  name: text(data, 'name'),
  closingDay: Number(text(data, 'closingDay')),
  dueDay: Number(text(data, 'dueDay')),
});

export function CardActions({ companyId, card }: { companyId: string; card: Card }) {
  return (
    <RegistryActions
      name={card.name}
      archived={card.archived}
      editLabel="Editar"
      submitLabel="Salvar"
      submit={(data) => changeCard(companyId, card.id, readCard(data))}
      archive={(archived) => changeCard(companyId, card.id, { archived })}
    >
      <CardFields card={card} />
      <p className="text-sm">Os dias novos valem para as próximas compras.</p>
    </RegistryActions>
  );
}

/** Não pede o número: ele não é necessário para acompanhar as faturas. */
export function CardFields({ card }: { card?: Card }) {
  return (
    <>
      <Field
        label="Nome do cartão"
        name="name"
        autoComplete="off"
        autoFocus
        maxLength={60}
        defaultValue={card?.name}
        hint="Um apelido, como o nome do banco. Não informe o número."
      />
      <DayField label="Dia do fechamento" name="closingDay" value={card?.closingDay} />
      <DayField label="Dia do vencimento" name="dueDay" value={card?.dueDay} />
    </>
  );
}

function DayField({ label, name, value }: { label: string; name: string; value?: number }) {
  return (
    <Field
      label={label}
      name={name}
      type="number"
      inputMode="numeric"
      autoComplete="off"
      min={1}
      max={31}
      defaultValue={value}
    />
  );
}
