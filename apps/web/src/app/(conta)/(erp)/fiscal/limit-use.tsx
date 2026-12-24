import { LimitBar } from '../../../../components/limit-bar';
import { cardClass, linkClass } from '../../../../components/ui';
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
  const { months, status, legalBasis, sourceUrl } = limit;
  const exceeded = status === 'EXCEEDED' || status === 'EXCEEDED_TOLERANCE';
  return (
    <>
      <div
        className={`flex flex-col gap-3 ${cardClass} ${status === 'WITHIN' ? '' : 'border-2 border-acao'}`}
      >
        <LimitBar limit={limit} revenue={revenue} />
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
