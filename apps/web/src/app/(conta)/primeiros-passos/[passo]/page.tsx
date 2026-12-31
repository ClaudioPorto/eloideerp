import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { primaryButtonClass } from '../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../lib/dates';
import { formatReais } from '../../../../lib/money';
import { getProducts } from '../../../../lib/session';
import {
  mainVehicle,
  reachableStep,
  SETUP_END,
  SETUP_PATH,
  type StepId,
  stepPath,
  suggestedBills,
  suggestedCategories,
  usesShifts,
} from '../../../../lib/setup';
import { formatKm, formatUnitCost } from '../../../../lib/vehicles';
import { ACCOUNT_KINDS, CATEGORY_KINDS } from '../../(erp)/financeiro/cadastros/labels';
import { Activities } from '../../(erp)/empresa/activities';
import { BillsStep } from '../bills-step';
import { CategoriesStep } from '../categories-step';
import { CostSoFar } from '../cost-so-far';
import { CostsStep } from '../costs-step';
import { Finish } from '../finish';
import { FuelStep } from '../fuel-step';
import { GuideFrame, nextPath } from '../guide-frame';
import { MoneyStep } from '../money-step';
import { PartsStep } from '../parts-step';
import { requireSetup } from '../require-setup';
import { DoneList } from '../row-list';
import { VehicleStep } from '../vehicle-step';

export const metadata: Metadata = { title: 'Primeiros passos' };

/** O título e o porquê de cada pergunta. */
const TEXTS: Record<StepId, { title: string; intro: string }> = {
  ramo: {
    title: 'O que a sua empresa faz?',
    intro:
      'O sistema mostra só o que o seu ramo usa, e as próximas perguntas dependem desta resposta. Confira ou procure a atividade.',
  },
  veiculo: {
    title: 'Qual é o seu veículo?',
    intro: 'Com ele, o sistema calcula quanto custa cada km e o lucro de cada dia de trabalho.',
  },
  combustiveis: {
    title: 'Quanto ele gasta de combustível?',
    intro: 'Um valor aproximado serve. O sistema acerta sozinho com os seus abastecimentos.',
  },
  'custos-por-km': {
    title: 'O que se gasta com os km?',
    intro:
      'Pneus, óleo e freios acabam aos poucos. O sistema põe um pedaço de cada um no custo do km e avisa quando a troca estiver perto.',
  },
  'custos-do-ano': {
    title: 'Quanto ele custa por ano?',
    intro: 'Rodando ou parado, o veículo tem estes custos. O sistema divide pelos km do ano.',
  },
  dinheiro: {
    title: 'Onde fica o dinheiro da empresa?',
    intro: 'O sistema parte do que você tem hoje e acompanha o saldo a cada entrada e saída.',
  },
  categorias: {
    title: 'De onde vem e para onde vai o dinheiro?',
    intro:
      'As categorias separam os ganhos e os gastos nos relatórios. Já marcamos as mais comuns do seu ramo: desmarque o que não usa.',
  },
  'contas-do-mes': {
    title: 'O que você paga todo mês?',
    intro: 'São as contas que vencem mesmo se você não trabalhar.',
  },
};

export default async function StepPage({ params }: PageProps<'/primeiros-passos/[passo]'>) {
  const { passo } = await params;
  const { company, data, steps } = await requireSetup();
  if (passo === SETUP_END) return <Finish data={data} steps={steps} />;
  const step = reachableStep(steps, passo);
  if (!step) redirect(SETUP_PATH);
  if (step.id !== passo) redirect(stepPath(step.id));

  const today = todayInBrazil();
  const common = { companyId: company.id, next: nextPath(steps, step) };
  const active = <Item extends { archived: boolean }>(items: Item[]) =>
    items.filter(({ archived }) => !archived);
  const vehicle = mainVehicle(data.vehicles);
  const accounts = active(data.accounts);
  const cards = active(data.cards);
  const categories = active(data.categories);

  const content: Record<StepId, () => ReactNode | Promise<ReactNode>> = {
    ramo: () => (
      <>
        <Activities companyId={company.id} activities={company.activities} canChange />
        {step.done && (
          <Link href={common.next} className={primaryButtonClass}>
            Continuar
          </Link>
        )}
      </>
    ),
    veiculo: () => <VehicleStep {...common} {...(vehicle && { vehicle })} />,
    combustiveis: async () => (
      <FuelStep {...common} vehicle={vehicle!} products={active(await getProducts(company.id))} />
    ),
    'custos-por-km': () => (
      <>
        <CostSoFar vehicle={vehicle!} />
        <DoneList
          items={vehicle!.parts.map(({ id, name, costPerKm, lifespanKm }) => ({
            ...{ id, name },
            detail: `${formatUnitCost(costPerKm)} por km, a cada ${formatKm(lifespanKm)}`,
          }))}
        />
        <PartsStep {...common} vehicle={vehicle!} />
      </>
    ),
    'custos-do-ano': () => (
      <>
        <CostSoFar vehicle={vehicle!} />
        <CostsStep {...common} vehicle={vehicle!} />
      </>
    ),
    dinheiro: () => (
      <>
        <DoneList
          items={[
            ...accounts.map(({ id, name, kind, openingBalance, openingDate }) => ({
              ...{ id, name },
              detail: `${ACCOUNT_KINDS[kind]}, ${formatReais(openingBalance)} em ${formatDate(openingDate)}`,
            })),
            ...cards.map(({ id, name, dueDay }) => ({
              ...{ id, name },
              detail: `cartão de crédito, vence no dia ${dueDay}`,
            })),
          ]}
        />
        <MoneyStep {...common} accounts={accounts} cards={cards} today={today} />
      </>
    ),
    categorias: () => (
      <>
        <DoneList
          items={categories.map(({ id, name, kind }) => ({
            ...{ id, name },
            detail: CATEGORY_KINDS[kind].toLowerCase(),
          }))}
        />
        <CategoriesStep
          {...common}
          categories={categories}
          suggestions={suggestedCategories(company, data.categories)}
          unclassified={active(data.revenueCategories).filter(({ activity }) => !activity)}
          hasFiscal={data.hasFiscal}
          year={Number(today.slice(0, 4))}
        />
      </>
    ),
    'contas-do-mes': () => (
      <>
        <DoneList
          items={data.recurring.map(({ id, description, amount, startDate }) => ({
            ...{ id, name: description },
            detail: `${formatReais(amount)}, todo dia ${Number(startDate.slice(8))}`,
          }))}
        />
        <BillsStep
          {...common}
          suggestions={suggestedBills(company, data.recurring)}
          categories={categories}
          goal={usesShifts(company) ? data.goal : null}
          today={today}
        />
      </>
    ),
  };
  return (
    // Cada etapa começa do zero: o que foi digitado em uma não passa para a outra.
    <GuideFrame key={step.id} steps={steps} current={step} {...TEXTS[step.id]}>
      {await content[step.id]()}
    </GuideFrame>
  );
}
