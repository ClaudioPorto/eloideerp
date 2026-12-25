import {
  CalendarCheck,
  CircleCheck,
  Clock,
  Download,
  HandCoins,
  Smartphone,
  Wallet,
} from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import app from '../../../assets/app.webp';
import { AppQrCode } from '../../../components/app-qr-code';
import { Feature, siteWidthClass } from '../../../components/site';
import { cardClass, primaryButtonClass } from '../../../components/ui';
import { APK_URL, formatMegabytes, latestAppRelease } from '../../../lib/app-release';
import { formatDate, todayInBrazil } from '../../../lib/dates';

export const metadata: Metadata = {
  title: 'App para Android',
  description: 'Baixe a versão de testes do app do EloideERP para Android.',
};

/** Só entram aqui recursos que já funcionam no app. */
const FEATURES = [
  {
    icon: Wallet,
    tone: 'action',
    title: 'Entradas e saídas',
    text: 'Veja o saldo do mês e registre o que passou pelo caixa, pelo banco ou pelo cartão.',
  },
  {
    icon: HandCoins,
    tone: 'success',
    title: 'A pagar e a receber',
    text: 'Confira os vencimentos e registre pagamentos, totais ou parciais.',
  },
  {
    icon: CalendarCheck,
    tone: 'warning',
    title: 'Obrigações do MEI',
    text: 'Acompanhe os prazos do DAS e da declaração anual.',
  },
] as const;

const STEPS = [
  {
    title: 'Baixe o arquivo',
    text: 'Abra esta página no celular e toque em Baixar para Android. Se o navegador perguntar, confirme o download.',
  },
  {
    title: 'Autorize a instalação',
    text: 'Abra o arquivo baixado. Na primeira vez, o Android pede para permitir a instalação pelo navegador. Os nomes das telas mudam conforme o aparelho.',
  },
  {
    title: 'Entre com a sua conta',
    text: 'Use o mesmo e-mail e a mesma senha do site. A conta e a empresa são criadas no site.',
  },
];

/** Diz com clareza se dá para baixar agora; com arquivo publicado, o download é o destaque. */
function Availability({ release }: { release: Awaited<ReturnType<typeof latestAppRelease>> }) {
  if (release === 'none') {
    return (
      <div className="flex w-full max-w-xl items-start gap-4 rounded-2xl border-2 border-alerta bg-alerta-claro p-5 text-alerta">
        <Clock aria-hidden="true" className="size-8 shrink-0" />
        <div>
          <h2 className="text-xl font-bold">O app ainda não está disponível</h2>
          <p>O arquivo está sendo gerado. Atualize esta página em alguns minutos.</p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex w-full max-w-xl flex-col gap-4 rounded-2xl border-2 border-sucesso bg-sucesso-claro p-5 shadow-lg">
      {release !== 'unknown' && (
        <div className="flex items-start gap-4 text-sucesso">
          <CircleCheck aria-hidden="true" className="size-8 shrink-0" />
          <div>
            <h2 className="text-xl font-bold">O app está disponível</h2>
            <p>
              {release.name}, de {formatDate(todayInBrazil(release.publishedAt))},{' '}
              {formatMegabytes(release.bytes)}
            </p>
          </div>
        </div>
      )}
      <a href={APK_URL} className={`${primaryButtonClass} min-h-16 w-full text-xl`}>
        <Download aria-hidden="true" className="size-7" />
        Baixar para Android
      </a>
    </div>
  );
}

export default async function AppPage() {
  const release = await latestAppRelease();
  return (
    <>
      <section className="bg-linear-to-b from-white to-fundo">
        <div
          className={`${siteWidthClass} grid items-center gap-10 pt-8 lg:grid-cols-[3fr_2fr] lg:pt-12`}
        >
          <div className="flex flex-col items-start gap-5">
            <p className="inline-flex items-center gap-2 rounded-full bg-primaria-claro px-4 py-1.5 text-sm font-semibold">
              <Smartphone aria-hidden="true" className="size-4 text-primaria" />
              Versão de testes
            </p>
            <h1 className="text-4xl leading-tight font-extrabold text-balance sm:text-5xl">
              O EloideERP no seu <span className="text-acao">celular</span>
            </h1>
            <p className="max-w-xl text-lg">
              O app para Android está em fase de testes: use só dados fictícios.
            </p>
            <Availability release={release} />
            <p className="text-sm">
              Para Android 7 ou mais novo, com internet. Ainda não há versão para iPhone.
            </p>
            <div className={`${cardClass} flex items-center gap-5 max-lg:hidden`}>
              <AppQrCode />
              <p className="max-w-52">
                <span className="block font-bold">Está no computador?</span>
                Aponte a câmera do celular para abrir esta página nele.
              </p>
            </div>
          </div>
          <figure className="justify-self-center">
            <Image
              src={app}
              alt="Tela inicial do app com o saldo das contas, as receitas, as despesas e o resultado do mês"
              priority
              sizes="18rem"
              className="w-72 rounded-4xl border-8 border-texto shadow-lg"
            />
            <figcaption className="pt-4 text-center text-sm">
              Tela real do app, com dados fictícios.
            </figcaption>
          </figure>
        </div>
      </section>

      <section aria-labelledby="instalar" className={`${siteWidthClass} flex flex-col gap-6`}>
        <h2 id="instalar" className="text-3xl font-extrabold">
          Como instalar
        </h2>
        <ol className="grid gap-4 lg:grid-cols-3">
          {STEPS.map(({ title, text }, index) => (
            <li key={title} className={`${cardClass} flex items-start gap-4`}>
              <span
                aria-hidden="true"
                className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-acao-claro text-xl font-bold text-acao"
              >
                {index + 1}
              </span>
              <div>
                <h3 className="text-lg font-bold">{title}</h3>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="rounded-3xl bg-areia/60 p-6 sm:p-8">
          <h3 className="text-lg font-bold">Para atualizar</h3>
          <p>
            Baixe de novo por aqui e instale por cima, sem apagar o app. Só quem instalou o app
            antes de existir esta página precisa desinstalar a versão antiga, uma única vez. Seus
            dados ficam na conta, e não no aparelho.
          </p>
        </div>
      </section>

      <section aria-labelledby="no-app" className={`${siteWidthClass} flex flex-col gap-6`}>
        <h2 id="no-app" className="text-3xl font-extrabold">
          O que já dá para fazer
        </h2>
        <ul className="grid gap-4 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <Feature key={feature.title} {...feature} />
          ))}
        </ul>
      </section>
    </>
  );
}
