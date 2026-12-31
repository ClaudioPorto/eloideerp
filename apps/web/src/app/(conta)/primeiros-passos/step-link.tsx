'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ComponentProps } from 'react';
import { NEW_COMPANY_PATH } from '../../../lib/setup';

/** As etapas de uma empresa nova ficam todas na mesma página, sem nada para buscar no servidor. */
const isSamePage = (path: string) =>
  path.startsWith(`${NEW_COMPANY_PATH}?`) && window.location.pathname === NEW_COMPANY_PATH;

/** Troca só o endereço: pedir a página de novo a deixaria sem título por um instante. */
function showStep(path: string) {
  window.history.pushState(null, '', path);
  window.scrollTo(0, 0);
}

export function useGoToStep() {
  const router = useRouter();
  return (path: string) => (isSamePage(path) ? showStep(path) : router.push(path));
}

export function StepLink({ href, ...props }: ComponentProps<typeof Link> & { href: string }) {
  return (
    <Link
      {...props}
      href={href}
      prefetch={href.startsWith(NEW_COMPANY_PATH) ? false : undefined}
      onNavigate={(event) => {
        if (!isSamePage(href)) return;
        event.preventDefault();
        showStep(href);
      }}
    />
  );
}
