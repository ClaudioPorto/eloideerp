import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { AuditService, TenantsService } from '../../platform/index.ts';
import { ProfilesService, toProfileView, validToday } from '../profiles/profiles.service.ts';

export interface NewCompany {
  cnpj: string;
  legalName: string;
  tradeName: string | null;
  /** Primeiro dia como MEI. */
  meiSince: string;
}

@Injectable()
export class CompaniesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(TenantsService) private readonly tenants: TenantsService,
    @Inject(ProfilesService) private readonly profiles: ProfilesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /**
   * Cria tenant, organização, empresa, estabelecimento e perfil de MEI em uma única transação.
   * Repetir o pedido com o mesmo CNPJ devolve o cadastro existente, sem alterá-lo.
   */
  async register(userId: string, data: NewCompany): Promise<string> {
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

  /** Se o CNPJ, sem pontuação, é de um estabelecimento da empresa. */
  async hasCnpj(tx: TenantTransaction, tenantId: string, companyId: string, cnpj: string) {
    return (await tx.establishment.count({ where: { tenantId, companyId, cnpj } })) > 0;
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
        },
        orderBy: { createdAt: 'asc' },
      }),
    );
    return companies.map(({ profiles: [current], ...company }) => ({
      ...company,
      currentProfile: current ? toProfileView(current) : null,
    }));
  }
}
