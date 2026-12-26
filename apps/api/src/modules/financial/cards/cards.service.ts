import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CreditCardModel } from '../../../generated/prisma/models.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { isUniqueViolation, retryOnDuplicate } from '../../../shared/database/errors.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { AuditService } from '../../platform/index.ts';
import { type CompanyTarget, registryUpdate } from '../registry.ts';
import { dayInMonth } from '../titles/installments.ts';

export interface NewCard {
  name: string;
  closingDay: number;
  dueDay: number;
}

export type CardChange = { [Field in keyof NewCard]?: NewCard[Field] | undefined } & {
  archived?: boolean | undefined;
};

/** Sem `id`, quem o cria é a API. */
export type CardCreation = NewCard & { id?: string | undefined };

@Injectable()
export class CardsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Inclui os arquivados. */
  list(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const cards = await tx.creditCard.findMany({
        where: { tenantId, companyId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      return cards.map(toView);
    });
  }

  async requireCard(
    tx: TenantTransaction,
    { tenantId, companyId }: Omit<CompanyTarget, 'userId'>,
    id: string,
  ) {
    const card = await tx.creditCard.findFirst({ where: { tenantId, companyId, id } });
    if (!card) throw new NotFoundException('Cartão não encontrado.');
    return card;
  }

  /** Confere se o cartão aceita compras e se há fatura dele que vence em `dueDate`. */
  async requireUsable(
    tx: TenantTransaction,
    target: Omit<CompanyTarget, 'userId'>,
    id: string,
    dueDate: string,
  ) {
    const card = await this.requireCard(tx, target, id);
    if (card.archivedAt) {
      throw new ConflictException('Este cartão está arquivado. Reative-o ou escolha outro.');
    }
    if (dueDate !== dayInMonth(dueDate.slice(0, 7), card.dueDay)) {
      throw new BadRequestException(`As faturas deste cartão vencem no dia ${card.dueDay}.`);
    }
  }

  /** Repetir o pedido com o mesmo `id` devolve o que já foi gravado. */
  create(
    { tenantId, companyId, userId }: CompanyTarget,
    { id = randomUUID(), ...data }: CardCreation,
  ) {
    return this.#refusingRepeatedName(
      retryOnDuplicate('CreditCard', () =>
        this.database.withTenant(tenantId, async (tx) => {
          await this.companies.requireCompany(tx, tenantId, companyId);
          const existing = await tx.creditCard.findUnique({
            where: { tenantId_id: { tenantId, id } },
          });
          if (existing?.companyId === companyId) return toView(existing);
          if (existing) throw new ConflictException('Este identificador já foi usado.');
          const card = await tx.creditCard.create({
            data: { ...data, tenantId, id, companyId },
          });
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: 'CREDIT_CARD_CREATED',
            subjectId: card.id,
          });
          return toView(card);
        }),
      ),
    );
  }

  /** Pedido repetido não muda nada. Dias novos não mexem nas compras já registradas. */
  change({ tenantId, companyId, userId }: CompanyTarget, id: string, change: CardChange) {
    return this.#refusingRepeatedName(
      this.database.withTenant(tenantId, async (tx) => {
        const current = await this.requireCard(tx, { tenantId, companyId }, id);
        const { data, events } = registryUpdate(current, change);
        if (events.length === 0) return toView(current);
        const card = await tx.creditCard.update({
          where: { tenantId_id: { tenantId, id } },
          data,
        });
        for (const event of events) {
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: `CREDIT_CARD_${event}`,
            subjectId: id,
          });
        }
        return toView(card);
      }),
    );
  }

  async #refusingRepeatedName<T>(work: Promise<T>): Promise<T> {
    try {
      return await work;
    } catch (error) {
      if (!isUniqueViolation(error, 'CreditCard')) throw error;
      throw new ConflictException('Já existe um cartão ativo com este nome.');
    }
  }
}

function toView({ id, name, closingDay, dueDay, archivedAt }: CreditCardModel) {
  return { id, name, closingDay, dueDay, archived: archivedAt !== null };
}
