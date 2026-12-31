'use client';

import {
  ArrowRightLeft,
  CheckCheck,
  CircleCheck,
  CirclePlus,
  EyeOff,
  HandCoins,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { type Choice, ChoiceField } from '../../../../../components/choice-field';
import { Field, SelectField, text } from '../../../../../components/form';
import { FormDialog } from '../../../../../components/form-dialog';
import { InlineForm } from '../../../../../components/inline-form';
import { linkClass, primaryButtonClass, rowActionClass } from '../../../../../components/ui';
import type { ActionResult } from '../../../../../lib/api-client';
import {
  deleteStatement,
  ignoreLine,
  matchLines,
  registerLine,
  reopenLine,
  settleWithLine,
  transferLine,
} from '../../../../../lib/bank-client';
import { formatDate } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import type { Account, BankLine, Category, Contact } from '../../../../../lib/session';
import { useRequestId } from '../../../../../lib/use-request-id';
import { byId } from '../options';
import { CategoryPicker, ContactPicker } from '../picker';

export interface LineOptions {
  companyId: string;
  /** As outras contas ativas, com o caixa. */
  otherAccounts: Account[];
  /** Só os ativos. */
  categories: Category[];
  contacts: Contact[];
  hasCards: boolean;
}

interface LineProps {
  options: LineOptions;
  line: BankLine;
}

const nameOf = ({ description, amount, date }: BankLine) =>
  `${description}, ${formatReais(amount)}, ${formatDate(date)}`;

export function LineActions({ options, line }: LineProps) {
  if (line.status === 'PENDING') {
    return (
      <>
        {line.suggestedId && <ConfirmLine options={options} line={line} />}
        <ResolveLine options={options} line={line} />
      </>
    );
  }
  return (
    <InlineForm
      label="Desfazer"
      item={nameOf(line)}
      look="reverse"
      submitLabel="Desfazer a conferência"
      submit={() => reopenLine(options.companyId, line.id)}
    >
      <p>
        O movimento volta para o que falta conferir.
        {line.record && ' O registro continua no Financeiro; se ele estiver errado, estorne-o lá.'}
      </p>
    </InlineForm>
  );
}

/** Aceita a sugestão com um toque só: não cria nada e pode ser desfeito. */
function ConfirmLine({ options: { companyId }, line }: LineProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <>
      <button
        type="button"
        aria-label={`Confirmar ${nameOf(line)}`}
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setError(undefined);
          const result = await matchLines(companyId, suggestedMatches([line]));
          setPending(false);
          if (result.ok) router.refresh();
          else setError(result.message);
        }}
        className={rowActionClass}
      >
        {pending ? 'Aguarde…' : 'Confirmar'}
      </button>
      <p role="alert" className="text-sm font-medium text-acao empty:hidden">
        {error}
      </p>
    </>
  );
}

const suggestedMatches = (lines: BankLine[]) =>
  lines.flatMap(({ id, suggestedId, records }) =>
    records
      .filter((record) => record.id === suggestedId)
      .map(({ kind, id: recordId }) => ({ lineId: id, kind, recordId })),
  );

