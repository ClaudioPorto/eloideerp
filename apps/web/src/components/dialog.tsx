'use client';

import { X } from 'lucide-react';
import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

interface DialogProps {
  title: string;
  children: ReactNode;
  onClose: () => void;
}

/** Janela sobre a tela. Fica fora do lugar em que é usada: um formulário não pode conter outro. */
export function Dialog({ title, children, onClose }: DialogProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  // `close` antes de sair da tela devolve o foco a quem abriu.
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // O navegador focaria o botão de fechar, que vem antes do formulário.
    element
      ?.querySelector<HTMLElement>('form :is(input:not([type=hidden]), select, textarea)')
      ?.focus();
    return () => element?.close();
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onClose={(event) => {
        // O React também avisa quando fecha uma janela aberta por esta.
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-6 text-texto backdrop:bg-texto/50"
    >
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id={id} className="min-w-0 text-xl font-semibold wrap-anywhere">
          {title}
        </h2>
        <button
          type="button"
          aria-label="Fechar"
          onClick={onClose}
          className="flex size-11 shrink-0 items-center justify-center rounded-xl text-primaria"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      {children}
    </dialog>,
    document.body,
  );
}
