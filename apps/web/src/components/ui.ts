export const linkClass =
  'font-medium text-acao underline underline-offset-4 hover:decoration-2 decoration-acao/50';

const button =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2 font-semibold transition-colors disabled:opacity-60';
export const primaryButtonClass = `${button} bg-acao text-white shadow-sm enabled:hover:bg-texto [a&]:hover:bg-texto`;
export const secondaryButtonClass = `${button} border border-primaria bg-white text-primaria enabled:hover:bg-primaria-claro [a&]:hover:bg-primaria-claro`;

/** Passa para o mês ou o ano ao lado; um par cabe em uma linha no celular. */
export const stepClass =
  'inline-flex min-h-11 items-center gap-1 rounded-xl border border-primaria/40 bg-white px-2.5 text-sm font-medium text-primaria transition-colors hover:bg-primaria-claro sm:px-4';

/** Uma entre poucas opções que mudam o que a tela mostra. A escolhida tem `aria-current`. */
export const optionClass =
  'inline-flex min-h-11 items-center rounded-xl border border-primaria/60 bg-white px-4 font-medium transition-colors hover:bg-primaria-claro aria-[current]:border-acao aria-[current]:bg-acao-claro aria-[current]:text-acao';

/** Bloco branco das telas internas e do site. */
export const cardClass = 'rounded-2xl border border-areia bg-white p-5 shadow-sm';
export const cardTitleClass = 'text-lg font-semibold';

/** Ação principal de uma linha da lista. */
export const rowActionClass =
  'inline-flex min-h-11 items-center rounded-xl border border-acao whitespace-nowrap px-3 text-sm font-semibold text-acao transition-colors hover:bg-acao hover:text-white @4xl:min-h-9';
