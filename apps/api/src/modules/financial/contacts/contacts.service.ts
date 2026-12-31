import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import type { CollaboratorBond, SelfEmployedKind } from '../../../generated/prisma/enums.ts';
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
  /** O que a pessoa faz, se é colaborador. */
  specialty: string | null;
  /** Como o colaborador trabalha com a empresa. Nulo se ainda não foi informado. */
  bond: CollaboratorBond | null;
  /** Percentual do valor de cada serviço. Obrigatório para quem recebe comissão. */
  commissionRate: Prisma.Decimal | null;
  /** O que a pessoa aluga na empresa, como uma cadeira. */
  rentedSpace: string | null;
  /** O que ela é: pelo menos um. */
  isCustomer: boolean;
  isSupplier: boolean;
  isCollaborator: boolean;
}

/** O que um documento recebido diz do fornecedor. */
export type SupplierData = Pick<NewContact, 'name' | 'document' | 'email' | 'phone'>;

/** O dono do MEI, com os dados de pessoa física. */
export type OwnerData = Pick<NewContact, 'name' | 'phone' | 'specialty'> & { document: string };

/** O que um terceiro quer ganhar e quanto trabalha. */
export interface RatePlanData {
  workAs: SelfEmployedKind;
  desiredPay: Prisma.Decimal;
  /** Por mês: material, transporte, aluguel do espaço. */
  workExpenses: Prisma.Decimal;
  daysPerMonth: number;
  hoursPerDay: Prisma.Decimal;
}

export const MAX_NAME = 120;

export const CONTACT_ROLES = ['customer', 'supplier', 'collaborator'] as const;

export type ContactRole = (typeof CONTACT_ROLES)[number];

/** De que lado de uma venda ou compra o cadastro está. */
type TradeRole = Exclude<ContactRole, 'collaborator'>;

const roleOf = (kind: 'INCOME' | 'EXPENSE'): TradeRole =>
  kind === 'INCOME' ? 'customer' : 'supplier';

/** Sem `id`, quem o cria é a API. */
export type ContactCreation = NewContact & { id?: string | undefined };

export type ContactChange = { [Field in keyof NewContact]?: NewContact[Field] | undefined } & {
  archived?: boolean | undefined;
};

const ROLES = { customer: true, supplier: true, collaborator: true } satisfies Prisma.PersonInclude;

type WithRoles = Prisma.PersonGetPayload<{ include: typeof ROLES }>;

export interface ContactSummary {
  id: string;
  name: string;
  document: string | null;
}

/**
 * Cadastro único de pessoas e empresas. Nome, documento e contato ficam em `person`, e o que é só de
 * cliente, fornecedor ou colaborador, na tabela de cada um. A mesma pessoa pode ser mais de um.
 */
