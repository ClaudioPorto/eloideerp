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

/** Situação de um item, em texto sobre a cor. */
export function Chip({ tone, children }: { tone: Tone; children: string }) {
  return (
    <span className={`rounded-full px-3 py-0.5 text-sm font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}
