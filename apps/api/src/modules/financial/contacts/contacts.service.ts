import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import type { ContactModel } from '../../../generated/prisma/models.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { isUniqueViolation, retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { AuditService } from '../../platform/index.ts';
import { type CompanyTarget, registryUpdate } from '../registry.ts';

export interface NewContact {
  name: string;
  document: string | null;
  email: string | null;
  phone: string | null;
  /** Menor valor de compra que o fornecedor aceita. */
  minOrder: Prisma.Decimal | null;
  /** Quanto o fornecedor cobra para entregar uma compra. */
  freight: Prisma.Decimal | null;
  /** Em quais listas aparece: pelo menos uma. */
  isCustomer: boolean;
  isSupplier: boolean;
}

/** O que um documento recebido diz do fornecedor. */
export type SupplierData = Pick<NewContact, 'name' | 'document' | 'email' | 'phone'>;

export const MAX_NAME = 120;

/** De que lado de uma venda ou compra o cadastro está. */
export type ContactRole = 'customer' | 'supplier';

export const roleOf = (kind: 'INCOME' | 'EXPENSE'): ContactRole =>
  kind === 'INCOME' ? 'customer' : 'supplier';

/** Sem `id`, quem o cria é a API. */
export type ContactCreation = NewContact & { id?: string | undefined };

export type ContactChange = { [Field in keyof NewContact]?: NewContact[Field] | undefined } & {
  archived?: boolean | undefined;
};

