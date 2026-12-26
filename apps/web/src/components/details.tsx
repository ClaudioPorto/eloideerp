'use client';

import { Eye } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Dialog } from './dialog';
import { RowButton } from './row-button';

interface DetailsProps {
  /** Como "Ver as compras". */
  label: string;
  /** Nome do item, para o leitor de tela distinguir botões iguais. */
  item: string;
  children: ReactNode;
}

/** O que não cabe na linha da lista, em uma janela. */
export function Details({ label, item, children }: DetailsProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <RowButton icon={Eye} label={label} item={item} onClick={() => setOpen(true)} />
      {open && (
        <Dialog title={`${label} ${item}`} onClose={() => setOpen(false)}>
          {children}
        </Dialog>
      )}
    </>
  );
}
