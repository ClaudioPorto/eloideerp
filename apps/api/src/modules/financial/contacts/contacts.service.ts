import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ContactModel } from '../../../generated/prisma/models.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { isUniqueViolation } from '../../../shared/database/errors.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { AuditService } from '../../platform/index.ts';
import type { CompanyTarget } from '../registry.ts';

export interface NewContact {
  name: string;
  document: string | null;
  email: string | null;
  phone: string | null;
}

export type ContactChange = { [Field in keyof NewContact]?: NewContact[Field] | undefined } & {
  archived?: boolean | undefined;
};

/** Clientes e fornecedores. A mesma pessoa pode ser os dois; quem diz é cada título. */
@Injectable()
export class ContactsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Inclui os arquivados. */
  list(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const contacts = await tx.contact.findMany({
        where: { tenantId, companyId },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return contacts.map(toView);
    });
  }

  /** Confere se o cadastro pode receber registros novos. */
  async requireActive(tx: TenantTransaction, tenantId: string, companyId: string, id: string) {
    const contact = await tx.contact.findFirst({ where: { tenantId, companyId, id } });
    if (!contact) throw new NotFoundException('Cliente ou fornecedor não encontrado.');
    if (contact.archivedAt) {
      throw new ConflictException('Este cliente ou fornecedor está arquivado. Reative-o antes.');
    }
  }

  create({ tenantId, companyId, userId }: CompanyTarget, data: NewContact) {
    return this.#refusingRepeated(
      this.database.withTenant(tenantId, async (tx) => {
        await this.companies.requireCompany(tx, tenantId, companyId);
        const contact = await tx.contact.create({
          data: { ...data, tenantId, id: randomUUID(), companyId },
        });
        await this.audit.record(tx, {
          tenantId,
          userId,
          action: 'CONTACT_CREATED',
          subjectId: contact.id,
        });
        return toView(contact);
      }),
    );
  }

  /** Pedido repetido não muda nada. */
  change({ tenantId, companyId, userId }: CompanyTarget, id: string, change: ContactChange) {
    return this.#refusingRepeated(
      this.database.withTenant(tenantId, async (tx) => {
        const current = await tx.contact.findFirst({ where: { tenantId, companyId, id } });
        if (!current) throw new NotFoundException('Cliente ou fornecedor não encontrado.');
        const { archived, ...fields } = change;
        const data = Object.fromEntries(
          Object.entries(fields).filter(
            ([field, value]) =>
              value !== undefined && value !== current[field as keyof typeof fields],
          ),
        );
        const toggled = archived !== undefined && archived !== (current.archivedAt !== null);
        const actions = [
          ...(Object.keys(data).length > 0 ? (['CONTACT_CHANGED'] as const) : []),
          ...(toggled ? ([archived ? 'CONTACT_ARCHIVED' : 'CONTACT_RESTORED'] as const) : []),
        ];
        if (actions.length === 0) return toView(current);
        const contact = await tx.contact.update({
          where: { tenantId_id: { tenantId, id } },
          data: { ...data, ...(toggled && { archivedAt: archived ? new Date() : null }) },
        });
        for (const action of actions) {
          await this.audit.record(tx, { tenantId, userId, action, subjectId: id });
        }
        return toView(contact);
      }),
    );
  }

  async #refusingRepeated<T>(work: Promise<T>): Promise<T> {
    try {
      return await work;
    } catch (error) {
      if (!isUniqueViolation(error, 'Contact')) throw error;
      throw new ConflictException(
        'Já existe um cliente ou fornecedor ativo com este nome ou este CPF ou CNPJ.',
      );
    }
  }
}

function toView({ id, name, document, email, phone, archivedAt }: ContactModel) {
  return { id, name, document, email, phone, archived: archivedAt !== null };
}
