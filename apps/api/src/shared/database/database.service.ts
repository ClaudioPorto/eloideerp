import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { type Prisma, PrismaClient } from '../../generated/prisma/client.ts';
import { databaseConnection } from './connection.ts';
import { APP_CONFIG, type AppConfig } from '../config/config.ts';

export type TenantTransaction = Prisma.TransactionClient;

/** Tabelas do schema `identity`, sem acesso às tabelas de negócio. */
export type IdentityClient = Pick<
  PrismaClient,
  'user' | 'session' | 'account' | 'verification' | 'rateLimit' | '$transaction'
>;

/**
 * Único acesso ao banco. O cliente Prisma é privado para que nenhuma consulta de negócio
 * rode fora de uma transação com tenant definido (ADR-0003).
 */
@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  readonly #prisma: PrismaClient;

  /** Uso exclusivo do módulo de identidade: estas tabelas não pertencem a um tenant. */
  readonly identity: IdentityClient;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.#prisma = new PrismaClient({
      adapter: new PrismaPg({
        ...databaseConnection(config.DATABASE_URL),
        max: config.DATABASE_POOL_MAX,
        connectionTimeoutMillis: 5_000,
      }),
    });
    const $transaction: PrismaClient['$transaction'] = this.#prisma.$transaction.bind(this.#prisma);
    const { user, session, account, verification, rateLimit } = this.#prisma;
    this.identity = {
      user,
      session,
      account,
      verification,
      rateLimit,
      $transaction,
    };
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

  /**
   * Executa `work` em uma transação que só enxerga os vínculos do próprio usuário.
   * Serve para descobrir a quais tenants ele pertence; dados de negócio usam `withTenant`.
   */
  withUser<T>(userId: string, work: (tx: TenantTransaction) => Promise<T>): Promise<T> {
    return this.#prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.user_id', ${userId}::uuid::text, true)`;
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