@Injectable()
export class ContactsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Os que têm pelo menos um dos papéis, com os arquivados. */
  list(tenantId: string, companyId: string, roles: readonly ContactRole[]) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const contacts = await tx.person.findMany({
        where: { tenantId, companyId, OR: roles.map((role) => ({ [role]: { isNot: null } })) },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        include: ROLES,
      });
      return contacts.map(toView);
    });
  }

  /**
   * Confere se o cadastro pode receber registros novos. Quem passa a ser usado de outro jeito entra
   * também na lista que faltava. Sem `role`, continua só nas que já está.
   */
  async requireActive(
    tx: TenantTransaction,
    tenantId: string,
    companyId: string,
    id: string,
    role?: TradeRole,
  ) {
    const contact = await tx.person.findFirst({
      where: { tenantId, companyId, id },
      include: ROLES,
    });
    if (!contact) throw new NotFoundException('Cliente ou fornecedor não encontrado.');
    if (contact.archivedAt) {
      throw new ConflictException('Este cadastro está arquivado. Reative-o antes.');
    }
    if (role && !contact[role]) await this.#addRole(tx, tenantId, id, role);
  }

  /**
   * Como `requireActive`, para quem paga ou recebe no Financeiro. Um colaborador continua só nas
   * listas em que está: o salário não faz dele fornecedor, nem o aluguel do espaço, cliente.
   */
  async requireParty(
    tx: TenantTransaction,
    tenantId: string,
    companyId: string,
    id: string,
    kind: 'INCOME' | 'EXPENSE',
  ) {
    const collaborator = await tx.collaborator.findUnique({
      where: { tenantId_personId: { tenantId, personId: id } },
      select: { personId: true },
    });
    const role = collaborator ? undefined : roleOf(kind);
    await this.requireActive(tx, tenantId, companyId, id, role);
  }

  /** Percentual de comissão que vale agora. */
  async commissionRate(tx: TenantTransaction, tenantId: string, id: string) {
    const collaborator = await tx.collaborator.findUnique({
      where: { tenantId_personId: { tenantId, personId: id } },
      select: { commissionRate: true },
    });
    return collaborator?.commissionRate ?? null;
  }

  /** Confere se a pessoa é colaborador da empresa, mesmo arquivada. */
  async requireCollaborator(
    tx: TenantTransaction,
    tenantId: string,
    companyId: string,
    id: string,
  ) {
    const person = await tx.person.findFirst({
      where: { tenantId, companyId, id, collaborator: { isNot: null } },
    });
    if (!person) throw new NotFoundException('Colaborador não encontrado.');
    return person;
  }

  /** Confere se dá para marcar horários com a pessoa. */
  async requireActiveCollaborator(
    tx: TenantTransaction,
    tenantId: string,
    companyId: string,
    id: string,
  ) {
    const person = await this.requireCollaborator(tx, tenantId, companyId, id);
    if (person.archivedAt) {
      throw new ConflictException('Este colaborador está arquivado. Reative-o antes.');
    }
  }

  /** O plano do terceiro, ou `null` antes de informar. */
  async ratePlan(tx: TenantTransaction, tenantId: string, companyId: string, id: string) {
    await this.requireCollaborator(tx, tenantId, companyId, id);
    const { bond, workAs, desiredPay, workExpenses, daysPerMonth, hoursPerDay } =
      await tx.collaborator.findUniqueOrThrow({
        where: { tenantId_personId: { tenantId, personId: id } },
      });
    // O banco só aceita os cinco juntos.
    const plan =
      workAs && desiredPay && workExpenses && daysPerMonth && hoursPerDay
        ? { workAs, desiredPay, workExpenses, daysPerMonth, hoursPerDay }
        : null;
    return { bond, plan };
  }

  async saveRatePlan(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    id: string,
    data: RatePlanData,
  ) {
    await this.requireActiveCollaborator(tx, tenantId, companyId, id);
    const { count } = await tx.collaborator.updateMany({
      where: { tenantId, personId: id, bond: { in: ['COMMISSION', 'SPACE_RENTAL'] } },
      data,
    });
    if (count === 0) {
      throw new ConflictException('O valor da hora é só de quem trabalha como terceiro.');
    }
    await this.audit.record(tx, { tenantId, userId, action: 'RATE_PLAN_SAVED', subjectId: id });
  }

  /**
   * Repetir o pedido com o mesmo `id` devolve o cadastro já gravado, mesmo com outros dados: ele
   * pode ter sido editado entre um envio e outro.
   */
  create(
    { tenantId, companyId, userId }: CompanyTarget,
    { id = randomUUID(), ...sent }: ContactCreation,
  ) {
    requireRole(sent);
    const data = withoutUnused(sent);
    requireCommission(data);
    if (data.bond === 'OWNER') throw new BadRequestException(OWNER_ELSEWHERE);
    return this.refusingRepeated(
      retryOnDuplicate('Person', () =>
        this.database.withTenant(tenantId, async (tx) => {
          await this.companies.requireCompany(tx, tenantId, companyId);
          const existing = await tx.person.findUnique({
            where: { tenantId_id: { tenantId, id } },
            include: ROLES,
          });
          if (existing?.companyId === companyId) return toView(existing);
          if (existing) throw new ConflictException('Este identificador já foi usado.');
          const { name, document, email, phone } = data;
          await tx.person.create({
            data: { tenantId, id, companyId, name, document, email, phone },
          });
          await this.#saveRoles(tx, tenantId, id, data);
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: 'CONTACT_CREATED',
            subjectId: id,
          });
          return toView(await requirePerson(tx, tenantId, companyId, id));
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
      const known = await tx.person.findFirst({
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
      SELECT id, document FROM person
      WHERE tenant_id = ${tenantId}::uuid AND company_id = ${companyId}::uuid
        AND archived_at IS NULL AND lower(name) = lower(${name})`;
    if (namesake && (!document || !namesake.document)) {
      await this.requireActive(tx, tenantId, companyId, namesake.id, 'supplier');
      if (document)
        await this.completeDocument(tx, { tenantId, companyId, userId }, namesake.id, document);
      return namesake.id;
    }
    const suffix = namesake ? ` (${document})` : '';
    const id = randomUUID();
    await tx.person.create({
      data: {
        ...{ tenantId, id, companyId, document, email, phone },
        name: name.slice(0, MAX_NAME - suffix.length) + suffix,
      },
    });
    await this.#addRole(tx, tenantId, id, 'supplier');
    await this.audit.record(tx, {
      tenantId,
      userId,
      action: 'CONTACT_CREATED',
      subjectId: id,
    });
    return id;
  }

  /**
   * O dono do MEI como colaborador. Sem `current`, aproveita o cadastro que já tem o CPF ou, sem
   * documento, o nome dele: a mesma pessoa não aparece duas vezes. Devolve o `id`.
   */
  async saveOwner(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    { specialty, ...data }: OwnerData,
    current?: string,
  ): Promise<string> {
    const found = current ?? (await findOwner(tx, tenantId, companyId, data));
    const id = found ?? randomUUID();
    const person = found
      ? await requirePerson(tx, tenantId, companyId, found)
      : await tx.person.create({ data: { tenantId, id, companyId, ...data }, include: ROLES });
    const { name, document, phone, archivedAt, collaborator } = person;
    const isSame =
      name === data.name &&
      document === data.document &&
      phone === data.phone &&
      !archivedAt &&
      collaborator?.bond === 'OWNER' &&
      collaborator.specialty === specialty;
    if (isSame) return id;
    await tx.person.update({
      where: { tenantId_id: { tenantId, id } },
      data: { ...data, archivedAt: null },
    });
    const work = { specialty, bond: 'OWNER', commissionRate: null, rentedSpace: null } as const;
    await tx.collaborator.upsert({
      where: { tenantId_personId: { tenantId, personId: id } },
      create: { tenantId, personId: id, ...work },
      update: work,
    });
    const action = found ? 'CONTACT_CHANGED' : 'CONTACT_CREATED';
    await this.audit.record(tx, { tenantId, userId, action, subjectId: id });
    return id;
  }

  /** Guarda o documento de quem ainda não tem um, se nenhum outro cadastro ativo já o usa. */
  async completeDocument(
    tx: TenantTransaction,
    { tenantId, companyId, userId }: CompanyTarget,
    id: string,
    document: string,
  ) {
    const used = await tx.person.findFirst({
      where: { tenantId, companyId, document, archivedAt: null },
      select: { id: true },
    });
    if (used) return;
    const { count } = await tx.person.updateMany({
      where: { tenantId, companyId, id, document: null },
      data: { document },
    });
    if (count === 0) return;
    await this.audit.record(tx, { tenantId, userId, action: 'CONTACT_CHANGED', subjectId: id });
  }

  /** Como outro módulo mostra cada cadastro, pelo `id`, também os arquivados. */
  async summaries(tx: TenantTransaction, tenantId: string, ids: string[]) {
    const contacts = await tx.person.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, name: true, document: true },
    });
    return new Map<string, ContactSummary>(contacts.map((contact) => [contact.id, contact]));
  }

  /** Pedido repetido não muda nada. */
  change(
    { tenantId, companyId, userId }: CompanyTarget,
    id: string,
    { archived, ...change }: ContactChange,
  ) {
    return this.refusingRepeated(
      this.database.withTenant(tenantId, async (tx) => {
        await tx.$queryRaw`
          SELECT id FROM person
          WHERE tenant_id = ${tenantId}::uuid AND id = ${id}::uuid FOR UPDATE`;
        const person = await requirePerson(tx, tenantId, companyId, id);
        const current = toData(person);
        const next = withoutUnused({ ...current, ...definedIn(change) });
        requireRole(next);
        requireCommission(next);
        if (current.bond !== 'OWNER' && next.bond === 'OWNER') {
          throw new BadRequestException(OWNER_ELSEWHERE);
        }
        if (current.bond === 'OWNER' && (next.bond !== 'OWNER' || archived)) {
          throw new ConflictException(
            'O dono do MEI é sempre colaborador da empresa. Mude o salário e os dados dele no cadastro.',
          );
        }
        const { data, events } = registryUpdate(
          { ...current, archivedAt: person.archivedAt },
          { ...next, archived },
        );
        if (events.length === 0) return toView(person);
        const { name, document, email, phone } = next;
        await tx.person.update({
          where: { tenantId_id: { tenantId, id } },
          data: {
            ...{ name, document, email, phone },
            ...('archivedAt' in data && { archivedAt: data.archivedAt }),
          },
        });
        await this.#saveRoles(tx, tenantId, id, next);
        for (const event of events) {
          await this.audit.record(tx, {
            tenantId,
            userId,
            action: `CONTACT_${event}`,
            subjectId: id,
          });
        }
        return toView(await requirePerson(tx, tenantId, companyId, id));
      }),
    );
  }

  /** Deixa a pessoa só com os papéis marcados, cada um com os dados dele. */
  async #saveRoles(tx: TenantTransaction, tenantId: string, personId: string, data: NewContact) {
    const { minOrder, freight, specialty, bond, commissionRate, rentedSpace } = data;
    const key = { tenantId, personId };
    const where = { tenantId_personId: key };
    if (data.isCustomer) await this.#addRole(tx, tenantId, personId, 'customer');
    else await tx.customer.deleteMany({ where: key });
    if (data.isSupplier) {
      const terms = { minOrder, freight };
      await tx.supplier.upsert({ where, create: { ...key, ...terms }, update: terms });
    } else await tx.supplier.deleteMany({ where: key });
    if (data.isCollaborator) {
      const work = { specialty, bond, commissionRate, rentedSpace };
      await tx.collaborator.upsert({ where, create: { ...key, ...work }, update: work });
    } else await tx.collaborator.deleteMany({ where: key });
  }

  /** Dois pedidos ao mesmo tempo não se atrapalham. */
  async #addRole(tx: TenantTransaction, tenantId: string, personId: string, role: TradeRole) {
    const insert = { data: [{ tenantId, personId }], skipDuplicates: true };
    if (role === 'customer') await tx.customer.createMany(insert);
    else await tx.supplier.createMany(insert);
  }

  /** Explica a recusa do banco a um nome ou documento que outro cadastro já usa. */
  async refusingRepeated<T>(work: Promise<T>): Promise<T> {
    try {
      return await work;
    } catch (error) {
      if (!isUniqueViolation(error, 'Person')) throw error;
      throw new ConflictException(
        'Já existe um cadastro ativo com este nome ou este CPF ou CNPJ. Se é a mesma pessoa, edite o cadastro dela em Clientes, Fornecedores ou Colaboradores e marque também este.',
      );
    }
  }
}

const OWNER_ELSEWHERE = 'O dono do MEI é cadastrado com o salário e o dia do pagamento.';

async function findOwner(
  tx: TenantTransaction,
  tenantId: string,
  companyId: string,
  { name, document }: Pick<OwnerData, 'name' | 'document'>,
): Promise<string | undefined> {
  // O CPF vale mais do que o nome; `lower` é a comparação do índice que impede nomes repetidos.
  const [found] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM person
    WHERE tenant_id = ${tenantId}::uuid AND company_id = ${companyId}::uuid
      AND (document = ${document}
        OR (document IS NULL AND archived_at IS NULL AND lower(name) = lower(${name})))
    ORDER BY document NULLS LAST, archived_at NULLS FIRST LIMIT 1`;
  return found?.id;
}

function requireRole({ isCustomer, isSupplier, isCollaborator }: NewContact) {
  if (!isCustomer && !isSupplier && !isCollaborator) {
    throw new BadRequestException('Marque se é cliente, fornecedor ou colaborador.');
  }
}

function requireCommission({ bond, commissionRate }: NewContact) {
  if (bond === 'COMMISSION' && !commissionRate) {
    throw new BadRequestException('Informe o percentual da comissão.');
  }
}

async function requirePerson(
  tx: TenantTransaction,
  tenantId: string,
  companyId: string,
  id: string,
) {
  const person = await tx.person.findFirst({
    where: { tenantId, companyId, id },
    include: ROLES,
  });
  if (!person) throw new NotFoundException('Cadastro não encontrado.');
  return person;
}

/** Só os campos enviados. */
const definedIn = (fields: Partial<Record<keyof NewContact, unknown>>) =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as Partial<NewContact>;

/** O que é só de um papel, ou de um vínculo, some com ele. */
const withoutUnused = (data: NewContact): NewContact => ({
  ...data,
  ...(!data.isSupplier && { minOrder: null, freight: null }),
  ...(!data.isCollaborator && { specialty: null, bond: null }),
  ...(!(data.isCollaborator && (data.bond === 'EMPLOYEE' || data.bond === 'COMMISSION')) && {
    commissionRate: null,
  }),
  ...(!(data.isCollaborator && data.bond === 'SPACE_RENTAL') && { rentedSpace: null }),
});

const toData = ({ name, document, email, phone, ...roles }: WithRoles): NewContact => ({
  ...{ name, document, email, phone },
  minOrder: roles.supplier?.minOrder ?? null,
  freight: roles.supplier?.freight ?? null,
  specialty: roles.collaborator?.specialty ?? null,
  bond: roles.collaborator?.bond ?? null,
  commissionRate: roles.collaborator?.commissionRate ?? null,
  rentedSpace: roles.collaborator?.rentedSpace ?? null,
  isCustomer: roles.customer !== null,
  isSupplier: roles.supplier !== null,
  isCollaborator: roles.collaborator !== null,
});

function toView(person: WithRoles) {
  const { minOrder, freight, commissionRate, ...data } = toData(person);
  return {
    id: person.id,
    ...data,
    minOrder: minOrder && moneyToJson(minOrder),
    freight: freight && moneyToJson(freight),
    commissionRate: commissionRate && commissionRate.toFixed(),
    createdAt: person.createdAt.toISOString(),
    archived: person.archivedAt !== null,
  };
}
