import { ArrowRight, type LucideIcon } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import loja from '../assets/eloide-loja.webp';
import empreendedora from '../assets/empreendedora.webp';
import { ACCOUNTS_AVAILABLE } from '../lib/api-url';
import { Brand } from './brand';
import { IconTile, type Tone } from './icon-tile';
import { SiteNav } from './site-nav';
import { cardClass, primaryButtonClass, secondaryButtonClass } from './ui';

export const siteWidthClass = 'mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8';

export function SiteHeader() {
  return (
    <header className="border-b border-areia bg-white">
      <a
        href="#conteudo"
        className="sr-only rounded-lg bg-acao px-4 py-3 font-semibold text-white focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-30"
      >
        Ir para o conteúdo
      </a>
      <div
        className={`${siteWidthClass} flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3`}
      >
        <Link href="/" aria-label="EloideERP, página inicial">
          <Brand />
        </Link>
        <div className="order-last w-full sm:order-none sm:w-auto">
          <SiteNav />
        </div>
        {ACCOUNTS_AVAILABLE && (
          <div className="flex gap-3">
            <Link href="/entrar" className={secondaryButtonClass}>
              Entrar
            </Link>
            <span className="hidden lg:block">
              <Link href="/cadastro" className={primaryButtonClass}>
                Criar conta
              </Link>
            </span>
          </div>
        )}
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="bg-painel text-white">
      <div
        className={`${siteWidthClass} flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-8`}
      >
        <Brand negative />
        <p>Sistema de gestão para MEI, em fase de testes.</p>
      </div>
    </footer>
  );
}

interface HeroProps {
  badge: string;
  badgeIcon: LucideIcon;
  title: ReactNode;
  text: string;
  actions?: ReactNode;
  aside?: ReactNode;
}

/** Abertura das páginas, com a Eloide na frente da loja. */
export function Hero({ badge, badgeIcon: BadgeIcon, title, text, actions, aside }: HeroProps) {
  return (
    <section className="relative isolate overflow-hidden bg-linear-to-b from-white to-fundo">
      {aside && (
        <>
          <span
            aria-hidden="true"
            className="absolute -right-40 -bottom-44 -z-10 size-96 rounded-full bg-primaria max-xl:hidden"
          />
          <span
            aria-hidden="true"
            className="absolute -right-64 bottom-0 -z-20 size-96 rounded-full bg-destaque/60 max-xl:hidden"
          />
        </>
      )}
      <div
        className={`${siteWidthClass} grid items-center gap-8 pb-10 max-lg:pt-8 lg:grid-cols-[5fr_6fr] lg:pb-0 ${aside ? 'xl:grid-cols-[9fr_10fr_6fr]' : ''}`}
      >
        <Image
          src={loja}
          alt="Ilustração da Eloide, de avental e braços cruzados, na frente de uma loja com a placa MEI"
          priority
          sizes="(min-width: 64rem) 32rem, 100vw"
          className="w-full max-w-lg justify-self-center mix-blend-multiply mask-x-from-90% mask-t-from-85% max-lg:order-last lg:self-end"
        />
        <div className="flex flex-col items-start gap-5 lg:py-12">
          <p className="inline-flex items-center gap-2 rounded-full bg-primaria-claro px-4 py-1.5 text-sm font-semibold">
            <BadgeIcon aria-hidden="true" className="size-4 text-primaria" />
            {badge}
          </p>
          <h1 className="text-4xl leading-tight font-extrabold text-balance sm:text-5xl">
            {title}
          </h1>
          <p className="max-w-xl text-lg">{text}</p>
          {actions}
        </div>
        {aside && <div className="lg:col-span-2 lg:pb-10 xl:col-span-1 xl:py-12">{aside}</div>}
      </div>
    </section>
  );
}

interface FeatureProps {
  icon: LucideIcon;
  tone?: Tone;
  title: string;
  text: string;
}

export function Feature({ icon, tone, title, text }: FeatureProps) {
  return (
    <li className={`${cardClass} flex items-start gap-4`}>
      <IconTile icon={icon} tone={tone} />
      <div>
        <h3 className="text-lg font-bold">{title}</h3>
        <p>{text}</p>
      </div>
    </li>
  );
}

/** Convite no fim das páginas. */
export function CallToAction({ title, text }: { title: string; text: string }) {
  return (
    <section aria-labelledby="convite" className={siteWidthClass}>
      <div className="relative isolate flex flex-wrap items-center gap-x-10 gap-y-5 overflow-hidden rounded-3xl bg-painel px-6 py-10 text-white sm:px-10">
        <span
          aria-hidden="true"
          className="absolute -right-12 -bottom-32 -z-10 size-52 rounded-full bg-oliva"
        />
        <h2 id="convite" className="max-w-xs text-3xl font-bold text-balance">
          {title}
        </h2>
        <p className="max-w-md flex-1 basis-64">{text}</p>
        {ACCOUNTS_AVAILABLE && (
          <Link href="/cadastro" className={primaryButtonClass}>
            Criar minha conta
            <ArrowRight aria-hidden="true" className="size-5" />
          </Link>
        )}
      </div>
    </section>
  );
}

export function Entrepreneur({ className = '' }: { className?: string }) {
  return (
    <Image
      src={empreendedora}
      alt="Mulher de óculos e avental sorri, apoiada no balcão da sua loja"
      sizes="24rem"
      className={`mix-blend-multiply ${className}`}
    />
  );
}
