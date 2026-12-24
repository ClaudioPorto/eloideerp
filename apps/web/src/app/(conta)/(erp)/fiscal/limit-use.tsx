import { linkClass } from '../../../../components/ui';
import { limitHeadline } from '../../../../lib/mei-limit';
import { formatReais } from '../../../../lib/money';
import type { MeiLimit } from '../../../../lib/session';

interface LimitUseProps {
  limit: MeiLimit | null;
  revenue: string;
  year: number;
}

/** O quanto do limite do MEI foi usado. Só informa: não muda o perfil da empresa. */
export function LimitUse({ limit, revenue, year }: LimitUseProps) {
  return (
    <section aria-labelledby="limite" className="flex flex-col gap-4">
      <h2 id="limite" className="text-xl font-semibold">
        Limite do MEI em {year}
      </h2>
      {limit ? <Use limit={limit} revenue={revenue} year={year} /> : <NoLimit />}
    </section>
  );
}

function NoLimit() {
  return <p>Sem limite para mostrar: a empresa não era MEI no fim deste ano.</p>;
}

function Use({ limit, revenue, year }: LimitUseProps & { limit: MeiLimit }) {
  const { amount, months, status, usedPercent, remaining, legalBasis, sourceUrl } = limit;
  const exceeded = status === 'EXCEEDED' || status === 'EXCEEDED_TOLERANCE';
  return (
    <>
      <div
        className={`flex flex-col gap-3 rounded-lg p-4 ${status === 'WITHIN' ? 'bg-areia' : 'border-2 border-acao'}`}
      >
        <p className="font-semibold">{limitHeadline(limit)}</p>
        <div
          aria-hidden
          className="h-3 overflow-hidden rounded-full border border-primaria bg-fundo"
        >
          <div
            className={`h-full ${exceeded ? 'bg-acao' : 'bg-primaria'}`}
            style={{ width: `${Math.min(Number(usedPercent), 100)}%` }}
          />
        </div>
        <p>
          {formatReais(revenue)} de {formatReais(amount)}.
          {!exceeded && ` Ainda cabem ${formatReais(remaining)}.`}
        </p>
        {months < 12 && (
          <p>
            No ano de abertura, o limite é proporcional: {months} {months === 1 ? 'mês' : 'meses'}{' '}
            de atividade.
          </p>
        )}
      </div>
      {exceeded && <Consequences limit={limit} year={year} />}
      <p className="text-sm">
        Não vale para caminhoneiro autônomo, que tem outro limite. Fonte:{' '}
        <a href={sourceUrl} className={linkClass}>
          {legalBasis}
        </a>
        .
      </p>
    </>
  );
}

/** Perguntas e respostas do MEI (Receita Federal), 6.4 e 6.8, consultadas em 24/12/2026. */
function Consequences({ limit, year }: { limit: MeiLimit; year: number }) {
  const { status, tolerancePercent, months } = limit;
  return (
    <div className="flex flex-col gap-2">
      <p>
        {status === 'EXCEEDED'
          ? `O excesso é de até ${tolerancePercent}%. Pela regra geral, a empresa deixa de ser MEI em 1º de janeiro de ${year + 1} e paga a diferença de imposto sobre o que passou.`
          : `O excesso é maior que ${tolerancePercent}%. Pela regra geral, a empresa deixa de ser MEI desde ${months < 12 ? 'a abertura' : `1º de janeiro de ${year}`}, e os impostos do período são recalculados.`}
      </p>
      {year === 2026 && (
        <p>
          Em 2026 há uma transição: quem faturou até R$ 110.000,00 pode seguir como MEI em 2027, mas
          alguns casos exigem um pedido em janeiro. Confira no Portal do Simples Nacional.
        </p>
      )}
      <p>
        A saída precisa ser comunicada à Receita Federal até o último dia útil do mês seguinte ao do
        excesso. O EloideERP não faz essa comunicação nem muda o seu cadastro. Fale com um contador.
      </p>
    </div>
  );
}
