import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { type Prisma, PrismaClient } from '../../generated/prisma/client.ts';
import { APP_CONFIG, type AppConfig } from '../config/config.ts';

export type TenantTransaction = Prisma.TransactionClient;

/**
 * Único acesso ao banco. O cliente Prisma é privado para que nenhuma consulta de negócio
 * rode fora de uma transação com tenant definido (ADR-0003).
 */
@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  readonly #prisma: PrismaClient;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.#prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: config.DATABASE_URL,
        connectionTimeoutMillis: 5_000,
      }),
    });
  }

  /**
   * Executa `work` em uma transação restrita ao tenant.
   * `tenantId` deve vir da sessão autenticada, nunca de dados enviados pelo cliente.
   */
  withTenant<T>(tenantId: string, work: (tx: TenantTransaction) => Promise<T>): Promise<T> {
    return this.#prisma.$transaction(async (tx) => {
      // O terceiro argumento limita o valor a esta transação: ele não vaza pelo pool.
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}::uuid::text, true)`;
      return work(tx);
    });
  }

  async ping(): Promise<void> {
    await this.#prisma.$queryRaw`SELECT 1`;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.#prisma.$disconnect();
  }
}
