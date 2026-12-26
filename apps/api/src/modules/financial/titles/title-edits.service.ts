import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { TenantTransaction } from '../../../shared/database/database.service.ts';
import { AuditService } from '../../platform/index.ts';
import { CategoriesService } from '../categories/categories.service.ts';
import { ContactsService, roleOf } from '../contacts/contacts.service.ts';
import type { CompanyTarget } from '../registry.ts';
import { lockTitles } from './title-lock.ts';

/** O que se pode trocar depois de registrar, além da conta. */
export interface Classification {
  categoryId: string;
  contactId: string | null;
}

/** Troca a categoria e o cliente ou fornecedor, e guarda o que havia antes. */
@Injectable()
export class TitleEditsService {
  constructor(
    @Inject(CategoriesService) private readonly categories: CategoriesService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** O que não mudou não é conferido: pode ter sido arquivado depois do registro. */
  async requireChange(
    tx: TenantTransaction,
    { tenantId, companyId }: CompanyTarget,
    current: Classification & { kind: 'INCOME' | 'EXPENSE' },
    { categoryId, contactId }: Classification,
  ): Promise<boolean> {
    if (categoryId !== current.categoryId) {
      const { kind } = await this.categories.requireActive(tx, tenantId, companyId, categoryId);
      if (kind !== current.kind) {
        throw new BadRequestException(
          `Escolha uma categoria de ${current.kind === 'EXPENSE' ? 'despesa' : 'receita'}.`,
        );
      }
    }
    if (contactId && contactId !== current.contactId) {
      await this.contacts.requireActive(tx, tenantId, companyId, contactId, roleOf(current.kind));
    }
    return categoryId !== current.categoryId || contactId !== current.contactId;
  }

  /**
   * Vale para o título, os pagamentos dele e as outras parcelas da mesma venda ou compra. Repetir
   * não muda nada.
   */
  async edit(
    tx: TenantTransaction,
    target: CompanyTarget,
    titleId: string,
    { categoryId, contactId }: Classification,
  ): Promise<void> {
    const { tenantId, companyId, userId } = target;
    const title = await tx.financialTitle.findFirst({
      where: { tenantId, companyId, id: titleId },
    });
    if (!title) throw new NotFoundException('Registro não encontrado.');
    const { installmentPlanId } = title;
    const where = {
      ...{ tenantId, companyId },
      ...(installmentPlanId ? { installmentPlanId } : { id: titleId }),
    };
    const ids = (await tx.financialTitle.findMany({ where, select: { id: true } })).map(
      ({ id }) => id,
    );
    await lockTitles(tx, tenantId, ids);
    // Lê de novo: outra edição ou um cancelamento pode ter terminado durante a espera.
    const titles = await tx.financialTitle.findMany({ where, include: { cancellation: true } });
    if (titles.some(({ id, cancellation }) => id === titleId && cancellation)) {
      throw new ConflictException('Este registro foi cancelado.');
    }
    const changed = [];
    for (const item of titles) {
      if (item.cancellation) continue;
      if (await this.requireChange(tx, target, item, { categoryId, contactId })) changed.push(item);
    }
    if (changed.length === 0) return;
    await tx.financialEdit.createMany({
      data: changed.map((item) => ({
        tenantId,
        id: randomUUID(),
        titleId: item.id,
        categoryId: item.categoryId,
        contactId: item.contactId,
        createdBy: userId,
      })),
    });
    // A chave estrangeira leva a categoria nova aos pagamentos de cada título.
    await tx.financialTitle.updateMany({
      where: { tenantId, id: { in: changed.map(({ id }) => id) } },
      data: { categoryId, contactId },
    });
    await this.audit.record(tx, {
      tenantId,
      userId,
      action: 'FINANCIAL_TITLE_EDITED',
      subjectId: installmentPlanId ?? titleId,
    });
  }
}