/** Aceita de uma vez tudo o que o sistema reconheceu, depois de mostrar a lista. */
export function ConfirmSuggestions({ companyId, lines }: { companyId: string; lines: BankLine[] }) {
  const [open, setOpen] = useState(false);
  const label = `Confirmar ${lines.length} sugestões`;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={primaryButtonClass}
      >
        <CheckCheck aria-hidden="true" className="size-5 shrink-0" />
        {label}
      </button>
      {open && (
        <FormDialog
          title={label}
          submitLabel="Está certo, confirmar"
          submit={() => matchLines(companyId, suggestedMatches(lines))}
          onClose={() => setOpen(false)}
        >
          <p>Cada movimento do banco e o registro que parece ser o mesmo:</p>
          <ul className="flex flex-col divide-y divide-areia">
            {lines.map(({ id, date, amount, description, suggestedId, records }) => {
              const record = records.find((item) => item.id === suggestedId);
              return (
                <li key={id} className="py-2 text-sm wrap-anywhere">
                  <p className="font-semibold">
                    {formatReais(amount)} em {formatDate(date)}
                  </p>
                  <p>No banco: {description}</p>
                  {record && (
                    <p>
                      Aqui: {record.description}, {formatDate(record.date)}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </FormDialog>
      )}
    </>
  );
}

type Answer = 'record' | 'title' | 'entry' | 'transfer' | 'ignore';

/** Pergunta o que foi o movimento. Só oferece o que serve para ele. */
function ResolveLine({ options, line }: LineProps) {
  const [open, setOpen] = useState(false);
  const label = line.suggestedId ? 'Não é este' : 'Dizer o que foi';
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${label}: ${nameOf(line)}`}
        onClick={() => setOpen(true)}
        className={line.suggestedId ? `${linkClass} min-h-11 text-sm` : rowActionClass}
      >
        {label}
      </button>
      {open && <ResolveDialog options={options} line={line} onClose={() => setOpen(false)} />}
    </>
  );
}

function ResolveDialog({ options, line, onClose }: LineProps & { onClose: () => void }) {
  const { companyId, otherAccounts, categories, contacts, hasCards } = options;
  const { id: lineId, amount, date, description, records, titles } = line;
  const isIncome = !amount.startsWith('-');
  const withRequestId = useRequestId();
  const [answer, setAnswer] = useState<Answer>(
    records.length > 0 ? 'record' : titles.length > 0 ? 'title' : 'entry',
  );
  const choices: Choice<Answer>[] = [
    ...(records.length > 0
      ? [
          {
            value: 'record' as const,
            label: 'Já registrei',
            hint: 'Escolha qual é',
            icon: CircleCheck,
          },
        ]
      : []),
    ...(titles.length > 0
      ? [
          {
            value: 'title' as const,
            label: isIncome ? 'Era para receber' : 'Era para pagar',
            hint: 'Dá baixa na conta em aberto',
            icon: HandCoins,
          },
        ]
      : []),
    {
      value: 'entry',
      label: isIncome ? 'Entrada nova' : 'Saída nova',
      hint: 'Registra agora',
      icon: CirclePlus,
    },
    ...(otherAccounts.length > 0
      ? [
          {
            value: 'transfer' as const,
            label: 'Entre minhas contas',
            hint: 'Só mudou de lugar',
            icon: ArrowRightLeft,
          },
        ]
      : []),
    { value: 'ignore', label: 'Não registrar', hint: 'Só tira da lista', icon: EyeOff },
  ];

  function submit(data: FormData): Promise<ActionResult> {
    if (answer === 'ignore') return ignoreLine(companyId, lineId);
    if (answer === 'record') {
      const record = records.find(({ id }) => id === text(data, 'recordId'))!;
      return matchLines(companyId, [{ lineId, kind: record.kind, recordId: record.id }]);
    }
    return withRequestId((id) => {
      if (answer === 'title') {
        return settleWithLine(companyId, lineId, { id, titleId: text(data, 'titleId') });
      }
      if (answer === 'transfer') {
        return transferLine(companyId, lineId, {
          id,
          otherAccountId: text(data, 'otherAccountId'),
        });
      }
      return registerLine(companyId, lineId, {
        id,
        categoryId: text(data, 'categoryId'),
        contactId: text(data, 'contactId') || null,
        description: text(data, 'description'),
      });
    });
  }

  return (
    <FormDialog
      title="O que foi este valor?"
      submitLabel="Salvar"
      submit={submit}
      onClose={onClose}
    >
      <p className="wrap-anywhere">
        <strong>{formatReais(amount)}</strong> em {formatDate(date)}
        <br />
        No banco: {description}
      </p>
      <ChoiceField
        label="Escolha uma opção"
        name="answer"
        choices={choices}
        value={answer}
        onChange={setAnswer}
      />
      {answer === 'record' && (
        <SelectField
          label="Qual registro?"
          name="recordId"
          options={Object.fromEntries(
            records.map((record) => [
              record.id,
              `${formatDate(record.date)}: ${record.description}`,
            ]),
          )}
        />
      )}
      {answer === 'title' && (
        <SelectField
          label="Qual conta?"
          name="titleId"
          options={Object.fromEntries(
            titles.map((title) => [
              title.id,
              `${title.description}${title.contact ? `, ${title.contact.name}` : ''}, vence em ${formatDate(title.date)}`,
            ]),
          )}
          hint={`Fica como ${isIncome ? 'recebida' : 'paga'} em ${formatDate(date)}.`}
        />
      )}
      {answer === 'entry' && (
        <>
          <Field
            label="Descrição"
            name="description"
            autoComplete="off"
            maxLength={140}
            defaultValue={description.slice(0, 140)}
          />
          <CategoryPicker
            companyId={companyId}
            kind={isIncome ? 'INCOME' : 'EXPENSE'}
            categories={categories}
          />
          <ContactPicker
            companyId={companyId}
            kind={isIncome ? 'INCOME' : 'EXPENSE'}
            contacts={contacts}
          />
          {!isIncome && hasCards && (
            <p className="text-sm">
              É a fatura do cartão? Não registre aqui, para a compra não contar duas vezes. Pague a
              fatura em{' '}
              <Link href="/financeiro/cartoes" className={linkClass}>
                Faturas dos cartões
              </Link>{' '}
              e volte: o pagamento aparece em “Já registrei”.
            </p>
          )}
        </>
      )}
      {answer === 'transfer' && (
        <SelectField
          label={isIncome ? 'De qual conta veio?' : 'Para qual conta foi?'}
          name="otherAccountId"
          options={byId(otherAccounts)}
          hint="Não conta como receita nem despesa."
        />
      )}
      {answer === 'ignore' && (
        <p>Nada muda no Financeiro, e o saldo daqui pode ficar diferente do saldo do banco.</p>
      )}
    </FormDialog>
  );
}

export function DeleteStatement({
  companyId,
  id,
  period,
}: {
  companyId: string;
  id: string;
  /** Como "de 01/01/2025 a 31/01/2025". */
  period: string;
}) {
  return (
    <InlineForm
      label="Apagar extrato"
      item={period}
      look="cancel"
      submitLabel="Apagar"
      submit={() => deleteStatement(companyId, id)}
    >
      <p>
        Use se importou na conta errada. Os movimentos deste extrato saem desta tela, e o que você
        já registrou no Financeiro continua lá. Depois, você pode importar de novo.
      </p>
    </InlineForm>
  );
}
