import { BadgeDollarSign, CalendarClock } from 'lucide-react';
import type { Metadata } from 'next';
import { DataTable } from '../../../../components/data-table';
import { STATUS_FILTER, statusOf } from '../../../../components/filters';
import { Chip } from '../../../../components/icon-tile';
import { PageHeader } from '../../../../components/page-header';
import { Panel } from '../../../../components/panel';
import { requireAdmin } from '../../../../lib/admin';
import { RESOURCES } from '../../../../lib/contract';
import { getPlans, getTrialDays } from '../../../../lib/session';
import { priceText } from '../../../../lib/subscriptions';
import { AddPlan, PlanActions, TrialForm } from './plan-forms';

export const metadata: Metadata = { title: 'Planos e teste grátis' };

export default async function PlansPage() {
  await requireAdmin();
  const [plans, trialDays] = await Promise.all([getPlans(), getTrialDays()]);
  return (
    <>
      <PageHeader icon={BadgeDollarSign} title="Planos e teste grátis">
        O que os clientes encontram na tela Assinatura. A cobrança é feita pelo Stripe.
      </PageHeader>
      <Panel icon={CalendarClock} title="Teste grátis">
        <p>
          {trialDays === null
            ? 'Quem se cadastra usa tudo sem prazo.'
            : `Quem se cadastra usa tudo por ${trialDays} ${trialDays === 1 ? 'dia' : 'dias'}, sem informar cartão.`}
        </p>
        <TrialForm days={trialDays} />
      </Panel>
      <DataTable
        label="Planos"
        searchLabel="Buscar por nome"
        title="name"
        columns={[
          { key: 'name', label: 'Plano', sorts: true },
          { key: 'price', label: 'Preço', sorts: true },
          { key: 'resources', label: 'Recursos' },
          { key: 'status', label: 'Status' },
        ]}
        filters={[STATUS_FILTER]}
        action={<AddPlan />}
        empty="Nenhum plano ainda. Enquanto não houver um, ninguém consegue assinar."
        rows={plans.map((plan) => {
          const { id, name, price, capabilities, archived } = plan;
          return {
            id,
            search: name,
            sort: { name, price: Number(price) },
            filters: { status: statusOf(plan) },
            cells: {
              name,
              price: priceText(plan),
              resources: capabilities.map((capability) => RESOURCES[capability]).join(', '),
              status: (
                <Chip dot tone={archived ? 'warning' : 'success'}>
                  {archived ? 'Fora de venda' : 'À venda'}
                </Chip>
              ),
            },
            actions: <PlanActions plan={plan} />,
          };
        })}
      />
    </>
  );
}
