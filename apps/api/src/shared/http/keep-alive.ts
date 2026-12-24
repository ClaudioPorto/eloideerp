interface VercelRequestContext {
  get?: () => { waitUntil?: (task: Promise<unknown>) => void } | undefined;
}

/**
 * Na Vercel, o processo pode ser suspenso logo depois da resposta. Avisa a plataforma de que
 * ainda há trabalho a terminar, como o envio de um e-mail. Fora dela, não faz nada.
 *
 * É o que `waitUntil`, de `@vercel/functions`, faz; o pacote traria outras 14 dependências.
 */
export function keepAliveUntil(task: Promise<unknown>): void {
  const context = (globalThis as Record<symbol, unknown>)[Symbol.for('@vercel/request-context')] as
    VercelRequestContext | undefined;
  context?.get?.()?.waitUntil?.(task);
}
