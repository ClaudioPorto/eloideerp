import { Calculator } from 'lucide-react';
import { Panel } from '../../../../components/panel';
import { SummaryList, TotalBox } from '../../../../components/summary';
import { linkClass } from '../../../../components/ui';
import { formatReais } from '../../../../lib/money';
import type { CollaboratorCost, TeamCosts } from '../../../../lib/session';
import { costLines, employeesWarning, salaryWarnings, teamTotal } from '../../../../lib/team-costs';

const Warning = ({ children }: { children: string }) => (
  <p className="rounded-xl bg-alerta-claro px-4 py-3">{children}</p>
);

const Unsupported = () => (
  <p>
    Por enquanto, o cálculo dos encargos vale para MEI e Simples Nacional. Sem um desses perfis na
    empresa, confira os valores com o seu contador.
  </p>
);

/** Quanto a equipe toda custa por mês. */
export function TeamCostPanel({ costs }: { costs: TeamCosts }) {
  const sumOf = (bond: CollaboratorCost['bond']) =>
    formatReais(teamTotal({ items: costs.items.filter((item) => item.bond === bond) }));
  const warning = employeesWarning(costs);
  if (costs.regime !== 'UNSUPPORTED' && costs.items.length === 0) return null;
  return (
    <Panel icon={Calculator} title="Custo da equipe por mês">
      {costs.regime === 'UNSUPPORTED' ? (
        <Unsupported />
      ) : (
        <>
          <SummaryList
            items={[
              ['CLT, com os encargos', sumOf('EMPLOYEE')],
              ['Comissão de terceiros, últimos 30 dias', sumOf('COMMISSION')],
            ]}
          />
          <TotalBox label="Total estimado" value={formatReais(teamTotal(costs))} />
          {warning && <Warning>{warning}</Warning>}
          <p className="text-sm">Toque no nome da pessoa para ver a conta de cada valor.</p>
        </>
      )}
    </Panel>
  );
}

/** A conta de quanto uma pessoa custa por mês. */
export function CollaboratorCostPanel({
  costs,
  collaboratorId,
}: {
  costs: TeamCosts;
  collaboratorId: string;
}) {
  const cost = costs.items.find((item) => item.collaboratorId === collaboratorId);
  if (!cost && costs.regime !== 'UNSUPPORTED') return null;
  return (
    <Panel icon={Calculator} title="Quanto custa por mês">
      {cost ? <Cost cost={cost} costs={costs} /> : <Unsupported />}
    </Panel>
  );
}

function Cost({ cost, costs }: { cost: CollaboratorCost; costs: TeamCosts }) {
  const { rule, regime } = costs;
  const isEmployee = cost.bond === 'EMPLOYEE';
  if (isEmployee && Number(cost.salary) === 0) {
    return <p>Registre o salário em “Todo mês” para ver o custo com os encargos.</p>;
  }
  return (
    <>
      <SummaryList items={costLines(cost, costs)} />
      <TotalBox label="Custo estimado" value={formatReais(cost.total)} />
      {salaryWarnings(cost, costs).map((warning) => (
        <Warning key={warning}>{warning}</Warning>
      ))}
      <div className="flex flex-col gap-2 text-sm">
        {isEmployee ? (
          <>
            <p>
              O 13º e o adicional de férias são pagos uma vez por ano. Aqui aparecem divididos por
              12, para você guardar um pouco todo mês. O FGTS{regime === 'MEI' && ' e o INSS'}{' '}
              também
              {regime === 'MEI' ? ' incidem' : ' incide'} sobre eles.
            </p>
            {regime === 'SIMPLES' && (
              <p>
                No Simples Nacional, o INSS da empresa já vem no DAS. No Anexo IV (construção,
                limpeza, vigilância e advocacia), ele é pago à parte e não está nesta conta.
              </p>
            )}
            <p>
              Não entram vale-transporte, benefícios, horas extras nem a multa do FGTS na demissão
              sem justa causa. O INSS que se desconta do empregado sai do salário dele e não aumenta
              o seu custo.
            </p>
          </>
        ) : (
          <p>
            Com terceiro, você não paga FGTS, 13º nem férias: o custo é a comissão. Se ele não tiver
            CNPJ, pode haver INSS a descontar do pagamento dele. Se tiver horário fixo e receber
            ordens como um empregado, a lei pode tratar como CLT.
          </p>
        )}
        <p>
          É uma estimativa, ainda sem revisão de contador, e não substitui a folha de pagamento.
          {isEmployee && (
            <>
              {' '}
              Regras: {rule.legalBasis}. Salário mínimo:{' '}
              <a href={rule.sourceUrl} className={linkClass}>
                {rule.sourceName}
              </a>
              .
            </>
          )}
        </p>
      </div>
    </>
  );
}
