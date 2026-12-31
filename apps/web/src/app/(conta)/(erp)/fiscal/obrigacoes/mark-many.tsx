'use client';

import { useState } from 'react';
import type { ActionResult } from '../../../../../lib/api-client';
import { Field, SelectField, text } from '../../../../../components/form';
import { FormDialog } from '../../../../../components/form-dialog';
import { primaryButtonClass, secondaryButtonClass } from '../../../../../components/ui';
import { markObligations } from '../../../../../lib/fiscal-client';
import { doneWord, dueOrToday } from '../../../../../lib/obligations';
import type { Obligation } from '../../../../../lib/session';

interface MarkManyProps {
  companyId: string;
  selected: Obligation[];
  today: string;
  onDone: () => void;
}

/** Registra ou desfaz tudo o que foi marcado na lista. */
export function MarkMany({ companyId, selected, today, onDone }: MarkManyProps) {
  const [open, setOpen] = useState<'mark' | 'undo'>();
  const toMark = selected.filter(({ doneOn }) => !doneOn);
  const toUndo = selected.filter(({ doneOn }) => doneOn);
  const markLabel = `Marcar ${toMark.length} como ${doneWord(toMark)}`;
  const undoLabel = `Desfazer ${toUndo.length} ${toUndo.length === 1 ? 'registro' : 'registros'}`;

  const finish = async (result: Promise<ActionResult>) => {
    const { ok } = await result;
    if (ok) onDone();
    return result;
  };
  const close = () => setOpen(undefined);
  return (
    <>
      {toUndo.length > 0 && (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen('undo')}
          className={secondaryButtonClass}
        >
          {undoLabel}
        </button>
      )}
      {toMark.length > 0 && (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen('mark')}
          className={primaryButtonClass}
        >
          {markLabel}
        </button>
      )}
      {open === 'mark' && (
        <FormDialog
          title={markLabel}
          submitLabel="Salvar"
          submit={(data) => {
            const day = text(data, 'doneOn');
            return finish(
              markObligations(companyId, toMark, (item) => day || dueOrToday(item, today)),
            );
          }}
          onClose={close}
        >
          <DayChoice today={today} />
          <p className="text-sm">
            Isto só atualiza esta lista. Não cria despesa no Financeiro nem muda o seu saldo.
          </p>
        </FormDialog>
      )}
      {open === 'undo' && (
        <FormDialog
          title={undoLabel}
          submitLabel="Confirmar"
          submit={() => finish(markObligations(companyId, toUndo, () => null))}
          onClose={close}
        >
          <p>Voltam a ficar em aberto aqui. Nada muda na Receita Federal.</p>
        </FormDialog>
      )}
    </>
  );
}

function DayChoice({ today }: { today: string }) {
  const [when, setWhen] = useState('due');
  return (
    <>
      <SelectField
        label="Em que dia?"
        name="when"
        options={{ due: 'No vencimento de cada uma', same: 'Todas no mesmo dia' }}
        value={when}
        onChange={(event) => setWhen(event.target.value)}
        hint={
          when === 'due'
            ? 'Para quando você não lembra os dias. O que ainda não venceu fica com a data de hoje.'
            : undefined
        }
      />
      {when === 'same' && (
        <Field label="Dia" name="doneOn" type="date" max={today} defaultValue={today} />
      )}
    </>
  );
}
