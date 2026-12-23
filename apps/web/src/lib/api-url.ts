/** Endereço da API para o servidor web. O navegador usa `/api`, na mesma origem da página. */
export const API_URL = process.env.API_URL ?? 'http://localhost:3001';

/**
 * Na Vercel sem API_URL não há API para atender. As telas de conta ficam fora do ar,
 * em vez de aparecerem sem funcionar.
 */
export const ACCOUNTS_AVAILABLE = !process.env.VERCEL || !!process.env.API_URL;
