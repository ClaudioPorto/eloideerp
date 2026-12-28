'use client';

import { type MouseEvent, type ReactNode, type ToggleEvent, useId, useRef } from 'react';

interface DropdownProps {
  /** Conteúdo do botão, com o texto que diz o que ele abre. */
  button: ReactNode;
  className?: string;
  /** Nome do painel para leitores de tela. */
  label: string;
  /** Largura máxima, em pixels. */
  width?: number;
  children: ReactNode;
}

/** Distância até o botão e até a borda da tela, em pixels. */
const GAP = 8;

/** Painel logo abaixo do botão. O navegador fecha com Esc ou com um toque fora. */
export function Dropdown({
  button,
  className = '',
  label,
  width: maxWidth = 400,
  children,
}: DropdownProps) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);

  /** Alinha à direita do botão e nunca passa do fim da tela. */
  function place(event: ToggleEvent<HTMLDivElement>) {
    if (event.newState !== 'open' || !trigger.current) return;
    const { bottom, right } = trigger.current.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const { style } = event.currentTarget;
    const width = Math.min(maxWidth, clientWidth - 2 * GAP);
    style.width = `${width}px`;
    style.left = `${Math.max(GAP, right - width)}px`;
    style.top = `${bottom + GAP + window.scrollY}px`;
    style.maxHeight = `${clientHeight - bottom - 2 * GAP}px`;
  }

  /** A moldura continua na troca de tela, então quem segue um atalho fecha o painel. */
  function closeOnLink(event: MouseEvent<HTMLDivElement>) {
    if ((event.target as Element).closest('a')) event.currentTarget.hidePopover();
  }

  return (
    <>
      <button ref={trigger} type="button" popoverTarget={id} className={className}>
        {button}
      </button>
      <div
        id={id}
        popover="auto"
        role="dialog"
        aria-label={label}
        onBeforeToggle={place}
        onClick={closeOnLink}
        className="absolute inset-auto m-0 flex-col overflow-hidden rounded-2xl border border-areia bg-white p-0 text-texto shadow-lg open:flex print:hidden"
      >
        {children}
      </div>
    </>
  );
}
