import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Capability } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { CompaniesService, type CompanyName } from '../../enterprise/index.ts';
import { AuditService, type CustomerRecord, TenantsService } from '../../platform/index.ts';
import {
  currentLicenses,
  endLicense,
  grantLicense,
  type License,
  lockLicense,
} from '../licenses/license.ts';
import {
  mainSubscription,
  OPEN,
  type SubscriptionWithPlan,
} from '../subscriptions/subscription.ts';
import { SubscriptionsService } from '../subscriptions/subscriptions.service.ts';

export interface Customer extends CustomerRecord {
  company: CompanyName | null;
  /** Nula se nada abre. */
  license: License | null;
  subscription: SubscriptionWithPlan | null;
}

export interface CustomerDetails extends Customer {
  /** Do mais novo ao mais antigo. */
  contracts: {
    id: string;
    capabilities: Capability[];
    validFrom: Date;
    validTo: Date | null;
    /** Nome do plano, se veio de uma assinatura. */
    plan: string | null;
  }[];
}

export interface LicenseChange {
  capabilities: Capability[];
  lastDay: string | null;
}

/**
 * Os clientes do EloideERP, para quem o administra. Reúne só cadastro, licença e assinatura: o banco
 * não deixa ler daqui o que os clientes registram.
 */
@Injectable()
export class CustomersService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(TenantsService) private readonly tenants: TenantsService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(SubscriptionsService) private readonly subscriptions: SubscriptionsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  list(adminId: string): Promise<Customer[]> {
    return this.database.withPlatformAdmin(adminId, (tx) => this.#read(tx));
  }

  find(adminId: string, tenantId: string): Promise<CustomerDetails> {
    return this.database.withPlatformAdmin(adminId, async (tx) => {
      const [customer] = await this.#read(tx, tenantId);
      if (!customer) throw new NotFoundException('Cliente não encontrado.');
      const contracts = await tx.contract.findMany({
        where: { tenantId },
        select: {
          id: true,
          validFrom: true,
          validTo: true,
          endedAt: true,
          subscription: { select: { plan: { select: { name: true } } } },
          entitlements: { select: { capability: true }, orderBy: { capability: 'asc' } },
        },
        orderBy: { validFrom: 'desc' },
      });
      return {
        ...customer,
        contracts: contracts.map(({ id, validFrom, validTo, endedAt, ...contract }) => ({
          id,
          validFrom,
          validTo: endedAt ?? validTo,
          capabilities: contract.entitlements.map(({ capability }) => capability),
          plan: contract.subscription?.plan.name ?? null,
        })),
      };
    });
  }

  async #read(tx: TenantTransaction, tenantId?: string): Promise<Customer[]> {
    const records = await this.tenants.listForAdmin(tx, tenantId);
    const companies = new Map(
      (await this.companies.listNames(tx, tenantId)).map((item) => [item.tenantId, item]),
    );
    const licenses = await currentLicenses(tx, tenantId);
    const subscriptions = Map.groupBy(
      await tx.subscription.findMany({
        ...(tenantId && { where: { tenantId } }),
        include: { plan: true },
      }),
      (item) => item.tenantId,
    );
    return records.map((record) => ({
      ...record,
      company: companies.get(record.tenantId) ?? null,
      license: licenses.get(record.tenantId) ?? null,
      subscription: mainSubscription(subscriptions.get(record.tenantId) ?? []),
    }));
  }

  /** Dá outra licença ao cliente, que vale na hora. */
  setLicense(adminId: string, tenantId: string, change: LicenseChange): Promise<void> {
    return this.#change(adminId, tenantId, 'LICENSE_CHANGED', (tx) => grantLicense(tx, change));
  }

  /** Fecha as telas do cliente. Nada é apagado, e uma licença nova devolve o acesso. */
  endLicense(adminId: string, tenantId: string): Promise<void> {
    return this.#change(adminId, tenantId, 'LICENSE_ENDED', async (tx) => {
      await endLicense(tx);
      return tenantId;
    });
  }

  async #change(
    adminId: string,
    tenantId: string,
    action: 'LICENSE_CHANGED' | 'LICENSE_ENDED',
    work: (tx: TenantTransaction) => Promise<string>,
  ): Promise<void> {
    // O identificador vem de quem administra, e não da sessão: é a exceção da ADR-0009. O escopo só
    // é aberto depois de o banco confirmar a permissão e o cliente.
    await this.find(adminId, tenantId);
    await this.database.withTenant(tenantId, async (tx) => {
      await lockLicense(tx, tenantId);
      if (await tx.subscription.count({ where: { tenantId, status: { in: OPEN } } })) {
        throw new ConflictException(
          'Este cliente tem uma assinatura, e é ela que define a licença. Cancele a assinatura no Stripe antes.',
        );
      }
      const subjectId = await work(tx);
      await this.audit.record(tx, { tenantId, userId: adminId, action, subjectId });
    });
  }

  /** Lê de novo a assinatura no Stripe, para quando um aviso dele se perdeu. */
  async syncSubscription(adminId: string, tenantId: string): Promise<void> {
    const { subscription } = await this.find(adminId, tenantId);
    if (!subscription) throw new NotFoundException('Este cliente não tem assinatura.');
    await this.subscriptions.sync(subscription.stripeSubscriptionId);
  }
}
