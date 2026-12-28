'use client';

import { useEffect, useRef } from 'react';

/** Ctrl + K, ou ⌘ + K no Mac, leva ao campo de busca que vem logo antes. */
export function SearchShortcut() {
  const hint = useRef<HTMLElement>(null);
  useEffect(() => {
    function focus(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey)) return;
      const input = hint.current?.previousElementSibling;
      // Em tela estreita o campo está escondido, e o atalho continua o do navegador.
      if (!(input instanceof HTMLInputElement) || !input.checkVisibility()) return;
      event.preventDefault();
      input.select();
    }
    document.addEventListener('keydown', focus);
    return () => document.removeEventListener('keydown', focus);
  }, []);
  return (
    <kbd
      ref={hint}
      aria-hidden="true"
      className="pointer-events-none absolute top-2.5 right-2.5 rounded-md bg-primaria-claro px-2 font-sans text-xs leading-6 font-medium text-primaria"
    >
      Ctrl + K
    </kbd>
  );
}
