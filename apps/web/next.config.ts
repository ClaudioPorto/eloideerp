import type { NextConfig } from 'next';
import { ACCOUNTS_AVAILABLE, API_URL } from './src/lib/api-url';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // As instruções para agentes ficam no AGENTS.md da raiz.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Mesma origem para página e API: o cookie da sessão não precisa ser liberado a terceiros.
  // O destino é gravado no build.
  rewrites: () =>
    Promise.resolve(
      ACCOUNTS_AVAILABLE ? [{ source: '/api/:path*', destination: `${API_URL}/:path*` }] : [],
    ),
  // Impede que outro site exiba as telas de login em um quadro.
  headers: () =>
    Promise.resolve([{ source: '/:path*', headers: [{ key: 'X-Frame-Options', value: 'DENY' }] }]),
};

export default nextConfig;
