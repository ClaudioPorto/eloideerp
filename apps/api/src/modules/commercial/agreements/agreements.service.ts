import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import type {
  AgreementBilling,
  AgreementKind,
  AgreementParty,
  AuditAction,
} from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate, toDbDate } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { type CompanyTarget, ContactsService } from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { type ChangeOf, changesOf } from '../fields.ts';

export interface AgreementData {
  party: AgreementParty;
  contactId: string;
  kind: AgreementKind;
  /** O que foi combinado. */
  description: string;
  startDate: string;
  /** Último dia. Nulo se não tem prazo, e sempre nulo na garantia. */
  endDate: string | null;
  warrantyUntil: string | null;
  /** Só informado: não cria nada no Financeiro. */
  amount: Prisma.Decimal | null;
  /** Se `amount` é do contrato inteiro ou de cada mês. Nulo sem valor. */
  billing: AgreementBilling | null;
  notes: string | null;
}

export type NewAgreement = AgreementData & { id: string };

export type AgreementChange = ChangeOf<AgreementData> & { ended?: boolean | undefined };

const RELATED = {
  contact: { select: { id: true, name: true } },
} satisfies Prisma.AgreementInclude;

type WithRelated = Prisma.AgreementGetPayload<{ include: typeof RELATED }>;

/** Contratos e garantias da empresa com clientes e fornecedores. */
@Injectable()
export class AgreementsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Do mais novo para o mais antigo, com os encerrados. */
  list(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const agreements = await tx.agreement.findMany({
        where: { tenantId, companyId },
        include: RELATED,
        orderBy: { number: 'desc' },
      });
      return agreements.map(toView);
    });
  }

  /**
   * Repetir o pedido com o mesmo `id` devolve o contrato já gravado, mesmo com outros dados: ele
   * pode ter sido mudado entre um envio e outro.
   */
  create(target: CompanyTarget, { id, ...data }: NewAgreement) {
    const { tenantId, companyId, userId } = target;
    return retryOnDuplicate('Agreement', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await this.companies.requireCompany(tx, tenantId, companyId);
        const existing = await tx.agreement.findUnique({
          where: { tenantId_id: { tenantId, id } },
          include: RELATED,
        });
        if (existing?.companyId === companyId) return toView(existing);
        if (existing) throw new ConflictException('Este identificador já foi usado.');
        requireConsistent(data);
        await this.#requireContact(tx, target, data);
        await tx.agreement.create({
          data: {
            ...toRow(data),
            tenantId,
            id,
            companyId,
            number: await nextNumber(tx, target),
            createdBy: userId,
          },
        });
        await this.#record(tx, target, id, 'AGREEMENT_CREATED');
        return toView(await requireAgreement(tx, target, id));
      }),
    );
  }

  /** Renovar é mudar o término. `ended` encerra ou reabre. */
  change(target: CompanyTarget, id: string, { ended, ...change }: AgreementChange) {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM agreement
        WHERE tenant_id = ${tenantId}::uuid AND id = ${id}::uuid FOR UPDATE`;
      const agreement = await requireAgreement(tx, target, id);
      const current = toData(agreement);
      const changes = changesOf(current, change);
      const isChanged = Object.keys(changes).length > 0;
      const isToggled = ended !== undefined && ended !== (agreement.endedAt !== null);
      if (!isChanged && !isToggled) return toView(agreement);
      const next = { ...current, ...changes };
      requireConsistent(next);
      if (changes.contactId || changes.party) await this.#requireContact(tx, target, next);
      await tx.agreement.update({
        where: { tenantId_id: { tenantId, id } },
        data: { ...toRow(next), ...(isToggled && { endedAt: ended ? new Date() : null }) },
      });
      if (isChanged) await this.#record(tx, target, id, 'AGREEMENT_CHANGED');
      if (isToggled) {
        await this.#record(tx, target, id, ended ? 'AGREEMENT_ENDED' : 'AGREEMENT_REOPENED');
      }
      return toView(await requireAgreement(tx, target, id));
    });
  }

  #requireContact(
    tx: TenantTransaction,
    { tenantId, companyId }: CompanyTarget,
    { contactId, party }: AgreementData,
  ) {
    const role = party === 'CUSTOMER' ? 'customer' : 'supplier';
    return this.contacts.requireActive(tx, tenantId, companyId, contactId, role);
  }

  #record(
    tx: TenantTransaction,
    { tenantId, userId }: CompanyTarget,
    subjectId: string,
    action: AuditAction,
  ) {
    return this.audit.record(tx, { tenantId, userId, action, subjectId });
  }
}

function requireConsistent(data: AgreementData) {
  const { kind, startDate, endDate, warrantyUntil, amount, billing } = data;
  if (kind === 'WARRANTY' && !warrantyUntil) {
    throw new BadRequestException('Informe até quando vai a garantia.');
  }
  if (kind === 'WARRANTY' && endDate) {
    throw new BadRequestException('A garantia não tem outro término além do último dia dela.');
  }
  if (endDate && endDate < startDate) {
    throw new BadRequestException('O término não pode ser antes do início.');
  }
  if (warrantyUntil && warrantyUntil < startDate) {
    throw new BadRequestException('A garantia não pode acabar antes do início.');
  }
  if ((amount === null) !== (billing === null)) {
    throw new BadRequestException('Informe o valor e se ele é total ou por mês.');
  }
}

async function requireAgreement(
  tx: TenantTransaction,
  { tenantId, companyId }: CompanyTarget,
  id: string,
) {
  const agreement = await tx.agreement.findFirst({
    where: { tenantId, companyId, id },
    include: RELATED,
  });
  if (!agreement) throw new NotFoundException('Contrato não encontrado.');
  return agreement;
}

/** Dois contratos criados juntos esperam um pelo outro, e não ficam com o mesmo número. */
async function nextNumber(tx: TenantTransaction, { tenantId, companyId }: CompanyTarget) {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${`agreement_number:${tenantId}:${companyId.toLowerCase()}`}, 0))`;
  const { _max } = await tx.agreement.aggregate({
    where: { tenantId, companyId },
    _max: { number: true },
  });
  return (_max.number ?? 0) + 1;
}

const toDbDateOrNull = (date: string | null) => (date === null ? null : toDbDate(date));
const fromDbDateOrNull = (date: Date | null) => date && fromDbDate(date);

const toRow = ({ startDate, endDate, warrantyUntil, ...data }: AgreementData) => ({
  ...data,
  startDate: toDbDate(startDate),
  endDate: toDbDateOrNull(endDate),
  warrantyUntil: toDbDateOrNull(warrantyUntil),
});

const toData = (agreement: WithRelated): AgreementData => ({
  contactId: agreement.contactId,
  ...termsOf(agreement),
});

function termsOf(agreement: WithRelated) {
  const { party, kind, description, amount, billing, notes } = agreement;
  return {
    ...{ party, kind, description },
    startDate: fromDbDate(agreement.startDate),
    endDate: fromDbDateOrNull(agreement.endDate),
    warrantyUntil: fromDbDateOrNull(agreement.warrantyUntil),
    ...{ amount, billing, notes },
  };
}

function toView(agreement: WithRelated) {
  const { id, number, contact, amount, endedAt } = agreement;
  return {
    ...{ id, number, contact },
    ...termsOf(agreement),
    amount: amount && moneyToJson(amount),
    ended: endedAt !== null,
  };
}
