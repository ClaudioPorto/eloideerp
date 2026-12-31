import { CalendarCheck, ChartColumn, HandCoins, Target } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import eloide from '../assets/eloide.webp';
import { Brand } from './brand';

interface AuthPageProps {
  title: string;
  /** Etapa do primeiro acesso, como "Passo 1 de 2". */
  step?: string;
  children: ReactNode;
}

/** Só entram aqui recursos que existem. */
const FEATURES = [
  { icon: ChartColumn, title: 'Controle financeiro', text: 'Receitas, despesas e resultado.' },
  { icon: HandCoins, title: 'A pagar e a receber', text: 'O que vence e o que falta receber.' },
  { icon: Target, title: 'Limite do MEI', text: 'Quanto do limite do ano você já usou.' },
  { icon: CalendarCheck, title: 'Obrigações', text: 'Prazos do DAS e da declaração anual.' },
];

export function AuthPage({ title, step, children }: AuthPageProps) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.15fr_1fr]">
      <aside
        aria-label="Sobre o EloideERP"
        className="relative hidden overflow-hidden bg-linear-to-br from-painel to-primaria text-white lg:block"
      >
        <span
          aria-hidden="true"
          className="absolute -right-40 -bottom-48 h-[80%] w-[70%] rounded-[50%] bg-destaque"
        />
        <Image
          src={eloide}
          alt=""
          priority
          sizes="60vw"
          className="absolute right-0 bottom-0 max-h-[88%] w-[60%] object-contain object-right-bottom max-xl:translate-x-[14%]"
        />
        <div className="relative flex h-full max-w-xs flex-col gap-8 px-10 py-12 xl:max-w-sm">
          <Brand negative />
          <p className="text-4xl leading-tight font-bold text-balance">
            Gestão simples, na medida do seu negócio MEI
          </p>
          <ul className="flex flex-col gap-5">
            {FEATURES.map(({ icon: Icon, title: name, text }) => (
              <li key={name} className="flex items-center gap-4">
                <span
                  aria-hidden="true"
                  className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/15"
                >
                  <Icon className="size-6" strokeWidth={1.75} />
                </span>
                <span className="w-44 text-sm">
                  <span className="block text-base font-semibold">{name}</span>
                  {text}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
      <main className="flex items-center justify-center px-4 py-8 sm:px-6">
        <div className="flex w-full max-w-md flex-col gap-6 rounded-3xl border border-areia bg-white p-6 shadow-lg sm:p-10">
          <Link href="/" className="self-center">
            <Brand />
          </Link>
          <div className="text-center">
            {step && <p className="font-medium text-primaria">{step}</p>}
            <h1 className="text-3xl font-bold text-balance">{title}</h1>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
