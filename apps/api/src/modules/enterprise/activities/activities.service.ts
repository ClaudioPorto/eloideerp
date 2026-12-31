import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { FeatureCode } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { AuditService } from '../../platform/index.ts';
import { type CnaeOption, searchCnaes } from './cnae-search.ts';
import { CnpjRegistry } from './cnpj-registry.ts';
import { featuresOf, featureStates } from './features.ts';

interface Target {
  tenantId: string;
  companyId: string;
  userId: string;
}

const MAX_FOUND = 20;

/** Para ler, com a empresa, o que `toActivityView` precisa. */
export const activitySelect = {
  activities: { select: { cnae: true }, orderBy: { position: 'asc' } },
  features: { select: { feature: true, enabled: true } },
} as const;

/** `activities`: a principal em primeiro. */
export function toActivityView(company: {
  activities: { cnae: CnaeOption }[];
  features: { feature: FeatureCode; enabled: boolean }[];
}) {
  const activities = company.activities.map(({ cnae: { code, name } }) => ({ code, name }));
  return {
    activities,
    features: featureStates(
      activities.map(({ code }) => code),
      company.features,
    ),
  };
}

/** O que a empresa faz e, por isso, quais partes do sistema aparecem para ela. */
@Injectable()
export class ActivitiesService {
  /** O catálogo só muda por migração. */
  #catalog: Promise<CnaeOption[]> | undefined;

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CnpjRegistry) private readonly registry: CnpjRegistry,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** `userId`: o catálogo não é de ninguém, e quem procura pode ainda não ter empresa. */
  async search(
    userId: string,
    text: string,
  ): Promise<(CnaeOption & { features: FeatureCode[] })[]> {
    this.#catalog ??= this.database.withUser(userId, (tx) =>
      tx.cnae.findMany({ select: { code: true, name: true }, orderBy: { code: 'asc' } }),
    );
    try {
      return searchCnaes(await this.#catalog, text, MAX_FOUND).map(withFeatures);
    } catch (error) {
      this.#catalog = undefined;
      throw error;
    }
  }

  /** Para o cadastro da empresa, que não pode parar por causa desta consulta. */
  async codesFor(cnpj: string): Promise<string[]> {
    const answer = await this.registry.find(cnpj);
    return answer.status === 'found' ? answer.codes : [];
  }

  /** O que a Receita Federal tem do CNPJ, para preencher o cadastro. Nada é gravado. */
  async registered(userId: string, cnpj: string) {
    const answer = await this.registry.find(cnpj);
    if (answer.status === 'found') {
      const activities = await this.database.withUser(userId, (tx) => known(tx, answer.codes));
      return { ...answer.company, activities: activities.map(withFeatures) };
    }
    if (answer.status === 'unavailable') {
      throw new ServiceUnavailableException(
        'A consulta de CNPJ não respondeu. Preencha os dados da empresa e continue.',
      );
    }
    throw new NotFoundException(
      'Não achamos este CNPJ. Uma empresa nova pode demorar a aparecer: preencha os dados e continue.',
    );
  }

  /** Primeiras atividades, na transação do cadastro. Ignora código fora do catálogo. */
  async create(
    tx: TenantTransaction,
    { tenantId, companyId }: Omit<Target, 'userId'>,
    codes: string[],
  ): Promise<void> {
    await this.#insert(tx, tenantId, companyId, codesOf(await known(tx, codes)));
  }

  /** Troca as atividades pelas que estão no cadastro da Receita Federal. */
  async lookUp(target: Target) {
    const { tenantId, companyId } = target;
    const establishment = await this.database.withTenant(tenantId, (tx) =>
      tx.establishment.findFirst({
        where: { tenantId, companyId },
        orderBy: { createdAt: 'asc' },
        select: { cnpj: true },
      }),
    );
    if (!establishment) throw new NotFoundException('Empresa não encontrada.');
    // Fora de transação: a resposta pode demorar.
    const answer = await this.registry.find(establishment.cnpj);
    if (answer.status === 'unavailable') {
      throw new ServiceUnavailableException(
        'A consulta de CNPJ não respondeu. Tente mais tarde ou escolha as atividades na lista.',
      );
    }
    return this.#replace(target, async (tx) => {
      const codes = answer.status === 'found' ? codesOf(await known(tx, answer.codes)) : [];
      if (codes.length > 0) return codes;
      throw new NotFoundException(
        'Não achamos as atividades deste CNPJ. Uma empresa nova pode demorar a aparecer: escolha as atividades na lista.',
      );
    });
  }

  /** Repetir com as mesmas atividades não muda nada. */
  change(target: Target, codes: string[]) {
    return this.#replace(target, async (tx) => {
      if ((await known(tx, codes)).length < codes.length) {
        throw new BadRequestException('Atividade não encontrada. Escolha uma da lista.');
      }
      return codes;
    });
  }

  /** Guarda só o que é diferente do que o ramo sugere. */
  setFeature({ tenantId, companyId, userId }: Target, feature: FeatureCode, enabled: boolean) {
    return this.database.withTenant(tenantId, async (tx) => {
      await lock(tx, tenantId, companyId);
      const before = await this.#read(tx, tenantId, companyId);
      const { suggested } = before.features.find((state) => state.feature === feature)!;
      const where = { tenantId, companyId, feature };
      const { count: removed } = await tx.companyFeature.deleteMany({ where });
      if (enabled !== suggested) await tx.companyFeature.create({ data: { ...where, enabled } });
      // O que valia antes era a escolha guardada, sempre contrária à sugestão, ou a sugestão.
      const wasEnabled = removed > 0 ? !suggested : suggested;
      if (enabled !== wasEnabled) {
        const action = 'COMPANY_FEATURE_CHANGED';
        await this.audit.record(tx, { tenantId, userId, action, subjectId: companyId });
      }
      return this.#read(tx, tenantId, companyId);
    });
  }

  #replace(
    { tenantId, companyId, userId }: Target,
    codesFrom: (tx: TenantTransaction) => Promise<string[]>,
  ) {
    return this.database.withTenant(tenantId, async (tx) => {
      await lock(tx, tenantId, companyId);
      const before = await this.#read(tx, tenantId, companyId);
      const codes = await codesFrom(tx);
      if (before.activities.map(({ code }) => code).join() === codes.join()) return before;
      await tx.companyActivity.deleteMany({ where: { tenantId, companyId } });
      await this.#insert(tx, tenantId, companyId, codes);
      await this.#dropRedundantChoices(tx, tenantId, companyId);
      const action = 'COMPANY_ACTIVITIES_CHANGED';
      await this.audit.record(tx, { tenantId, userId, action, subjectId: companyId });
      return this.#read(tx, tenantId, companyId);
    });
  }

  /** O que o novo ramo já sugere deixa de ser uma escolha da pessoa. */
  async #dropRedundantChoices(tx: TenantTransaction, tenantId: string, companyId: string) {
    const { features } = await this.#read(tx, tenantId, companyId);
    for (const { feature, suggested: enabled } of features) {
      await tx.companyFeature.deleteMany({ where: { tenantId, companyId, feature, enabled } });
    }
  }

  async #insert(tx: TenantTransaction, tenantId: string, companyId: string, codes: string[]) {
    await tx.companyActivity.createMany({
      data: codes.map((cnaeCode, position) => ({ tenantId, companyId, position, cnaeCode })),
    });
  }

  async #read(tx: TenantTransaction, tenantId: string, companyId: string) {
    const company = await tx.company.findUnique({
      where: { tenantId_id: { tenantId, id: companyId } },
      select: activitySelect,
    });
    if (!company) throw new NotFoundException('Empresa não encontrada.');
    return toActivityView(company);
  }
}

/** Só os que estão no catálogo, na mesma ordem. */
async function known(tx: TenantTransaction, codes: string[]): Promise<CnaeOption[]> {
  const found = await tx.cnae.findMany({
    where: { code: { in: codes } },
    select: { code: true, name: true },
  });
  const byCode = new Map(found.map((cnae) => [cnae.code, cnae]));
  return codes.flatMap((code) => byCode.get(code) ?? []);
}

const codesOf = (cnaes: CnaeOption[]) => cnaes.map(({ code }) => code);

/** Com o que o ramo usa, para quem ainda não tem empresa. */
const withFeatures = (cnae: CnaeOption) => ({ ...cnae, features: featuresOf(cnae.code) });

/** Duas mudanças da mesma empresa esperam uma pela outra. */
async function lock(tx: TenantTransaction, tenantId: string, companyId: string): Promise<void> {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${`activities:${tenantId}:${companyId.toLowerCase()}`}, 0))`;
}