/** Clientes e fornecedores. A mesma pessoa pode ser os dois. */
export interface ContactSummary {
  id: string;
  name: string;
  document: string | null;
}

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

  /**
   * Confere se o cadastro pode receber registros novos. Quem passa a ser usado de outro jeito entra
   * também na outra lista. Sem `role`, continua só nas que já está.
   */
  async requireActive(
    tx: TenantTransaction,
    tenantId: string,
    companyId: string,
    id: string,
    role?: ContactRole,
  ) {
    const contact = await tx.contact.findFirst({ where: { tenantId, companyId, id } });
    if (!contact) throw new NotFoundException('Cliente ou fornecedor não encontrado.');
    if (contact.archivedAt) {
      throw new ConflictException('Este cliente ou fornecedor está arquivado. Reative-o antes.');
    }
    if (!role) return;
    const field = role === 'customer' ? 'isCustomer' : 'isSupplier';
    if (!contact[field]) {
      await tx.contact.update({
        where: { tenantId_id: { tenantId, id } },
        data: { [field]: true },
      });
    }
  }

  /**
   * Repetir o pedido com o mesmo `id` devolve o cadastro já gravado, mesmo com outros dados: ele
   * pode ter sido editado entre um envio e outro.
   */
  create(
    { tenantId, companyId, userId }: CompanyTarget,
    { id = randomUUID(), ...data }: ContactCreation,
  ) {
    requireRole(data);
    return this.#refusingRepeated(
      retryOnDuplicate('Contact', () =>
        this.database.withTenant(tenantId, async (tx) => {
          await this.companies.requireCompany(tx, tenantId, companyId);
          const existing = await tx.contact.findUnique({
            where: { tenantId_id: { tenantId, id } },
          });
          if (existing?.companyId === companyId) return toView(existing);
          if (existing) throw new ConflictException('Este identificador já foi usado.');
          const contact = await tx.contact.create({ data: { ...data, tenantId, id, companyId } });
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: 'CONTACT_CREATED',
            subjectId: contact.id,
          });
          return toView(contact);
        }),
      ),
    );
  }

  /**
   * Fornecedor de um documento recebido: o que já tem o CNPJ ou CPF; senão, o de mesmo nome sem
   * documento, que passa a ter; senão, um novo. Uma filial com o nome de outra ganha o documento no
   * nome, porque o nome não se repete.
   */
  async findOrCreateSupplier(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    { name, document, email, phone }: SupplierData,
  ): Promise<string> {
    if (document) {
      const known = await tx.contact.findFirst({
        where: { tenantId, companyId, document },
        // Ativo primeiro.
        orderBy: { archivedAt: { sort: 'asc', nulls: 'first' } },
      });
      if (known) {
        await this.requireActive(tx, tenantId, companyId, known.id, 'supplier');
        return known.id;
      }
    }
    // A mesma comparação do índice que impede nomes repetidos.
    const [namesake] = await tx.$queryRaw<{ id: string; document: string | null }[]>`
      SELECT id, document FROM contact
      WHERE tenant_id = ${tenantId}::uuid AND company_id = ${companyId}::uuid
        AND archived_at IS NULL AND lower(name) = lower(${name})`;
    if (namesake && (!document || !namesake.document)) {
      await this.requireActive(tx, tenantId, companyId, namesake.id, 'supplier');
      if (document)
        await this.completeDocument(tx, { tenantId, companyId, userId }, namesake.id, document);
      return namesake.id;
    }
    const suffix = namesake ? ` (${document})` : '';
    const contact = await tx.contact.create({
      data: {
        ...{ tenantId, id: randomUUID(), companyId, document, email, phone },
        name: name.slice(0, MAX_NAME - suffix.length) + suffix,
        ...{ isCustomer: false, isSupplier: true },
      },
    });
    await this.audit.record(tx, {
      tenantId,
      userId,
      action: 'CONTACT_CREATED',
      subjectId: contact.id,
    });
    return contact.id;
  }

  /** Guarda o documento de quem ainda não tem um, se nenhum outro cadastro ativo já o usa. */
  async completeDocument(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    id: string,
    document: string,
  ) {
    const used = await tx.contact.findFirst({
      where: { tenantId, companyId, document, archivedAt: null },
      select: { id: true },
    });
    if (used) return;
    const { count } = await tx.contact.updateMany({
      where: { tenantId, companyId, id, document: null },
      data: { document },
    });
    if (count === 0) return;
    await this.audit.record(tx, { tenantId, userId, action: 'CONTACT_CHANGED', subjectId: id });
  }

  /** Como outro módulo mostra cada cadastro, pelo `id`, também os arquivados. */
  async summaries(tx: TenantTransaction, tenantId: string, ids: string[]) {
    const contacts = await tx.contact.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, name: true, document: true },
    });
    return new Map<string, ContactSummary>(contacts.map((contact) => [contact.id, contact]));
  }

  /** Pedido repetido não muda nada. */
  change({ tenantId, companyId, userId }: CompanyTarget, id: string, change: ContactChange) {
    return this.#refusingRepeated(
      this.database.withTenant(tenantId, async (tx) => {
        const current = await tx.contact.findFirst({ where: { tenantId, companyId, id } });
        if (!current) throw new NotFoundException('Cliente ou fornecedor não encontrado.');
        const { data, events } = registryUpdate(current, change);
        if (events.length === 0) return toView(current);
        requireRole({ ...current, ...data });
        const contact = await tx.contact.update({
          where: { tenantId_id: { tenantId, id } },
          data,
        });
        for (const event of events) {
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: `CONTACT_${event}`,
            subjectId: id,
          });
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

function requireRole({ isCustomer, isSupplier }: Pick<NewContact, 'isCustomer' | 'isSupplier'>) {
  if (!isCustomer && !isSupplier) {
    throw new BadRequestException('Marque se é cliente, fornecedor ou os dois.');
  }
}

function toView(contact: ContactModel) {
  const { id, name, document, email, phone, minOrder, freight, archivedAt } = contact;
  const { isCustomer, isSupplier, createdAt } = contact;
  return {
    ...{ id, name, document, email, phone },
    minOrder: minOrder && moneyToJson(minOrder),
    freight: freight && moneyToJson(freight),
    ...{ isCustomer, isSupplier },
    createdAt: createdAt.toISOString(),
    archived: archivedAt !== null,
  };
}
