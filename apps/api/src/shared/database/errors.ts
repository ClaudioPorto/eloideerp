import { Prisma } from '../../generated/prisma/client.ts';

/** Indica se o banco recusou um registro repetido do modelo informado. */
export function isUniqueViolation(error: unknown, model: Prisma.ModelName): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    error.meta?.modelName === model
  );
}
