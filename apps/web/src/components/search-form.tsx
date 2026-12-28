import { Search } from 'lucide-react';
import Form from 'next/form';
import { SearchShortcut } from './search-shortcut';

interface SearchFormProps {
  query?: string;
  /** Aceita Ctrl + K. Só um campo por tela. */
  shortcut?: boolean;
  className?: string;
}

/** Busca geral. Sem JavaScript, continua funcionando como um formulário comum. */
export function SearchForm({ query, shortcut = false, className = '' }: SearchFormProps) {
  return (
    <Form action="/busca" role="search" className={`relative ${className}`}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-3 left-3 size-5 text-primaria"
      />
      <input
        // Uma busca nova feita no alto da tela troca o texto do campo da página.
        key={query}
        type="search"
        name="q"
        required
        minLength={2}
        maxLength={100}
        defaultValue={query}
        aria-label="Buscar em todo o sistema"
        placeholder="Buscar em todo o sistema"
        aria-keyshortcuts={shortcut ? 'Control+K Meta+K' : undefined}
        className="min-h-11 w-full rounded-xl border border-primaria/60 bg-white pr-3 pl-10 text-base text-ellipsis placeholder:text-primaria"
      />
      {shortcut && <SearchShortcut />}
    </Form>
  );
}
