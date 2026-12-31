'use client';

import { FileUp } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FormDialog } from '../../../../../components/form-dialog';
import { Field, SelectField, text } from '../../../../../components/form';
import { primaryButtonClass } from '../../../../../components/ui';
import type { ActionResult } from '../../../../../lib/api-client';
import { type ImportedStatement, importStatement } from '../../../../../lib/bank-client';
import type { Account } from '../../../../../lib/session';
import {
  type ReadStatement,
  UnreadableStatementError,
} from '../../../../../lib/statement-reader/types';
import { useRequestId } from '../../../../../lib/use-request-id';
import { byId } from '../options';

interface ImportStatementProps {
  companyId: string;
  /** Pelo menos uma. */
  accounts: Account[];
  /** A que a tela mostra. */
  accountId: string;
}

/** Conferido em 31/12/2026 na ajuda da Concil, que não traz o Banrisul; a Conta Azul diz que ele tem OFX. */
const WHERE_TO_FIND = [
  [
    'Caixa',
    'Minha Conta > Extrato por Período. Marque “Gerar Arquivo para Gerenciadores Financeiros” e escolha OFX.',
  ],
  ['Banrisul', 'Abra o extrato da conta e procure a opção de salvar em OFX ou Money.'],
  ['Santander', 'Conta Corrente > Extrato (Money) > Exportar > Money 2000 ou superior.'],
  ['Itaú', 'Ir para extrato > Salvar em outros formatos > OFX/Money 2000.'],
  ['Banco do Brasil', 'Conta Corrente > Extrato > Salvar > Money 2000+ (ofx).'],
  [
    'Bradesco',
    'Saldos e Extratos > Extrato Mensal/Por Período > Salvar como arquivo > OFX (Money 2000 em diante).',
  ],
  ['Sicredi', 'Extrato > escolha o período > Pesquisar > Gerar OFX.'],
  ['Sicoob', 'Consultas > Extratos > Conta Corrente > Formato OFX.'],
  ['Inter', 'Conta Digital > Extrato > escolha o período > Consultar > Exportar OFX.'],
  ['Nubank', 'No aplicativo, exporte o extrato da conta: o arquivo OFX chega no seu e-mail.'],
] as const;

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

function summarize({ added, repeated, skipped }: ImportedStatement): string {
  return [
    added > 0
      ? `Extrato importado: ${count(added, 'movimento novo', 'movimentos novos')}.`
      : 'Nada de novo neste extrato.',
    repeated > 0 && `${count(repeated, 'já estava aqui', 'já estavam aqui')}.`,
    skipped > 0 &&
      `${count(skipped, 'ficou de fora', 'ficaram de fora')}, por ser de antes do saldo inicial da conta ou de um dia futuro.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Lê o arquivo do banco no próprio aparelho e envia só os movimentos. */
export function ImportStatement({ companyId, accounts, accountId }: ImportStatementProps) {
  const router = useRouter();
  const withRequestId = useRequestId();
  const [open, setOpen] = useState(false);
  const [imported, setImported] = useState<string>();

  async function submit(data: FormData): Promise<ActionResult> {
    const file = data.get('file');
    if (!(file instanceof File) || file.size === 0) {
      return { ok: false, message: 'Escolha o arquivo do extrato.' };
    }
    let statement: ReadStatement;
    try {
      const { readStatement } = await import('../../../../../lib/statement-reader/read');
      statement = readStatement(await file.arrayBuffer());
    } catch (error) {
      const isKnown = error instanceof UnreadableStatementError;
      return {
        ok: false,
        message: isKnown ? error.message : 'Não foi possível ler este arquivo. Baixe-o de novo.',
      };
    }
    const chosen = text(data, 'accountId');
    const result = await withRequestId((id) =>
      importStatement(companyId, { ...statement, id, accountId: chosen }, (summary) =>
        setImported(summarize(summary)),
      ),
    );
    if (result.ok) router.push(`/financeiro/extrato?conta=${chosen}`);
    return result;
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={primaryButtonClass}
      >
        <FileUp aria-hidden="true" className="size-5 shrink-0" />
        Importar extrato
      </button>
      <p role="status" className="w-0 min-w-full font-medium empty:hidden">
        {imported}
      </p>
      {open && (
        <FormDialog
          title="Importar extrato"
          submitLabel="Importar"
          submit={submit}
          onClose={() => setOpen(false)}
        >
          <SelectField
            label="De qual conta é o extrato?"
            name="accountId"
            options={byId(accounts)}
            defaultValue={accountId}
          />
          <Field
            label="Arquivo do banco"
            name="file"
            type="file"
            accept=".ofx,.csv,.txt,application/x-ofx,text/csv,text/plain"
            hint="De qualquer banco: OFX, de preferência, ou CSV. Alguns chamam o OFX de “Money”."
          />
          <details>
            <summary className="min-h-11 cursor-pointer py-2 font-medium text-acao">
              Onde achar no seu banco
            </summary>
            <dl className="grid max-h-64 gap-3 overflow-y-auto text-sm" tabIndex={0}>
              {WHERE_TO_FIND.map(([bank, path]) => (
                <div key={bank}>
                  <dt className="font-semibold">{bank}</dt>
                  <dd>{path}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-sm">
              Quase sempre é no site do banco, pelo computador. Os nomes podem mudar.
            </p>
          </details>
          <p className="text-sm">
            O arquivo é lido no seu aparelho. Só os movimentos (data, valor e descrição) e o saldo
            são guardados.
          </p>
        </FormDialog>
      )}
    </>
  );
}
