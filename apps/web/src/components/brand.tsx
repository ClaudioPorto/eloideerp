/** "E" em ondas. O ícone do navegador, em `app/icon.svg`, repete estes traços. */
function Symbol({ negative }: { negative: boolean }) {
  return (
    <svg viewBox="0 0 70 68" aria-hidden="true" className="size-9 shrink-0">
      <path
        className="fill-destaque"
        d="M64 8 C62 15 58 20 50 20 H30 C24 20 20 22 15 25.5 C17 16 23 10 32 10 H54 C58 10 61 9 64 8Z"
      />
      <path
        className={negative ? 'fill-white' : 'fill-primaria'}
        d="M52 27 C50 33 47 38 40 38 H27 C22 38 18.5 42 18 48 C18 48.7 18.5 49 19.5 49 H42 C48 49 52.5 46.5 57 43 C55 51 51 58 42 58 H14 C11 58 8.5 59 6 60.5 C6.8 53 8 46 11 40 C14.5 33 19.5 29.5 26 29.5 H42 C46 29.5 49 28.7 52 27Z"
      />
    </svg>
  );
}

/** `negative`: versão para fundo escuro. */
export function Brand({ negative = false }: { negative?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-2 text-2xl font-bold ${negative ? 'text-white' : 'text-primaria'}`}
    >
      <Symbol negative={negative} />
      {/* Com o menu lateral recolhido, só o símbolo aparece. */}
      <span className="lg:group-data-collapsed/frame:sr-only">
        Eloide<span className={negative ? 'text-areia' : 'text-acao'}>ERP</span>
      </span>
    </span>
  );
}
