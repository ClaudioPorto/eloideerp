import {
  ArrowLeftRight,
  ArrowRight,
  Building2,
  CalendarCheck,
  ChartColumn,
  Check,
  Clock,
  Coins,
  FlaskConical,
  HandCoins,
  Heart,
  Scale,
  ShieldCheck,
  Store,
  Target,
  Wallet,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import painel from '../../assets/painel.webp';
import { IconTile } from '../../components/icon-tile';
import { CallToAction, Entrepreneur, Feature, Hero, siteWidthClass } from '../../components/site';
import { cardClass, primaryButtonClass, secondaryButtonClass } from '../../components/ui';
import { ACCOUNTS_AVAILABLE } from '../../lib/api-url';

const BENEFITS = [
  { icon: Target, title: 'Tudo em um só lugar', text: 'Dinheiro, vencimentos e limite do MEI.' },
  { icon: Store, title: 'Feito para o MEI', text: 'Com as regras e os prazos do MEI.' },
  { icon: Clock, title: 'Mais tempo para você', text: 'Lance uma vez e veja os resumos prontos.' },
];

/** Só entram aqui recursos que já funcionam no sistema. */
const FEATURES = [
  {
    icon: Wallet,
    tone: 'action',
    title: 'Entradas e saídas',
    text: 'Um registro só para caixa, banco e cartão de crédito, com a fatura montada.',
  },
  {
    icon: HandCoins,
    tone: 'success',
    title: 'A pagar e a receber',
    text: 'Acompanhe vencimentos, parcelas e pagamentos parciais.',
  },
  {
    icon: ArrowLeftRight,
    tone: 'neutral',
    title: 'Fluxo de caixa',
    text: 'Veja o que entrou, o que saiu e o saldo de cada conta.',
  },
  {
    icon: Scale,
    tone: 'warning',
    title: 'Resultado do mês',
    text: 'Compare receitas e despesas por categoria.',
  },
  {
    icon: Coins,
    tone: 'success',
    title: 'Limite do MEI',
    text: 'Some a receita bruta do ano e saiba quanto do limite já usou.',
  },
  {
    icon: CalendarCheck,
    tone: 'action',
    title: 'Obrigações do MEI',
    text: 'Confira os prazos do DAS e da declaração anual e registre o que já fez.',
  },
  {
    icon: ChartColumn,
    tone: 'warning',
    title: 'Painel',
    text: 'Abra o sistema e veja os números do mês em gráficos.',
  },
  {
    icon: Building2,
    tone: 'neutral',
    title: 'Dados da empresa',
    text: 'Guarde o cadastro da empresa, já com o CNPJ com letras.',
  },
] as const;

const HIGHLIGHTS = ['Fácil de usar', 'Feito para o MEI', 'No computador e no celular'];

const REASONS = [
  {
    icon: Target,
    title: 'Mais controle',
    text: 'Saiba quanto entrou, quanto saiu e quanto sobrou.',
  },
  { icon: Clock, title: 'Mais tempo', text: 'Os totais e os prazos se organizam sozinhos.' },
  {
    icon: ShieldCheck,
    title: 'Mais segurança',
    text: 'Os dados de cada empresa ficam separados dos das outras.',
  },
  {
    icon: Heart,
    title: 'Mais clareza',
    text: 'Decida com números reais, explicados em português simples.',
  },
];

export default function HomePage() {
  return (
    <>
      <Hero
        badge="Em fase de testes"
        badgeIcon={FlaskConical}
        title={
          <>
            Mais organização para quem faz <span className="text-acao">acontecer.</span>
          </>
        }
        text="Ferramentas simples para o MEI cuidar do dinheiro, dos prazos e do limite de faturamento."
        actions={
          <div className="flex flex-wrap gap-3">
            {ACCOUNTS_AVAILABLE && (
              <Link href="/cadastro" className={primaryButtonClass}>
                Criar minha conta
                <ArrowRight aria-hidden="true" className="size-5" />
              </Link>
            )}
            <Link href="#recursos" className={secondaryButtonClass}>
              Ver recursos
            </Link>
          </div>
        }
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

      <section
        id="recursos"
        aria-labelledby="titulo-recursos"
        className={`${siteWidthClass} flex scroll-mt-6 flex-col gap-8`}
      >
        <div>
          <h2 id="titulo-recursos" className="text-3xl font-extrabold sm:text-4xl">
            Principais recursos do <span className="text-acao">EloideERP</span>
          </h2>
          <p className="text-lg">O que já funciona no sistema.</p>
        </div>
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {FEATURES.map((feature) => (
            <Feature key={feature.title} {...feature} />
          ))}
        </ul>
        <div className="grid items-center gap-8 lg:grid-cols-[3fr_1fr]">
          <figure>
            <div className="rounded-t-2xl border-8 border-b-0 border-texto bg-texto sm:border-12 sm:border-b-0">
              <Image
                src={painel}
                alt="Painel do EloideERP com receitas, despesas, resultado e gráfico dos últimos seis meses"
                sizes="(min-width: 64rem) 56rem, 100vw"
                className="w-full rounded-t-lg"
              />
            </div>
            <div
              aria-hidden="true"
              className="-mx-2 h-3 rounded-b-2xl bg-primaria shadow-lg sm:-mx-4 sm:h-4"
            />
            <figcaption className="pt-4 text-center text-sm">
              Tela real do sistema, com dados fictícios.
            </figcaption>
          </figure>
          <ul className="flex flex-col gap-3">
            {HIGHLIGHTS.map((text) => (
              <li
                key={text}
                className="flex items-center gap-3 rounded-xl border border-areia bg-white px-4 py-3 font-medium"
              >
                <Check
                  aria-hidden="true"
                  className="size-6 shrink-0 rounded-full bg-sucesso p-1 text-white"
                />
                {text}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="por-que" className={siteWidthClass}>
        <div className="grid items-center gap-8 rounded-3xl bg-areia/60 p-6 sm:p-10 lg:grid-cols-[1fr_2fr]">
          <div className="flex flex-col items-start gap-5">
            <h2 id="por-que" className="text-3xl font-extrabold text-balance">
              Por que usar o EloideERP?
            </h2>
            <Entrepreneur className="w-full max-w-xs" />
          </div>
          <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
            {REASONS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-4">
                <Icon aria-hidden="true" className="size-10 shrink-0 text-acao" strokeWidth={1.5} />
                <div>
                  <h3 className="text-lg font-bold">{title}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <CallToAction
        title="Pronto para organizar o seu MEI?"
        text="Crie sua conta, cadastre a empresa e comece pelas entradas e saídas do mês. O sistema está em fase de testes: ainda não use como único registro do seu negócio."
      />
    </>
  );
}
