import type { LucideIcon } from 'lucide-react';

const TONES = {
  neutral: 'bg-primaria-claro text-primaria',
  action: 'bg-acao-claro text-acao',
  success: 'bg-sucesso-claro text-sucesso',
  warning: 'bg-alerta-claro text-alerta',
};
export type Tone = keyof typeof TONES;

/** Ícone sobre um quadrado colorido. É só decorativo: o texto ao lado diz o mesmo. */
export function IconTile({ icon: Icon, tone = 'neutral' }: { icon: LucideIcon; tone?: Tone }) {
  return (
    <span
      aria-hidden="true"
      className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${TONES[tone]}`}
    >
      <Icon className="size-6" strokeWidth={1.75} />
    </span>
  );
}

interface ChipProps {
  tone: Tone;
  /** Bolinha antes do texto, para situações. */
  dot?: boolean;
  children: string;
}

/** Situação ou tipo de um item, em texto sobre a cor. */
export function Chip({ tone, dot = false, children }: ChipProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 whitespace-nowrap py-0.5 text-sm font-medium ${TONES[tone]}`}
    >
      {dot && <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export const ActiveChip = ({ archived }: { archived: boolean }) => (
  <Chip dot tone={archived ? 'warning' : 'success'}>
    {archived ? 'Inativo' : 'Ativo'}
  </Chip>
);
