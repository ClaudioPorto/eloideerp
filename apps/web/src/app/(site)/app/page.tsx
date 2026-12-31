import {
  CalendarCheck,
  CircleCheck,
  CarFront,
  Clock,
  Download,
  Fuel,
  HandCoins,
  Smartphone,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { Metadata } from 'next';
import Image, { type StaticImageData } from 'next/image';
import app from '../../../assets/app.webp';
import driverApp from '../../../assets/omotora.webp';
import { AppQrCode } from '../../../components/app-qr-code';
import { Feature, siteWidthClass } from '../../../components/site';
import { cardClass, primaryButtonClass } from '../../../components/ui';
import { type ApkName, apkUrl, formatMegabytes, latestAppRelease } from '../../../lib/app-release';
import { formatDate, todayInBrazil } from '../../../lib/dates';

export const metadata: Metadata = {
  title: 'Apps para Android',
  description: 'Baixe as versões de teste do EloideERP e do oMotora para Android.',
};

/** Só entram aqui e em `DRIVER_FEATURES` recursos que já funcionam no app. */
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

const DRIVER_FEATURES = [
  {
    icon: CarFront,
    tone: 'action',
    title: 'Turnos e corridas',
    text: 'Anote o km do painel e o valor de cada corrida, também sem internet.',
  },
  {
    icon: TrendingUp,
    tone: 'success',
    title: 'Lucro e meta do dia',
    text: 'Veja o que sobra depois do combustível e do desgaste, e quanto falta para a meta.',
  },
  {
    icon: Fuel,
    tone: 'warning',
    title: 'Abastecimentos e trocas',
    text: 'Registre o combustível e veja quando chega a hora de trocar o óleo ou os pneus.',
  },
] as const;

const STEPS = [
  {
    title: 'Baixe o arquivo',
    text: 'Abra esta página no celular e toque no botão do app que você quer. Se o navegador perguntar, confirme o download.',
  },
  {
    title: 'Autorize a instalação',
    text: 'Abra o arquivo baixado. Na primeira vez, o Android pede para permitir a instalação pelo navegador. Os nomes das telas mudam conforme o aparelho.',
  },
  {
    title: 'Entre ou crie a sua conta',
    text: 'Use o mesmo e-mail e a mesma senha do site. Quem ainda não tem conta cria no app e cadastra a empresa passo a passo.',
  },
];

/** Diz com clareza se dá para baixar agora; com arquivo publicado, o download é o destaque. */
async function Availability({ apk, name }: { apk: ApkName; name: string }) {
  const release = await latestAppRelease(apk);
  if (release === 'none') {
    return (
      <div className="flex w-full max-w-xl items-start gap-4 rounded-2xl border-2 border-alerta bg-alerta-claro p-5 text-alerta">
        <Clock aria-hidden="true" className="size-8 shrink-0" />
        <div>
          <h2 className="text-xl font-bold">O {name} ainda não está disponível</h2>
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
            <h2 className="text-xl font-bold">O {name} está disponível</h2>
            <p>
              {release.name}, de {formatDate(todayInBrazil(release.publishedAt))},{' '}
              {formatMegabytes(release.bytes)}
            </p>
          </div>
        </div>
      )}
      <a href={apkUrl(apk)} className={`${primaryButtonClass} min-h-16 w-full text-xl`}>
        <Download aria-hidden="true" className="size-7" />
        Baixar o {name}
      </a>
    </div>
  );
}

function Screen({ image, alt }: { image: StaticImageData; alt: string }) {
  return (
    <figure className="justify-self-center">
      <Image
        src={image}
        alt={alt}
        priority={image === app}
        sizes="18rem"
        className="w-72 rounded-4xl border-8 border-texto shadow-lg"
      />
      <figcaption className="pt-4 text-center text-sm">
        Tela real do app, com dados fictícios.
      </figcaption>
    </figure>
  );
}

export default function AppPage() {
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
            <Availability apk="eloideerp.apk" name="EloideERP" />
            <a
              href="#omotora"
              className="inline-flex min-h-11 items-center gap-2 font-semibold text-acao underline"
            >
              <CarFront aria-hidden="true" className="size-5" />
              Você trabalha dirigindo? Baixe o oMotora
            </a>
            <p className="text-sm">Para Android 7 ou mais novo. Ainda não há versão para iPhone.</p>
            <div className={`${cardClass} flex items-center gap-5 max-lg:hidden`}>
              <AppQrCode />
              <p className="max-w-52">
                <span className="block font-bold">Está no computador?</span>
                Aponte a câmera do celular para abrir esta página nele.
              </p>
            </div>
          </div>
          <Screen
            image={app}
            alt="Tela inicial do app com o saldo das contas, as receitas, as despesas e o resultado do mês"
          />
        </div>
      </section>

      <section
        id="omotora"
        aria-labelledby="omotora-titulo"
        className={`${siteWidthClass} flex scroll-mt-24 flex-col gap-10`}
      >
        <div className="grid items-center gap-10 lg:grid-cols-[3fr_2fr]">
          <div className="flex flex-col items-start gap-5">
            <p className="inline-flex items-center gap-2 rounded-full bg-primaria-claro px-4 py-1.5 text-sm font-semibold">
              <CarFront aria-hidden="true" className="size-4 text-primaria" />
              Para quem dirige
            </p>
            <h2 id="omotora-titulo" className="text-3xl font-extrabold text-balance sm:text-4xl">
              oMotora: cada corrida, o lucro na hora
            </h2>
            <p className="max-w-xl text-lg">
              Um app só para os seus turnos, com a mesma conta e a mesma empresa do EloideERP. Os
              dois podem ficar no mesmo celular. Também está em fase de testes.
            </p>
            <Availability apk="omotora.apk" name="oMotora" />
            <p className="max-w-xl text-sm">
              Na primeira vez, o app pergunta, passo a passo, sobre a sua empresa, o seu veículo e o
              combustível. Quem já cadastrou no site só entra.
            </p>
          </div>
          <Screen
            image={driverApp}
            alt="Tela inicial do oMotora com o turno aberto, o valor recebido, o custo dos km, o lucro e a meta do dia"
          />
        </div>
        <ul className="grid gap-4 lg:grid-cols-3">
          {DRIVER_FEATURES.map((feature) => (
            <Feature key={feature.title} {...feature} />
          ))}
        </ul>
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
            Baixe de novo por aqui e instale por cima, sem apagar o app. Só quem instalou o
            EloideERP antes de existir esta página precisa desinstalar a versão antiga, uma única
            vez. Seus dados ficam na conta. Só o que ainda não foi enviado se perde ao desinstalar.
          </p>
        </div>
      </section>

      <section aria-labelledby="no-app" className={`${siteWidthClass} flex flex-col gap-6`}>
        <h2 id="no-app" className="text-3xl font-extrabold">
          O que já dá para fazer no EloideERP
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
