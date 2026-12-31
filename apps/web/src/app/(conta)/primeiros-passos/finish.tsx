import { Check, CircleAlert, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { linkClass, primaryButtonClass } from '../../../components/ui';
import {
  mainVehicle,
  missingSteps,
  type PathOf,
  type SetupData,
  type SetupStep,
  stepPath,
  usesShifts,
} from '../../../lib/setup';
import { GoalSummary } from '../../../components/goal-summary';
import type { DriverGoal } from '../../../lib/session';
import { CostSoFar } from './cost-so-far';
import { GuideFrame } from './guide-frame';
import { StepLink } from './step-link';

/** O que ficou pronto, o que falta e por onde começar. */
export function Finish({ data, steps }: { data: SetupData; steps: SetupStep[] }) {
  const missing = missingSteps(steps);
  const blocked = missing.some(({ need }) => need === 'required');
  const vehicle = mainVehicle(data.vehicles);
  const hasVehicle = steps.some(({ id }) => id === 'veiculo');
  return (
    <GuideFrame
      steps={steps}
      title={
        blocked
          ? 'Falta pouco para começar'
          : missing.length > 0
            ? 'Já dá para começar'
            : 'Tudo pronto para começar'
      }
      intro={
        blocked
          ? 'Complete o que está marcado abaixo para o sistema funcionar.'
          : missing.length > 0
            ? 'O principal está cadastrado. Complete o resto quando puder, para os números saírem certos.'
            : 'O sistema já tem os dados de que precisa.'
      }
    >
      {hasVehicle && vehicle && <CostSoFar vehicle={vehicle} />}
      {data.goal && <GoalSection goal={data.goal} />}
      <StepStatusList steps={steps} />
      {!blocked && data.hasFinancial && (
        <section aria-labelledby="comecar" className="flex flex-col gap-2">
          <h2 id="comecar" className="text-lg font-semibold">
            Por onde começar
          </h2>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {usesShifts(data.company) && (
              <li>
                <Link className={linkClass} href="/app">
                  Baixe o app oMotora
                </Link>{' '}
                no celular Android, entre com a mesma conta e abra o primeiro turno.
              </li>
            )}
            <li>
              <Link className={linkClass} href="/financeiro">
                Registre as entradas e saídas
              </Link>{' '}
              do dia.
            </li>
            {hasVehicle && (
              <li>
                Tem mais de um veículo?{' '}
                <Link className={linkClass} href="/vendas/veiculos">
                  Cadastre os outros
                </Link>
                .
              </li>
            )}
          </ul>
        </section>
      )}
      <Link href="/painel" className={primaryButtonClass}>
        Ir para o painel
      </Link>
    </GuideFrame>
  );
}

/** A meta do dia, com cada conta que entra nela. */
export const GoalSection = ({ goal }: { goal: DriverGoal }) =>
  goal.dailyTarget !== null && (
    <section aria-labelledby="meta" className="flex flex-col gap-3">
      <h2 id="meta" className="text-lg font-semibold">
        Sua meta do dia
      </h2>
      <GoalSummary goal={goal} />
    </section>
  );

interface StepStatusListProps {
  steps: SetupStep[];
  pathOf?: PathOf;
}

/** Cada etapa e se está pronta, com o caminho para voltar a ela. */
export const StepStatusList = ({ steps, pathOf = stepPath }: StepStatusListProps) => (
  <ul className="flex flex-col divide-y divide-areia">
    {steps.map(({ id, title, done, need }) => (
      <li key={id}>
        <StepLink
          href={pathOf(id)}
          className="flex min-h-12 items-center gap-3 py-2 hover:underline"
        >
          {done ? (
            <Check aria-hidden="true" className="size-5 shrink-0 text-sucesso" />
          ) : (
            <CircleAlert
              aria-hidden="true"
              className={`size-5 shrink-0 ${need === 'optional' ? 'text-primaria' : 'text-alerta'}`}
            />
          )}
          <span className="flex-1">{title}</span>
          <span className={`text-sm ${done ? 'text-sucesso' : ''}`}>
            {done ? 'Pronto' : need === 'optional' ? 'Nenhuma' : 'Falta'}
          </span>
          <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-primaria" />
        </StepLink>
      </li>
    ))}
  </ul>
);
