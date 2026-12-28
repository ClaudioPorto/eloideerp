'use client';

import { Copy } from 'lucide-react';
import { useState } from 'react';
import { rowActionClass } from '../../../../../../components/ui';

interface CopyButtonProps {
  label: string;
  /** Nome do dado, para o leitor de tela distinguir botões iguais. */
  item: string;
  value: string;
}

export function CopyButton({ label, item, value }: CopyButtonProps) {
  const [message, setMessage] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setMessage('Copiado');
    } catch {
      setMessage('Selecione e copie o texto');
    }
  }

  return (
    <span className="flex flex-wrap items-center justify-end gap-x-2">
      <span role="status" className="text-sm empty:hidden">
        {message}
      </span>
      <button
        type="button"
        aria-label={`${label} ${item}`}
        onClick={copy}
        className={`${rowActionClass} gap-2`}
      >
        <Copy aria-hidden="true" className="size-4" />
        {label}
      </button>
    </span>
  );
}
