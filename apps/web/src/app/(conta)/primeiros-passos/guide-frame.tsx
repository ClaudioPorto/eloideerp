import { Check } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Brand } from '../../../components/brand';
import { cardClass, linkClass } from '../../../components/ui';
import {
  knowsAllSteps,
  type PathOf,
  SETUP_END,
  type SetupStep,
  stepPath,
} from '../../../lib/setup';
import { StepLink } from './step-link';

interface GuideFrameProps {
  steps: SetupStep[];
  /** Sem ela, é a tela final. */
  current?: SetupStep;
  title: string;
  /** Por que o sistema pergunta isto. */
  intro: ReactNode;
  pathOf?: PathOf;
  /** No alto, no lugar de deixar para depois. */
  aside?: ReactNode;
  children: ReactNode;
}

/** Moldura do guia: onde a pessoa está, o que já fez e uma pergunta de cada vez. */
export function GuideFrame(props: GuideFrameProps) {
  const { steps, current, title, intro, pathOf = stepPath, aside, children } = props;
  const position = current ? steps.indexOf(current) + 1 : steps.length;
  const isCounted = knowsAllSteps(steps);
  const previous = current ? steps[position - 2] : steps.at(-1);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-areia bg-white">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/painel">
            <Brand />
          </Link>
          {aside ?? (
            <Link href="/painel" className={`${linkClass} py-2 text-right`}>
              Continuar depois
            </Link>
          )}
        </div>
      </header>
      <div className="mx-auto grid w-full max-w-5xl flex-1 content-start gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[16rem_1fr] lg:gap-8 lg:py-10">
        <nav aria-label="Etapas do cadastro" className="max-lg:hidden">
          <ol className="flex flex-col gap-1">
            {(isCounted ? steps : steps.filter(({ id }) => id === 'empresa' || id === 'ramo')).map(
              (step, index) => (
                <li key={step.id}>
                  <StepLink
                    href={pathOf(step.id)}
                    aria-current={step === current ? 'step' : undefined}
                    className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-1.5 hover:bg-primaria-claro aria-[current]:bg-acao-claro aria-[current]:font-semibold aria-[current]:text-acao"
                  >
                    <span
                      aria-hidden="true"
                      className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${step.done ? 'bg-sucesso text-white' : 'border border-primaria/60 bg-white'}`}
                    >
                      {step.done ? <Check className="size-4" /> : index + 1}
                    </span>
                    <span>
                      {step.title}
                      {step.done && <span className="sr-only"> (feito)</span>}
                    </span>
                  </StepLink>
                </li>
              ),
            )}
          </ol>
        </nav>
        <main className={`${cardClass} flex min-w-0 flex-col gap-5 sm:p-8`}>
          <div className="flex flex-col gap-2">
            <p className="font-medium text-primaria">
              {current
                ? `Etapa ${position}${isCounted ? ` de ${steps.length}` : ''}`
                : 'Resumo do cadastro'}
            </p>
            {isCounted && (
              <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-areia">
                <span
                  className="block h-full rounded-full bg-acao"
                  style={{ width: `${(position / steps.length) * 100}%` }}
                />
              </span>
            )}
            <h1 className="mt-2 text-2xl font-bold text-balance sm:text-3xl">{title}</h1>
            <p>{intro}</p>
          </div>
          {children}
          {previous && (
            <StepLink href={pathOf(previous.id)} className={`${linkClass} self-start py-2`}>
              Voltar para {previous.title}
            </StepLink>
          )}
        </main>
      </div>
    </div>
  );
}

/** Etapa seguinte à atual ou, na última, o resumo. */
export const nextPath = (steps: SetupStep[], current: SetupStep, pathOf: PathOf = stepPath) =>
  pathOf(steps[steps.indexOf(current) + 1]?.id ?? SETUP_END);
