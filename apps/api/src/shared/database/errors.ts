import { Prisma } from '../../generated/prisma/client.ts';

/** Indica se o banco recusou um registro repetido do modelo informado. */
export function isUniqueViolation(error: unknown, model: Prisma.ModelName): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    error.meta?.modelName === model
  );
}

/**
 * Executa de novo quando o banco recusa um registro repetido do modelo: o mesmo pedido chegou
 * duas vezes ao mesmo tempo, e na segunda execução `run` já encontra o que foi gravado.
 */
export async function retryOnDuplicate<T>(
  model: Prisma.ModelName,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!isUniqueViolation(error, model)) throw error;
    return run();
  }
}
