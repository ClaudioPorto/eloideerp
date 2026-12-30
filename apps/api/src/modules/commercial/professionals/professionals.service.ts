import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ProfessionalModel } from '../../../generated/prisma/models.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { isUniqueViolation, retryOnDuplicate } from '../../../shared/database/errors.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { type CompanyTarget, registryUpdate } from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import type { ChangeOf } from '../fields.ts';

export interface ProfessionalData {
  name: string;
  /** O que a pessoa faz. */
  specialty: string | null;
}

export type NewProfessional = ProfessionalData & { id: string };

export type ProfessionalChange = ChangeOf<ProfessionalData> & { archived?: boolean | undefined };

/** Quem atende na empresa. Não tem senha nem acesso ao sistema. */
@Injectable()
export class ProfessionalsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Inclui os arquivados. */
  list(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const professionals = await tx.professional.findMany({
        where: { tenantId, companyId },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return professionals.map(toView);
    });
  }

  /** Confere se dá para marcar horários com a pessoa. */
  async requireActive(tx: TenantTransaction, tenantId: string, companyId: string, id: string) {
    const professional = await tx.professional.findFirst({ where: { tenantId, companyId, id } });
    if (!professional) throw new NotFoundException('Profissional não encontrado.');
    if (professional.archivedAt) {
      throw new ConflictException('Este profissional está arquivado. Reative-o antes.');
    }
  }

  /**
   * Repetir o pedido com o mesmo `id` devolve o cadastro já gravado, mesmo com outros dados: ele
   * pode ter sido editado entre um envio e outro.
   */
  create({ tenantId, companyId, userId }: CompanyTarget, { id, ...data }: NewProfessional) {
    return this.#refusingRepeated(
      retryOnDuplicate('Professional', () =>
        this.database.withTenant(tenantId, async (tx) => {
          await this.companies.requireCompany(tx, tenantId, companyId);
          const existing = await tx.professional.findUnique({
            where: { tenantId_id: { tenantId, id } },
          });
          if (existing?.companyId === companyId) return toView(existing);
          if (existing) throw new ConflictException('Este identificador já foi usado.');
          const professional = await tx.professional.create({
            data: { ...data, tenantId, id, companyId },
          });
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: 'PROFESSIONAL_CREATED',
            subjectId: id,
          });
          return toView(professional);
        }),
      ),
    );
  }

  /** Pedido repetido não muda nada. Arquivar não mexe no que já está marcado. */
  change({ tenantId, companyId, userId }: CompanyTarget, id: string, change: ProfessionalChange) {
    return this.#refusingRepeated(
      this.database.withTenant(tenantId, async (tx) => {
        const current = await tx.professional.findFirst({ where: { tenantId, companyId, id } });
        if (!current) throw new NotFoundException('Profissional não encontrado.');
        const { data, events } = registryUpdate(current, change);
        if (events.length === 0) return toView(current);
        const professional = await tx.professional.update({
          where: { tenantId_id: { tenantId, id } },
          data,
        });
        for (const event of events) {
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: `PROFESSIONAL_${event}`,
            subjectId: id,
          });
        }
        return toView(professional);
      }),
    );
  }

  async #refusingRepeated<T>(work: Promise<T>): Promise<T> {
    try {
      return await work;
    } catch (error) {
      if (!isUniqueViolation(error, 'Professional')) throw error;
      throw new ConflictException('Já existe um profissional ativo com este nome.');
    }
  }
}

const toView = ({ id, name, specialty, archivedAt }: ProfessionalModel) => ({
  id,
  name,
  specialty,
  archived: archivedAt !== null,
});
