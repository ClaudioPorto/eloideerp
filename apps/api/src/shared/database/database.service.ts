import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { type Prisma, PrismaClient } from '../../generated/prisma/client.ts';
import { databaseConnection } from './connection.ts';
import { LATEST_MIGRATION } from './latest-migration.ts';
import { APP_CONFIG, type AppConfig } from '../config/config.ts';

export type TenantTransaction = Prisma.TransactionClient;

/** Tabelas do schema `identity`, sem acesso às tabelas de negócio. */
export type IdentityClient = Pick<
  PrismaClient,
  'user' | 'session' | 'account' | 'passkey' | 'verification' | 'rateLimit' | '$transaction'
>;

/** Erros do servidor e quem administra o sistema, sem acesso às tabelas de negócio. */
export type OperationClient = Pick<PrismaClient, 'serverError' | 'platformAdmin'>;

/** O que o EloideERP vende, igual para todos: nada aqui é de um cliente. */
export type CatalogClient = Pick<PrismaClient, 'plan' | 'trialOffer'>;

/**
 * Único acesso ao banco. O cliente Prisma é privado para que nenhuma consulta de negócio
 * rode fora de uma transação com tenant definido (ADR-0003).
 */
@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  readonly #prisma: PrismaClient;

  /** Uso exclusivo do módulo de identidade: estas tabelas não pertencem a um tenant. */
  readonly identity: IdentityClient;

  /** Uso exclusivo de quem opera o sistema: estas tabelas não pertencem a um tenant. */
  readonly operation: OperationClient;

  /** Planos e teste grátis, para quem ainda não tem conta. Estas tabelas não pertencem a um tenant. */
  readonly catalog: CatalogClient;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.#prisma = new PrismaClient({
      adapter: new PrismaPg({
        ...databaseConnection(config.DATABASE_URL),
        max: config.DATABASE_POOL_MAX,
        connectionTimeoutMillis: 5_000,
      }),
    });
    const $transaction: PrismaClient['$transaction'] = this.#prisma.$transaction.bind(this.#prisma);
    const { user, session, account, passkey, verification, rateLimit } = this.#prisma;
    const { serverError, platformAdmin, plan, trialOffer } = this.#prisma;
    this.operation = { serverError, platformAdmin };
    this.catalog = { plan, trialOffer };
    this.identity = {
      user,
      session,
      account,
      passkey,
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

  /**
   * Executa `work` em uma transação que lê o cadastro e a licença de todos os clientes. O banco
   * confere se a pessoa administra o sistema; se não, nada aparece. Não serve para gravar.
   */
  withPlatformAdmin<T>(userId: string, work: (tx: TenantTransaction) => Promise<T>): Promise<T> {
    return this.#prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.admin_id', ${userId}::uuid::text, true)`;
      return work(tx);
    });
  }

  async ping(): Promise<void> {
    await this.#prisma.$queryRaw`SELECT 1`;
  }

  /**
   * Diz se o banco já tem a migração mais nova que este código conhece. Um banco à frente do
   * código também serve: é o que acontece ao voltar para uma versão anterior.
   */
  async isMigrated(): Promise<boolean> {
    const [row] = await this.#prisma.$queryRaw<{ applied: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM public._prisma_migrations
         WHERE migration_name = ${LATEST_MIGRATION}
           AND finished_at IS NOT NULL AND rolled_back_at IS NULL
      ) AS applied`;
    return row!.applied;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.#prisma.$disconnect();
  }
}
