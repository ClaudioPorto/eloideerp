import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // As instruções para agentes ficam no AGENTS.md da raiz.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
