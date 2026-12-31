import { createHash, randomUUID } from 'node:crypto';
import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { Capability } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { isUniqueViolation } from '../../../shared/database/errors.ts';
import { addDays, endOfDay, todayInBrazil } from '../../../shared/time/civil-date.ts';
import { MembershipsService } from '../access/memberships.service.ts';

const BASE_CAPABILITIES: Capability[] = ['COMPANY', 'FINANCIAL', 'FISCAL'];

/**
 * Identificador do tenant criado por um usuário. Por ser sempre o mesmo, a chave primária
 * impede um segundo tenant quando o pedido é repetido ou chega duas vezes ao mesmo tempo.
 * Não é segredo e não concede acesso.
 */
function ownTenantId(userId: string): string {
  const bytes = createHash('sha256').update(`eloide:tenant:${userId}`).digest().subarray(0, 16);
  // UUID versão 8: conteúdo definido pela aplicação (RFC 9562).
  bytes[6] = (bytes[6]! & 0x0f) | 0x80;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return bytes.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/** Quem cadastrou a empresa e desde quando, para quem administra o sistema. */
export interface CustomerRecord {
  tenantId: string;
  createdAt: Date;
  owner: { name: string; email: string } | null;
  deletionRequestedAt: Date | null;
}

@Injectable()
export class TenantsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
  ) {}

  /** Todos os clientes, do mais novo ao mais antigo, ou só um. `tx` vem de `withPlatformAdmin`. */
  async listForAdmin(tx: TenantTransaction, tenantId?: string): Promise<CustomerRecord[]> {
    const tenants = await tx.tenant.findMany({
      ...(tenantId && { where: { id: tenantId } }),
      select: {
        id: true,
        createdAt: true,
        memberships: {
          where: { role: 'OWNER' },
          select: { user: { select: { name: true, email: true } } },
          orderBy: { createdAt: 'asc' },
          take: 1,
        },
        deletionRequests: { where: { cancelledAt: null }, select: { requestedAt: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return tenants.map(({ id, createdAt, memberships, deletionRequests }) => ({
      tenantId: id,
      createdAt,
      owner: memberships[0]?.user ?? null,
      deletionRequestedAt: deletionRequests[0]?.requestedAt ?? null,
    }));
  }

  /**
   * Cria o tenant do usuário, com ele como dono, e executa `work` na mesma transação:
   * ou tudo é gravado, ou nada. Se o tenant já existe, `work` não é executado.
   */
  async provision(
    userId: string,
    work: (tx: TenantTransaction, tenantId: string) => Promise<void>,
  ): Promise<{ tenantId: string; created: boolean }> {
    const tenantId = ownTenantId(userId);
    try {
      await this.database.withTenant(tenantId, async (tx) => {
        await tx.tenant.create({ data: { id: tenantId } });
        await tx.membership.create({ data: { tenantId, userId, role: 'OWNER' } });
        // Todo tenant começa com os recursos básicos ligados e com direito a eles, pelo
        // prazo do teste grátis, se houver um.
        await tx.tenantCapability.createMany({
          data: BASE_CAPABILITIES.map((capability) => ({ tenantId, capability })),
        });
        const { days } = await tx.trialOffer.findUniqueOrThrow({ where: { id: 1 } });
        const validTo = days === null ? null : endOfDay(addDays(todayInBrazil(), days));
        await tx.tenantEntitlement.createMany({
          data: BASE_CAPABILITIES.map((capability) => ({
            tenantId,
            id: randomUUID(),
            capability,
            validTo,
          })),
        });
        await work(tx, tenantId);
      });
      return { tenantId, created: true };
    } catch (error) {
      if (!isUniqueViolation(error, 'Tenant')) throw error;
    }

    const memberships = await this.memberships.listForUser(userId);
    if (!memberships.some((membership) => membership.tenantId === tenantId)) {
      throw new ForbiddenException('Você não tem mais acesso à empresa que cadastrou.');
    }
    return { tenantId, created: false };
  }
}
