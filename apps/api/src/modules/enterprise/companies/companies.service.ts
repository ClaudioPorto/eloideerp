import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { AuditService, TenantsService } from '../../platform/index.ts';
import {
  ActivitiesService,
  activitySelect,
  toActivityView,
} from '../activities/activities.service.ts';
import { ProfilesService, toProfileView, validToday } from '../profiles/profiles.service.ts';

export interface NewCompany {
  cnpj: string;
  legalName: string;
  tradeName: string | null;
  /** Primeiro dia como MEI. */
  meiSince: string;
}

export interface CompanyName {
  tenantId: string;
  legalName: string;
  tradeName: string | null;
  cnpj: string | null;
}

@Injectable()
export class CompaniesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(TenantsService) private readonly tenants: TenantsService,
    @Inject(ProfilesService) private readonly profiles: ProfilesService,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /**
   * Cria tenant, organização, empresa, estabelecimento, atividades e perfil de MEI em uma única
   * transação. Se a consulta do CNPJ falhar, a empresa nasce sem atividades.
   * Repetir o pedido com o mesmo CNPJ devolve o cadastro existente, sem alterá-lo.
   */
  async register(userId: string, data: NewCompany): Promise<string> {
    // Antes da transação: a resposta pode demorar.
    const codes = await this.activities.codesFor(data.cnpj);
    const { tenantId, created } = await this.tenants.provision(userId, async (tx, tenantId) => {
      const organizationId = randomUUID();
      const companyId = randomUUID();
      await tx.organization.create({
        data: { tenantId, id: organizationId, name: data.legalName },
      });
      await tx.company.create({
        data: { tenantId, id: companyId, organizationId, legalName: data.legalName },
      });
      await tx.establishment.create({
        data: {
          tenantId,
          id: randomUUID(),
          companyId,
          cnpj: data.cnpj,
          tradeName: data.tradeName,
        },
      });
      await this.activities.create(tx, { tenantId, companyId }, codes);
      await this.profiles.createMei(tx, { tenantId, companyId, userId }, data.meiSince);
      await this.audit.record(tx, {
        tenantId,
        userId,
        action: 'COMPANY_REGISTERED',
        subjectId: companyId,
      });
    });
    if (created) return tenantId;

    const { cnpj } = data;
    const existing = await this.database.withTenant(tenantId, (tx) =>
      tx.establishment.findUnique({ where: { tenantId_cnpj: { tenantId, cnpj } } }),
    );
    if (!existing) throw new ConflictException('Sua conta já tem uma empresa com outro CNPJ.');
    return tenantId;
  }

  /** Recusa empresa que não é do tenant, com a mesma resposta de uma inexistente. */
  async requireCompany(tx: TenantTransaction, tenantId: string, companyId: string): Promise<void> {
    const count = await tx.company.count({ where: { tenantId, id: companyId } });
    if (count === 0) throw new NotFoundException('Empresa não encontrada.');
  }

  /**
   * Nome e CNPJ das empresas de todos os clientes, ou de um só. `tx` vem de `withPlatformAdmin` ou
   * de `withTenant`.
   */
  async listNames(tx: TenantTransaction, tenantId?: string): Promise<CompanyName[]> {
    const companies = await tx.company.findMany({
      ...(tenantId && { where: { tenantId } }),
      select: {
        tenantId: true,
        legalName: true,
        establishments: {
          select: { cnpj: true, tradeName: true },
          orderBy: { createdAt: 'asc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    return companies.map(({ establishments: [main], ...company }) => ({
      ...company,
      tradeName: main?.tradeName ?? null,
      cnpj: main?.cnpj ?? null,
    }));
  }

  async list(tenantId: string) {
    const companies = await this.database.withTenant(tenantId, (tx) =>
      tx.company.findMany({
        where: { tenantId },
        select: {
          id: true,
          legalName: true,
          establishments: {
            select: { id: true, cnpj: true, tradeName: true },
            orderBy: { createdAt: 'asc' },
          },
          profiles: { where: validToday(), include: { legalNature: true } },
          ...activitySelect,
        },
        orderBy: { createdAt: 'asc' },
      }),
    );
    return companies.map(({ profiles: [current], activities, features, ...company }) => ({
      ...company,
      ...toActivityView({ activities, features }),
      currentProfile: current ? toProfileView(current) : null,
    }));
  }
}
