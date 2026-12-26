'use client';

import { Printer, Send } from 'lucide-react';
import { useState } from 'react';
import { primaryButtonClass, secondaryButtonClass } from '../../../../components/ui';

interface ShareDocumentProps {
  to: 'cliente' | 'fornecedor';
  title: string;
  text: string;
}

/** Envia o texto pelo aplicativo que a pessoa escolher ou, sem essa opção, copia. */
export function ShareDocument({ to, title, text: body }: ShareDocumentProps) {
  const [message, setMessage] = useState('');

  async function share() {
    setMessage('');
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text: body });
        return;
      } catch (error) {
        // A pessoa fechou a lista de aplicativos.
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(body);
      setMessage(`Texto copiado. Cole na conversa com o ${to}.`);
    } catch {
      setMessage('Não foi possível copiar. Use “Imprimir ou salvar em PDF”.');
    }
  }

  /** O título da página é o nome sugerido para o PDF. */
  function print() {
    const before = document.title;
    document.title = title;
    window.addEventListener('afterprint', () => (document.title = before), { once: true });
    window.print();
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={share} className={primaryButtonClass}>
          <Send aria-hidden="true" className="size-5" strokeWidth={1.75} />
          Enviar ao {to}
        </button>
        <button type="button" onClick={print} className={secondaryButtonClass}>
          <Printer aria-hidden="true" className="size-5" strokeWidth={1.75} />
          Imprimir ou salvar em PDF
        </button>
      </div>
      <p role="status" className="empty:hidden">
        {message}
      </p>
    </div>
  );
}
