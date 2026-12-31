import { Clock } from 'lucide-react';
import { Fragment } from 'react';
import { Panel } from '../../../../../components/panel';
import { SummaryList, TotalBox } from '../../../../../components/summary';
import { linkClass } from '../../../../../components/ui';
import { formatHours, rateLines, suggestedPlan, WORK_AS } from '../../../../../lib/hourly-rate';
import { formatReais } from '../../../../../lib/money';
import {
  type Company,
  type Contact,
  getHourlyRate,
  getRecurringTitles,
  type HourlyRate,
} from '../../../../../lib/session';
import { HourlyRateForm } from './hourly-rate-form';

interface HourlyRatePanelProps {
  company: Company;
  collaborator: Contact;
  /** Ano de hoje, "2027". */
  year: string;
}

/** Quanto o terceiro precisa cobrar por hora para ganhar o que deseja. */
export async function HourlyRatePanel({ company, collaborator, year }: HourlyRatePanelProps) {
  const [rate, recurring] = await Promise.all([
    getHourlyRate(company.id, collaborator.id),
    getRecurringTitles(company.id),
  ]);
  return (
    <Panel icon={Clock} title="Valor da hora">
      {rate ? (
        <Result rate={rate} year={year} />
      ) : (
        <p>
          Informe quanto {collaborator.name} quer ganhar por mês, os dias e as horas de trabalho. A
          conta mostra os encargos, quanto guardar e quanto cobrar por hora.
        </p>
      )}
      {!collaborator.archived && (
        <HourlyRateForm
          companyId={company.id}
          collaboratorId={collaborator.id}
          label={rate ? 'Refazer a conta' : 'Calcular valor da hora'}
          plan={rate?.plan ?? suggestedPlan(collaborator, recurring)}
        />
      )}
    </Panel>
  );
}

function Result({ rate, year }: { rate: NonNullable<HourlyRate>; year: string }) {
  const { plan, result } = rate;
  const isMei = plan.workAs === 'MEI';
  const isOldTable = !isMei && result.tablesYear < Number(year);
  return (
    <>
      <TotalBox label="Cobrar por hora" value={formatReais(result.hourly)} />
      <p>
        De cada hora, {formatReais(result.payPerHour)} ficam para a pessoa. O resto paga os
        encargos, os gastos e o que ela guarda.
      </p>
      <SummaryList
        items={[
          [
            'Trabalho no mês',
            `${plan.daysPerMonth} ${plan.daysPerMonth === 1 ? 'dia' : 'dias'} de ${formatHours(plan.hoursPerDay)} h`,
          ],
          ['Horas no mês', `${formatHours(result.hours)} h`],
          ['Cobrar por dia', formatReais(result.daily)],
          ['Como trabalha', WORK_AS[plan.workAs]],
        ]}
      />
      <h3 className="font-semibold">Para onde vai o dinheiro do mês</h3>
      <SummaryList items={rateLines(rate)} />
      <TotalBox label="Cobrar por mês" value={formatReais(result.total)} />
      {isMei && result.isAboveMeiLimit && (
        <p className="rounded-xl bg-alerta-claro px-4 py-3">
          Cobrando isso, a pessoa passa do limite do MEI, de {formatReais(result.meiAnnualLimit)}{' '}
          por ano. Confira com um contador.
        </p>
      )}
      <div className="flex flex-col gap-2 text-sm">
        <p>
          As férias e o 13º são guardados em 11 meses de trabalho, para a pessoa parar um mês por
          ano e receber como um empregado: o mês parado, mais um terço, e o 13º.
        </p>
        {isMei ? (
          <p>
            O DAS é a guia mensal do MEI que presta serviço e já inclui o INSS. Não entra o imposto
            de renda, que pode existir para quem ganha mais.
          </p>
        ) : (
          <>
            <p>
              {result.withheld
                ? 'Você desconta o INSS do pagamento e recolhe no nome da pessoa.'
                : 'A pessoa paga o próprio INSS. Pode haver um plano mais barato, de 11% do salário mínimo, com menos direitos na aposentadoria.'}{' '}
              Não entra o ISS, que depende da cidade.
            </p>
            <p>
              Como MEI, ela pagaria só o DAS, de {formatReais(result.meiDas)} por mês, no lugar do
              INSS. Nem toda atividade pode ser MEI.
            </p>
          </>
        )}
        {isOldTable && (
          <p>
            O teto do INSS e a tabela do imposto de renda usados aqui são os de {result.tablesYear}.
          </p>
        )}
        <p>
          É uma estimativa, ainda sem revisão de contador. Regras:{' '}
          {result.sources.map(({ name, url }, index) => (
            <Fragment key={url}>
              {index > 0 && '; '}
              <a href={url} className={linkClass}>
                {name}
              </a>
            </Fragment>
          ))}
          .
        </p>
      </div>
    </>
  );
}
