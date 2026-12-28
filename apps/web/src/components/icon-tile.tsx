import type { LucideIcon } from 'lucide-react';

const TONES = {
  neutral: 'bg-primaria-claro text-primaria',
  action: 'bg-acao-claro text-acao',
  success: 'bg-sucesso-claro text-sucesso',
  warning: 'bg-alerta-claro text-alerta',
};
export type Tone = keyof typeof TONES;

interface IconTileProps {
  icon: LucideIcon;
  tone?: Tone;
  /** O do título da tela, maior quando há espaço. */
  large?: boolean;
}

/** Ícone sobre um quadrado colorido. É só decorativo: o texto ao lado diz o mesmo. */
export function IconTile({ icon: Icon, tone = 'neutral', large = false }: IconTileProps) {
  return (
    <span
      aria-hidden="true"
      className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${large ? 'sm:size-16 sm:rounded-2xl' : ''} ${TONES[tone]}`}
    >
      <Icon className={`size-6 ${large ? 'sm:size-8' : ''}`} strokeWidth={1.75} />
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
