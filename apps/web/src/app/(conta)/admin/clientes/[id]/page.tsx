import { ArrowLeft, Building2, CreditCard, History, KeyRound } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { Panel } from '../../../../../components/panel';
import { linkClass } from '../../../../../components/ui';
import { requireAdmin } from '../../../../../lib/admin';
import { lastDayOf, RESOURCES } from '../../../../../lib/contract';
import { formatDate, todayInBrazil } from '../../../../../lib/dates';
import { formatCnpj } from '../../../../../lib/document';
import { type Capability, type CustomerDetails, getCustomer } from '../../../../../lib/session';
import {
  isOpen,
  priceText,
  situationOf,
  SITUATIONS,
  STATUSES,
} from '../../../../../lib/subscriptions';
import { EndLicense, LicenseForm, SyncButton } from './license-forms';

export const metadata: Metadata = { title: 'Cliente do EloideERP' };

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

const ORIGINS = {
  INITIAL: 'Do cadastro',
  MANUAL: 'Definida por quem administra',
  SUBSCRIPTION: 'Da assinatura',
};

const day = (instant: string) => formatDate(todayInBrazil(new Date(instant)));
const resources = (capabilities: Capability[]) =>
  capabilities.map((capability) => RESOURCES[capability]).join(', ');

export default async function CustomerPage({ params }: PageProps<'/admin/clientes/[id]'>) {
  await requireAdmin();
  const { id } = await params;
  const customer = UUID.test(id) ? await getCustomer(id) : null;
  if (!customer) notFound();
  const { company, owner, createdAt, deletionRequestedAt } = customer;
  const name = company?.tradeName ?? company?.legalName ?? owner?.name ?? 'Sem nome';
  const { label, tone } = SITUATIONS[situationOf(customer)];
  return (
    <>
      <Link href="/admin" className={`${linkClass} flex min-h-11 items-center gap-2 self-start`}>
        <ArrowLeft aria-hidden="true" className="size-4" />
        Todos os clientes
      </Link>
      <PageHeader
        icon={Building2}
        title={name}
        actions={
          <Chip dot tone={tone}>
            {label}
          </Chip>
        }
      >
        Cliente desde {day(createdAt)}.
      </PageHeader>
      {deletionRequestedAt && (
        <p className="rounded-2xl bg-alerta-claro px-4 py-3 font-medium">
          Pediu a exclusão dos dados em {day(deletionRequestedAt)}.
        </p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel icon={Building2} title="Cadastro">
          <Facts>
            {company && <Fact label="Razão social">{company.legalName}</Fact>}
            {company?.cnpj && <Fact label="CNPJ">{formatCnpj(company.cnpj)}</Fact>}
            {owner && <Fact label="Responsável">{owner.name}</Fact>}
            {owner && <Fact label="E-mail">{owner.email}</Fact>}
          </Facts>
        </Panel>
        <SubscriptionPanel customer={customer} />
        <LicensePanel customer={customer} name={name} />
        <Panel icon={History} title="Licenças anteriores e atual">
          {customer.contracts.length > 0 ? (
            <ul className="flex flex-col divide-y divide-areia">
              {customer.contracts.map((item) => (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="font-medium">
                    {item.plan ? `Plano ${item.plan}` : 'Definida por quem administra'}
                  </p>
                  <p className="text-sm">
                    De {day(item.validFrom)}{' '}
                    {item.validTo ? `a ${formatDate(lastDayOf(item.validTo))}` : 'em diante'}
                    {'. '}
                    {resources(item.capabilities)}.
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p>Só teve a licença do cadastro.</p>
          )}
        </Panel>
      </div>
    </>
  );
}

function LicensePanel({ customer, name }: { customer: CustomerDetails; name: string }) {
  const { id, license, subscription } = customer;
  return (
    <Panel icon={KeyRound} title="Licença">
      {license ? (
        <Facts>
          <Fact label="Origem">{ORIGINS[license.origin]}</Fact>
          <Fact label="Desde">{day(license.validFrom)}</Fact>
          <Fact label="Último dia">
            {license.validTo ? formatDate(lastDayOf(license.validTo)) : 'Sem prazo'}
          </Fact>
          <Fact label="Recursos">{resources(license.capabilities)}</Fact>
        </Facts>
      ) : (
        <p>Sem licença. As telas do cliente estão fechadas, e nada foi apagado.</p>
      )}
      {isOpen(subscription) ? (
        <p className="text-sm">
          A assinatura define a licença. Para mudar à mão, cancele a assinatura no Stripe antes.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <LicenseForm
            customerId={id}
            name={name}
            capabilities={license?.capabilities ?? ['FINANCIAL', 'FISCAL']}
            lastDay={license?.validTo ? lastDayOf(license.validTo) : ''}
            today={todayInBrazil()}
          />
          {license && <EndLicense customerId={id} name={name} />}
        </div>
      )}
    </Panel>
  );
}

function SubscriptionPanel({ customer: { id, subscription } }: { customer: CustomerDetails }) {
  if (!subscription) {
    return (
      <Panel icon={CreditCard} title="Assinatura">
        <p>Ainda não assinou um plano.</p>
      </Panel>
    );
  }
  const { plan, status, startedAt, currentPeriodEnd, cancelAt } = subscription;
  const { label, tone } = STATUSES[status];
  return (
    <Panel icon={CreditCard} title="Assinatura">
      <Facts>
        <Fact label="Plano">{plan}</Fact>
        <Fact label="Valor">{priceText(subscription)}</Fact>
        <Fact label="Situação">
          <Chip dot tone={tone}>
            {label}
          </Chip>
        </Fact>
        <Fact label="Assinou em">{day(startedAt)}</Fact>
        {cancelAt && status !== 'CANCELED' && <Fact label="Acaba em">{day(cancelAt)}</Fact>}
        {!cancelAt && isOpen(subscription) && (
          <Fact label="Próxima cobrança">{day(currentPeriodEnd)}</Fact>
        )}
      </Facts>
      <SyncButton customerId={id} />
    </Panel>
  );
}

const Facts = ({ children }: { children: ReactNode }) => (
  <dl className="flex flex-col gap-2">{children}</dl>
);

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-wrap justify-between gap-x-4">
    <dt className="text-primaria">{label}</dt>
    <dd className="font-medium wrap-anywhere">{children}</dd>
  </div>
);
