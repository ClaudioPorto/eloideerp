import type { ReactNode } from 'react';
import { primaryButtonClass } from '../../../components/ui';
import { formatDate } from '../../../lib/dates';
import { formatReais } from '../../../lib/money';
import { ownerDefaults } from '../../../lib/owner-pay';
import { ownerPayOf } from '../../../lib/salary';
import type { Activity, Product } from '../../../lib/session';
import {
  mainVehicle,
  type SetupData,
  type SetupStep,
  type StepId,
  suggestedBills,
  suggestedCategories,
} from '../../../lib/setup';
import { formatKm, formatUnitCost } from '../../../lib/vehicles';
import { Activities } from '../(erp)/empresa/activities';
import { ACCOUNT_KINDS, CATEGORY_KINDS } from '../(erp)/financeiro/cadastros/labels';
import { BillsStep } from './bills-step';
import { CategoriesStep } from './categories-step';
import { CostSoFar } from './cost-so-far';
import { CostsStep } from './costs-step';
import { FuelStep } from './fuel-step';
import { MoneyStep } from './money-step';
import { PartsStep } from './parts-step';
import { DoneList } from './row-list';
import { SalaryStep } from './salary-step';
import { VehicleStep } from './vehicle-step';
import { StepLink } from './step-link';

/** O título e o porquê de cada pergunta. */
export const STEP_TEXTS: Record<StepId, { title: string; intro: string }> = {
  empresa: {
    title: 'Cadastre sua empresa',
    intro:
      'O EloideERP atende MEI, e cada conta tem uma empresa. São algumas perguntas, uma de cada vez. Nada é salvo antes de você conferir tudo, na última etapa.',
  },
  ramo: {
    title: 'O que a sua empresa faz?',
    intro:
      'O sistema mostra só o que o seu ramo usa, e as próximas perguntas dependem desta resposta. Confira ou procure a atividade.',
  },
  salario: {
    title: 'Quanto você quer ganhar?',
    intro:
      'No MEI, você é o dono e também quem trabalha. O sistema cadastra você como colaborador e separa o seu salário e os encargos do dinheiro da empresa.',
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

interface StepContentProps {
  step: SetupStep;
  data: SetupData;
  /** Endereço da próxima etapa. */
  next: string;
  today: string;
  /** Itens ativos do cadastro, que podem dizer o preço do combustível. */
  products: Product[];
  /** Do MEI, quase sempre traz o nome e o CPF do dono. */
  legalName: string;
  /** Falta no cadastro de uma empresa nova. */
  companyId?: string;
  /** Só no cadastro de uma empresa nova, que ainda pode mudar tudo. */
  changes?: { setActivities: (activities: Activity[]) => void; remove?: (id: string) => void };
  companyForm?: ReactNode;
}

/** As perguntas de cada etapa, para uma empresa que já existe e para uma nova. */
export function StepContent(props: StepContentProps) {
  const { step, data, next, today, products, legalName, companyId, changes, companyForm } = props;
  const { company } = data;
  const common = { next };
  const active = <Item extends { archived: boolean }>(items: Item[]) =>
    items.filter(({ archived }) => !archived);
  const vehicle = mainVehicle(data.vehicles);
  const accounts = active(data.accounts);
  const cards = active(data.cards);
  const categories = active(data.categories);

  const content: Record<StepId, () => ReactNode> = {
    empresa: () => companyForm,
    ramo: () => (
      <>
        <Activities
          {...(companyId && { companyId })}
          {...(changes && { onChange: changes.setActivities })}
          activities={company.activities}
          canChange
        />
        {step.done && (
          <StepLink href={common.next} className={primaryButtonClass}>
            Continuar
          </StepLink>
        )}
      </>
    ),
    salario: () => (
      <SalaryStep
        {...common}
        goal={data.goal}
        owner={ownerDefaults({ ...company, legalName }, data.pay)}
      />
    ),
    veiculo: () => <VehicleStep {...common} {...(vehicle && { vehicle })} />,
    combustiveis: () => <FuelStep {...common} vehicle={vehicle!} products={products} />,
    'custos-por-km': () => (
      <>
        <CostSoFar vehicle={vehicle!} />
        <DoneList
          onRemove={changes?.remove}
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
        <CostsStep
          {...common}
          vehicle={vehicle!}
          pay={ownerPayOf(data.goal)}
          daysPerMonth={data.goal?.daysPerMonth ?? null}
        />
      </>
    ),
    dinheiro: () => (
      <>
        <DoneList
          onRemove={changes?.remove}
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
          onRemove={changes?.remove}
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
          onRemove={changes?.remove}
          items={data.recurring.map(({ id, description, amount, startDate }) => ({
            ...{ id, name: description },
            detail: `${formatReais(amount)}, todo dia ${Number(startDate.slice(8))}`,
          }))}
        />
        <BillsStep
          {...common}
          suggestions={suggestedBills(company, data.recurring, {
            vehicle,
            hasDas: Boolean(data.goal?.charges?.das),
          })}
          categories={categories}
          today={today}
        />
      </>
    ),
  };
  return content[step.id]();
}
