import {
  ArrowRight,
  Award,
  CalendarDays,
  CalendarRange,
  Check,
  CreditCard,
  Gift,
  type LucideIcon,
  Minus,
  MonitorSmartphone,
  RefreshCw,
  ShieldCheck,
  Star,
  Store,
  Tag,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { IconTile } from '../../../components/icon-tile';
import { CallToAction, Hero, siteWidthClass } from '../../../components/site';
import {
  cardClass,
  linkClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../../../components/ui';
import { ACCOUNTS_AVAILABLE } from '../../../lib/api-url';
import { formatReais } from '../../../lib/money';
import type { Capability, Plan } from '../../../lib/session';
import { getOffers, type Offers, trialText } from '../../../lib/site-offers';
import { INTERVALS, yearSavings } from '../../../lib/subscriptions';

export const metadata: Metadata = {
  title: 'Planos',
  description: 'Planos do EloideERP para o MEI, com teste grátis e sem informar cartão.',
};

const BENEFITS = [
  { icon: Store, title: 'Feito para o MEI', text: 'Com as regras e os prazos do MEI.' },
  {
    icon: ShieldCheck,
    title: 'Dados separados',
    text: 'Cada empresa só vê o que é dela.',
  },
  {
    icon: MonitorSmartphone,
    title: 'Onde você estiver',
    text: 'No computador e no celular.',
  },
];

/** O que cada recurso contratado abre, em uma linha. */
const SUMMARIES: Record<Capability, string> = {
  COMPANY: 'Cadastro da empresa, passo a passo',
  FINANCIAL: 'Financeiro, vendas, estoque, agenda e contratos',
  FISCAL: 'Limite do MEI, DAS e declaração anual',
};
const ALL = Object.keys(SUMMARIES) as Capability[];

/** Só entra aqui o que já funciona, com o recurso que a API exige para abrir a tela. */
const FEATURES: { text: string; needs: Capability }[] = [
  { text: 'Cadastro da empresa', needs: 'COMPANY' },
  { text: 'Contas a pagar e a receber', needs: 'FINANCIAL' },
  { text: 'Fluxo de caixa e resultado do mês', needs: 'FINANCIAL' },
  { text: 'Conferência com o extrato do banco', needs: 'FINANCIAL' },
  { text: 'Clientes, orçamentos e vendas', needs: 'FINANCIAL' },
  { text: 'Produtos, estoque e compras', needs: 'FINANCIAL' },
  { text: 'Agenda, contratos e garantias', needs: 'FINANCIAL' },
  { text: 'Colaboradores e seus custos', needs: 'FINANCIAL' },
  { text: 'Veículos, com custo e lucro por km', needs: 'FINANCIAL' },
  { text: 'Limite do MEI e receita bruta', needs: 'FISCAL' },
  { text: 'Prazos do DAS e da declaração anual', needs: 'FISCAL' },
];

const REASONS = [
  'Feito para o MEI',
  'Simples, em português claro',
  'Dinheiro, vendas e prazos em um só lugar',
  'Lucro calculado com os seus números',
  'App para Android, também sem internet',
];

export default async function PlansPage() {
  // Na publicação, a API pode ainda ser a anterior: os planos são lidos na visita.
  await connection();
  const offers = await getOffers();
  return (
    <>
      <Hero
        badge="Planos EloideERP"
        badgeIcon={Tag}
        title={
          <>
            Planos feitos para o <span className="text-acao">MEI</span>
          </>
        }
        text="Organize o seu negócio, controle o dinheiro e ganhe tempo para o que você faz de melhor: o seu serviço."
        aside={
          <ul className="grid gap-4 md:grid-cols-3 xl:grid-cols-1">
            {BENEFITS.map(({ icon, title, text }) => (
              <li key={title} className={`${cardClass} flex items-center gap-4`}>
                <IconTile icon={icon} tone="action" />
                <p className="text-sm">
                  <span className="block text-base font-bold">{title}</span>
                  {text}
                </p>
              </li>
            ))}
          </ul>
        }
      />
      {offers ? (
        <>
          <PlanCards {...offers} />
          <Comparison {...offers} />
          <Assurances {...offers} />
        </>
      ) : (
        <section aria-labelledby="planos" className={siteWidthClass}>
          <div className={cardClass}>
            <h2 id="planos" className="text-2xl font-extrabold">
              Não foi possível carregar os planos agora
            </h2>
            <p>Atualize a página em alguns minutos.</p>
          </div>
        </section>
      )}
      <CallToAction
        title="Pronto para organizar o seu MEI?"
        text="Crie sua conta e cadastre a empresa. O sistema está em fase de testes: ainda não use como único registro do seu negócio."
      />
    </>
  );
}

function PlanCards({ plans, trialDays }: Offers) {
  return (
    <section aria-labelledby="planos" className={`${siteWidthClass} flex flex-col gap-8`}>
      <h2 id="planos" className="text-center text-3xl font-extrabold sm:text-4xl">
        {plans.length > 0 ? 'Escolha o seu plano' : 'Comece sem pagar'}
      </h2>
      <ul className="flex flex-wrap justify-center gap-6 *:w-full *:max-w-md *:lg:max-w-96 *:lg:flex-1 *:lg:basis-72">
        <PlanCard
          icon={Gift}
          name="Teste grátis"
          note="Use tudo, sem informar cartão."
          price="0.00"
          period={
            trialDays === null
              ? 'sem prazo'
              : trialDays === 1
                ? 'por 1 dia'
                : `por ${trialDays} dias`
          }
          capabilities={ALL}
          action="Começar grátis"
          isMain={plans.length === 0}
        />
        {plans.map((plan) => {
          const savings = yearSavings(plan, plans);
          return (
            <PlanCard
              key={plan.id}
              icon={plan.interval === 'YEAR' ? CalendarRange : CalendarDays}
              name={plan.name}
              note={plan.interval === 'YEAR' ? 'Um pagamento por ano.' : 'Um pagamento por mês.'}
              price={plan.price}
              period={INTERVALS[plan.interval]}
              capabilities={plan.capabilities}
              action="Escolher plano"
              highlight={savings && `Economize ${formatReais(savings)} por ano`}
              isMain={savings !== null}
            />
          );
        })}
      </ul>
      <p className="mx-auto max-w-2xl text-center">
        {plans.length > 0
          ? `Todo mundo começa pelo teste grátis. Para assinar, crie a sua conta, cadastre a empresa e escolha o plano em Assinatura${trialDays === null ? '.' : ': a cobrança só começa quando o teste acaba.'}`
          : 'Os planos pagos ainda não estão à venda. Quando estiverem, aparecem aqui, com o preço.'}
        {plans.length > 0 && ACCOUNTS_AVAILABLE && (
          <>
            {' '}
            Já tem conta?{' '}
            <Link href="/assinatura" className={linkClass}>
              Abrir a minha assinatura
            </Link>
          </>
        )}
      </p>
    </section>
  );
}

interface PlanCardProps {
  icon: LucideIcon;
  name: string;
  note: string;
  price: string;
  period: string;
  capabilities: Capability[];
  action: string;
  highlight?: string | null;
  isMain: boolean;
}

function PlanCard(plan: PlanCardProps) {
  const { icon, name, note, price, period, capabilities, action, highlight, isMain } = plan;
  return (
    <li
      className={`relative flex flex-col gap-5 rounded-2xl border bg-white p-6 ${isMain ? 'border-2 border-acao shadow-lg' : 'border-areia shadow-sm'} ${highlight ? 'max-lg:mt-4' : ''}`}
    >
      {highlight && (
        <p className="absolute inset-x-0 -top-4 mx-auto flex w-fit items-center gap-2 rounded-full bg-acao px-4 py-1 text-sm font-semibold text-white">
          <Star aria-hidden="true" className="size-4 fill-current" />
          {highlight}
        </p>
      )}
      <div className="flex items-start gap-4">
        <IconTile icon={icon} tone={isMain ? 'action' : 'neutral'} />
        <div className="min-w-0">
          <h3 className="text-xl font-bold wrap-anywhere">{name}</h3>
          <p>{note}</p>
        </div>
      </div>
      <p>
        <span className="text-4xl font-extrabold text-acao">{formatReais(price)}</span> {period}
      </p>
      <ul className="flex flex-1 flex-col gap-2 border-t border-areia pt-5">
        {ALL.filter((item) => capabilities.includes(item)).map((item) => (
          <li key={item} className="flex items-start gap-3">
            <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-sucesso" />
            {SUMMARIES[item]}
          </li>
        ))}
      </ul>
      {ACCOUNTS_AVAILABLE && (
        <Link
          href="/cadastro"
          aria-label={`${action}: ${name}`}
          className={isMain ? primaryButtonClass : secondaryButtonClass}
        >
          {action}
          {isMain && <ArrowRight aria-hidden="true" className="size-5" />}
        </Link>
      )}
    </li>
  );
}

function Comparison({ plans }: Offers) {
  const columns: Pick<Plan, 'id' | 'name' | 'capabilities'>[] = [
    { id: 'teste', name: 'Teste grátis', capabilities: ALL },
    ...plans,
  ];
  return (
    <div className={`${siteWidthClass} grid items-start gap-6 lg:grid-cols-[3fr_1fr]`}>
      <section aria-labelledby="recursos" className="flex min-w-0 flex-col gap-4">
        <h2 id="recursos" className="text-3xl font-extrabold">
          {plans.length > 0 ? 'Compare os planos' : 'O que está incluído'}
        </h2>
        {/* Com muitos planos, só a tabela rola para o lado; o foco permite rolar pelo teclado. `relative`
            prende nela os textos só para leitores de tela, que senão alargam a página. */}
        <div
          role="region"
          aria-labelledby="recursos"
          tabIndex={0}
          className="relative overflow-x-auto rounded-2xl border border-areia bg-white shadow-sm"
        >
          <table className="w-full max-sm:text-sm">
            <thead>
              <tr className="bg-primaria-claro">
                <th scope="col" className="px-3 py-3 text-left sm:px-5">
                  Recursos
                </th>
                {columns.map(({ id, name }) => (
                  <th
                    key={id}
                    scope="col"
                    className="min-w-16 px-1 py-3 wrap-anywhere sm:min-w-20 sm:px-2"
                  >
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {FEATURES.map(({ text, needs }) => (
                <tr key={text} className="border-t border-areia">
                  <th scope="row" className="px-3 py-2.5 text-left font-medium sm:px-5">
                    {text}
                  </th>
                  {columns.map(({ id, capabilities }) => (
                    <td key={id} className="px-2 py-2.5">
                      <Included value={capabilities.includes(needs)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section aria-labelledby="por-que" className="rounded-2xl bg-areia/60 p-6">
        <Award aria-hidden="true" className="size-10 text-acao" strokeWidth={1.5} />
        <h2 id="por-que" className="pt-2 pb-4 text-xl font-bold">
          Por que escolher o EloideERP?
        </h2>
        <ul className="flex flex-col gap-3">
          {REASONS.map((text) => (
            <li key={text} className="flex items-start gap-3">
              <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-acao" />
              {text}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Included({ value }: { value: boolean }) {
  const Icon = value ? Check : Minus;
  return (
    <>
      <Icon
        aria-hidden="true"
        className={`mx-auto size-5 ${value ? 'text-sucesso' : 'text-primaria'}`}
      />
      <span className="sr-only">{value ? 'Incluído' : 'Não incluído'}</span>
    </>
  );
}

function Assurances({ plans, trialDays }: Offers) {
  const items = [
    { icon: Gift, title: trialText(trialDays), text: 'Sem informar cartão.' },
    // Só valem quando já dá para assinar.
    ...(plans.length > 0
      ? [
          {
            icon: RefreshCw,
            title: 'Sem fidelidade',
            text: 'Cancele quando quiser, pelo próprio sistema.',
          },
          {
            icon: CreditCard,
            title: 'Pagamento pelo Stripe',
            text: 'O EloideERP não guarda o número do seu cartão.',
          },
        ]
      : []),
  ];
  return (
    <ul
      aria-label="Garantias"
      className={`${siteWidthClass} flex justify-center gap-x-12 gap-y-6 max-sm:flex-col sm:flex-wrap`}
    >
      {items.map(({ icon: Icon, title, text }) => (
        <li key={title} className="flex items-center gap-4">
          <Icon aria-hidden="true" className="size-9 shrink-0 text-acao" strokeWidth={1.5} />
          <p>
            <span className="block font-bold">{title}</span>
            {text}
          </p>
        </li>
      ))}
    </ul>
  );
}
