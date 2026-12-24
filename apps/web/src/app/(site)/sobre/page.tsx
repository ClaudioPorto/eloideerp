import { Eye, Flag, Gem, Info, Target, Users } from 'lucide-react';
import type { Metadata } from 'next';
import { IconTile } from '../../../components/icon-tile';
import {
  CallToAction,
  Entrepreneur,
  Feature,
  Hero,
  siteWidthClass,
} from '../../../components/site';

export const metadata: Metadata = {
  title: 'Sobre',
  description: 'O que é o EloideERP, para quem ele existe e de onde vem o nome.',
};

const PRINCIPLES = [
  {
    icon: Target,
    title: 'Nosso propósito',
    text: 'Simplificar a gestão do MEI para que mais pessoas possam empreender, se organizar e crescer.',
  },
  {
    icon: Gem,
    title: 'Nossos valores',
    text: 'Organização, confiança, transparência, proximidade, simplicidade e apoio real a quem empreende.',
  },
  {
    icon: Users,
    title: 'Nosso compromisso com o MEI',
    text: 'Entender os desafios de quem empreende com poucos recursos e oferecer uma solução acessível e humana.',
  },
];

const DIRECTIONS = [
  {
    icon: Flag,
    title: 'Nossa missão',
    text: 'Dar ao MEI clareza, controle e tempo para focar no que realmente importa: prestar um ótimo serviço e fazer o seu negócio evoluir.',
  },
  {
    icon: Eye,
    title: 'Nossa visão',
    text: 'Ser referência em gestão para o MEI no Brasil, unindo tecnologia simples e apoio de verdade.',
  },
];

export default function AboutPage() {
  return (
    <>
      <Hero
        badge="Sobre o EloideERP"
        badgeIcon={Info}
        title={
          <>
            A história por trás do <span className="text-acao">EloideERP</span>
          </>
        }
        text="O EloideERP nasce de uma história de determinação e organização, que faz muito sentido para quem é MEI: fazer mais com o que tem."
      />

      <section aria-label="Princípios" className={siteWidthClass}>
        <ul className="grid gap-4 lg:grid-cols-3">
          {PRINCIPLES.map((principle) => (
            <Feature key={principle.title} tone="action" {...principle} />
          ))}
        </ul>
      </section>

      <div className={`${siteWidthClass} grid items-center gap-10 lg:grid-cols-3`}>
        <section aria-labelledby="inspiracao" className="flex flex-col gap-4">
          <h2 id="inspiracao" className="text-3xl font-extrabold">
            A inspiração: <span className="text-acao">Eloide</span>
          </h2>
          <p>
            O nome homenageia o espírito de uma empreendedora que acreditava no poder da
            organização, do controle e da disciplina. Ela transformava recursos limitados em grandes
            resultados, com foco, planejamento e persistência.
          </p>
          <p>
            Essa história conversa com a realidade do MEI, que também precisa planejar, fazer boas
            escolhas e crescer com o que tem.
          </p>
        </section>
        <Entrepreneur className="w-full max-w-md justify-self-center" />
        <ul className="flex flex-col gap-6 lg:border-l lg:border-areia lg:pl-8">
          {DIRECTIONS.map(({ icon, title, text }) => (
            <li key={title} className="flex items-start gap-4">
              <IconTile icon={icon} tone="action" />
              <div>
                <h2 className="text-lg font-bold">{title}</h2>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <section aria-labelledby="existe" className={siteWidthClass}>
        <div className="grid items-center gap-6 rounded-3xl bg-areia/60 p-6 sm:p-10 lg:grid-cols-[1fr_2fr]">
          <h2 id="existe" className="text-3xl font-extrabold text-balance">
            Por que o EloideERP existe?
          </h2>
          <p className="text-lg">
            Quem é MEI cuida das finanças, dos vencimentos, do limite de faturamento e das
            obrigações, e ainda precisa de tempo para atender bem. O EloideERP começa por aí: reúne
            esse controle em um só lugar, com simplicidade e um olhar humano.
          </p>
        </div>
      </section>

      <CallToAction
        title="Faça parte dessa história"
        text="O sistema está em fase de testes. Crie sua conta, experimente e ajude a melhorar."
      />
    </>
  );
}
