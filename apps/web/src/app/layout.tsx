import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'EloideERP', template: '%s | EloideERP' },
  description: 'Gestão simples para microempreendedores individuais.',
  // Os links de confirmação e de nova senha têm um token no endereço; ele não sai para outros sites.
  referrer: 'same-origin',
  // Remover quando houver conteúdo público aprovado.
  robots: { index: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
