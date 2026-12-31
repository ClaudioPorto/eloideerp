import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CompanyProfileModel, LegalNatureModel } from '../../../generated/prisma/models.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { fromDbDate, toDbDate, todayInBrazil } from '../../../shared/time/civil-date.ts';
import { AuditService } from '../../platform/index.ts';
import { type Classification, MEI, taxMethodFor } from './profile.ts';

export interface NewProfile extends Classification {
  validFrom: string;
}

interface Target {
  tenantId: string;
  companyId: string;
  userId: string;
}

@Injectable()
export class ProfilesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Primeiro perfil da empresa, gravado na mesma transação do cadastro. */
  async createMei(tx: TenantTransaction, target: Target, since: string): Promise<void> {
    await this.#insert(tx, target, { ...MEI, validFrom: since });
  }

  /** Encerra o perfil em aberto e começa outro. O período anterior continua registrado. */
  change(target: Target, next: NewProfile): Promise<void> {
    const { tenantId, companyId } = target;
    const validFrom = toDbDate(next.validFrom);
    return this.database.withTenant(tenantId, async (tx) => {
      const nature = await tx.legalNature.findUnique({ where: { code: next.legalNature } });
      if (!nature) throw new BadRequestException('Natureza jurídica não disponível.');

      const company = await tx.company.findUnique({
        where: { tenantId_id: { tenantId, id: companyId } },
        select: { profiles: { where: { validTo: null } } },
      });
      if (!company) throw new NotFoundException('Empresa não encontrada.');

      const [open] = company.profiles;
      if (open) {
        if (validFrom <= open.validFrom) {
          throw new ConflictException(
            `A mudança precisa começar depois de ${brazilian(open.validFrom)}, início do perfil atual.`,
          );
        }
        const { count } = await tx.companyProfile.updateMany({
          where: { tenantId, id: open.id, validTo: null },
          data: { validTo: validFrom },
        });
        // Outra pessoa encerrou o mesmo período enquanto esta transação esperava.
        if (count === 0) throw new ConflictException('O perfil acabou de mudar. Confira e repita.');
      }
      const profileId = await this.#insert(tx, target, next);
      await this.audit.record(tx, {
        tenantId,
        userId: target.userId,
        action: 'COMPANY_PROFILE_CHANGED',
        subjectId: profileId,
      });
    });
  }

  history(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      const company = await tx.company.findUnique({
        where: { tenantId_id: { tenantId, id: companyId } },
        select: {
          profiles: { include: { legalNature: true }, orderBy: { validFrom: 'desc' } },
        },
      });
      if (!company) throw new NotFoundException('Empresa não encontrada.');
      return company.profiles.map(toProfileView);
    });
  }

  /**
   * Início da atividade da empresa que era MEI no fim do ano, ou `null` se ela não era. É o começo
   * do primeiro perfil registrado.
   */
  async meiSince(
    tx: TenantTransaction,
    tenantId: string,
    companyId: string,
    year: number,
  ): Promise<string | null> {
    const lastDay = toDbDate(`${year}-12-31`);
    const profiles = await tx.companyProfile.findMany({
      where: { tenantId, companyId, validFrom: { lte: lastDay } },
      orderBy: { validFrom: 'asc' },
    });
    const [first, last] = [profiles.at(0), profiles.at(-1)];
    if (!first || !last || last.framework !== 'MEI') return null;
    if (last.validTo && last.validTo <= lastDay) return null;
    return fromDbDate(first.validFrom);
  }

  /** O perfil que vale hoje, ou `null`. */
  current(tx: TenantTransaction, tenantId: string, companyId: string) {
    return currentProfile(tx, tenantId, companyId);
  }

  /** Tempos em que a empresa é ou foi MEI. `to` é o primeiro dia fora de cada um. */
  async meiPeriods(tx: TenantTransaction, tenantId: string, companyId: string) {
    const profiles = await tx.companyProfile.findMany({
      where: { tenantId, companyId, framework: 'MEI' },
      orderBy: { validFrom: 'asc' },
    });
    return profiles.map(({ validFrom, validTo }) => ({
      from: fromDbDate(validFrom),
      to: validTo && fromDbDate(validTo),
    }));
  }

  async #insert(tx: TenantTransaction, target: Target, profile: NewProfile): Promise<string> {
    const id = randomUUID();
    await tx.companyProfile.create({
      data: {
        tenantId: target.tenantId,
        id,
        companyId: target.companyId,
        validFrom: toDbDate(profile.validFrom),
        legalNatureCode: profile.legalNature,
        framework: profile.framework,
        size: profile.size,
        taxRegime: profile.taxRegime,
        taxMethod: taxMethodFor(profile.framework),
        createdBy: target.userId,
      },
    });
    return id;
  }
}

function brazilian(date: Date): string {
  return fromDbDate(date).split('-').reverse().join('/');
}

/** O perfil que vale hoje, ou `null`, para quem já está em uma transação. */
export const currentProfile = (tx: TenantTransaction, tenantId: string, companyId: string) =>
  tx.companyProfile.findFirst({ where: { tenantId, companyId, ...validToday() } });

/** Filtro do perfil que vale hoje. */
export function validToday() {
  const today = toDbDate(todayInBrazil());
  return { validFrom: { lte: today }, OR: [{ validTo: null }, { validTo: { gt: today } }] };
}

export function toProfileView(profile: CompanyProfileModel & { legalNature: LegalNatureModel }) {
  return {
    validFrom: fromDbDate(profile.validFrom),
    validTo: profile.validTo && fromDbDate(profile.validTo),
    legalNature: { code: profile.legalNature.code, name: profile.legalNature.name },
    framework: profile.framework,
    size: profile.size,
    taxRegime: profile.taxRegime,
    taxMethod: profile.taxMethod,
  };
}
