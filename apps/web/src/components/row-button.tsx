import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';

const TONES = {
  neutral: 'bg-primaria-claro text-primaria hover:bg-primaria hover:text-white',
  danger: 'bg-acao-claro text-acao hover:bg-acao hover:text-white',
};

interface RowButtonProps {
  icon: LucideIcon;
  /** O que faz, como "Editar". Aparece ao passar o mouse. */
  label: string;
  /** Nome do item, para o leitor de tela distinguir botões iguais. */
  item: string;
  tone?: keyof typeof TONES;
}

const buttonClass = (tone: keyof typeof TONES) =>
  `flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors @4xl:size-9 ${TONES[tone]}`;

/** Ação de uma linha da lista, só com o ícone. */
export function RowButton({
  icon: Icon,
  label,
  item,
  tone = 'neutral',
  onClick,
}: RowButtonProps & { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={`${label} ${item}`}
      title={label}
      onClick={onClick}
      className={buttonClass(tone)}
    >
      <Icon aria-hidden="true" className="size-[1.125rem]" />
    </button>
  );
}

export function RowLink({
  icon: Icon,
  label,
  item,
  tone = 'neutral',
  href,
}: RowButtonProps & { href: string }) {
  return (
    <Link href={href} aria-label={`${label} ${item}`} title={label} className={buttonClass(tone)}>
      <Icon aria-hidden="true" className="size-[1.125rem]" />
    </Link>
  );
}
