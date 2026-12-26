import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import type { FinancialAccountKind } from '../../../generated/prisma/enums.ts';
import type { FinancialAccountModel } from '../../../generated/prisma/models.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { isUniqueViolation, retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate, toDbDate } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { AuditService } from '../../platform/index.ts';
import { type CompanyTarget, difference, type RegistryChange } from '../registry.ts';

export interface NewAccount {
  name: string;
  kind: FinancialAccountKind;
  openingBalance: Prisma.Decimal;
  openingDate: string;
}

/** Sem `id`, quem o cria é a API. */
export type AccountCreation = NewAccount & { id?: string | undefined };

@Injectable()
export class AccountsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Inclui as arquivadas. */
  list(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const accounts = await tx.financialAccount.findMany({
        where: { tenantId, companyId },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return accounts.map(toView);
    });
  }

  /** Conta que pode receber um movimento nessa data. `movement` é como a recusa o chama. */
  async requireUsable(
    tx: TenantTransaction,
    { tenantId, companyId }: CompanyTarget,
    id: string,
    date: string,
    movement: string,
  ) {
    const account = await tx.financialAccount.findFirst({ where: { tenantId, companyId, id } });
    if (!account) throw new NotFoundException('Conta não encontrada.');
    if (account.archivedAt) {
      throw new ConflictException(
        `A conta ${account.name} está arquivada. Reative-a ou escolha outra.`,
      );
    }
    if (toDbDate(date) < account.openingDate) {
      const [year, month, day] = fromDbDate(account.openingDate).split('-');
      throw new BadRequestException(
        `${movement} não pode ser anterior ao saldo inicial da conta ${account.name}, de ${day}/${month}/${year}.`,
      );
    }
  }

  /** Repetir o pedido com o mesmo `id` devolve o que já foi gravado. */
  async create(
    { tenantId, companyId, userId }: CompanyTarget,
    { id = randomUUID(), ...data }: AccountCreation,
  ) {
    return this.#refusingRepeatedName(
      retryOnDuplicate('FinancialAccount', () =>
        this.database.withTenant(tenantId, async (tx) => {
          await this.companies.requireCompany(tx, tenantId, companyId);
          const existing = await tx.financialAccount.findUnique({
            where: { tenantId_id: { tenantId, id } },
          });
          if (existing?.companyId === companyId) return toView(existing);
          if (existing) throw new ConflictException('Este identificador já foi usado.');
          const account = await tx.financialAccount.create({
            data: {
              ...data,
              tenantId,
              id,
              companyId,
              openingDate: toDbDate(data.openingDate),
            },
          });
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: 'FINANCIAL_ACCOUNT_CREATED',
            subjectId: account.id,
          });
          return toView(account);
        }),
      ),
    );
  }

  async change({ tenantId, companyId, userId }: CompanyTarget, id: string, change: RegistryChange) {
    return this.#refusingRepeatedName(
      this.database.withTenant(tenantId, async (tx) => {
        const current = await tx.financialAccount.findFirst({ where: { tenantId, companyId, id } });
        if (!current) throw new NotFoundException('Conta não encontrada.');
        const { data, events } = difference(current, change);
        if (events.length === 0) return toView(current);
        const account = await tx.financialAccount.update({
          where: { tenantId_id: { tenantId, id } },
          data,
        });
        for (const event of events) {
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: `FINANCIAL_ACCOUNT_${event}`,
            subjectId: id,
          });
        }
        return toView(account);
      }),
    );
  }

  async #refusingRepeatedName<T>(work: Promise<T>): Promise<T> {
    try {
      return await work;
    } catch (error) {
      if (!isUniqueViolation(error, 'FinancialAccount')) throw error;
      throw new ConflictException('Já existe uma conta ativa com este nome.');
    }
  }
}

function toView(account: FinancialAccountModel) {
  return {
    id: account.id,
    name: account.name,
    kind: account.kind,
    openingBalance: moneyToJson(account.openingBalance),
    openingDate: fromDbDate(account.openingDate),
    archived: account.archivedAt !== null,
  };
}
