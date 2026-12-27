import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import type { AuditAction, VehicleFuel } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson, roundMoney } from '../../../shared/money/money.ts';
import { fromDbDate, toDbDate, todayInBrazil } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import {
  type CompanyTarget,
  type NewPurchase,
  registryUpdate,
  SalesService,
} from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { unitCostToJson } from '../products/costs.ts';
import { StockService } from '../products/stock.service.ts';
import {
  fixedCostOf,
  type FixedCosts,
  fuelUseOf,
  mileageOf,
  partCostPerKm,
  type Refuel,
  type Trip,
  variableCostOf,
  wearOf,
} from './vehicle-costs.ts';

interface VehicleData {
  name: string;
  plate: string | null;
  fuel: VehicleFuel;
  /** Km por litro. */
  consumption: Prisma.Decimal | null;
  /** Do litro. */
  fuelPrice: Prisma.Decimal | null;
}

export interface NewVehicle extends VehicleData {
  id: string;
  /** Km do painel hoje. */
  odometer: number;
}

export type VehicleChange = { [Field in keyof VehicleData]?: VehicleData[Field] | undefined } & {
  /** O principal só deixa de ser quando outro passa a ser. */
  isMain?: true | undefined;
  /** Substitui todos de uma vez. `null` os tira do custo por km. */
  fixedCosts?: FixedCosts | null | undefined;
  archived?: boolean | undefined;
};

interface PartData {
  name: string;
  /** Produto que a troca tira do estoque. */
  productId: string | null;
  quantity: Prisma.Decimal;
  unitCost: Prisma.Decimal;
  lifespanKm: number;
}

export interface NewPart extends PartData {
  id: string;
  /** Km da última troca. Sem ele, conta a partir de hoje. */
  installedAtKm?: number | undefined;
}

export type PartChange = { [Field in keyof PartData]?: PartData[Field] | undefined } & {
  installedAtKm?: number | undefined;
  archived?: boolean | undefined;
};

export type NewLog = { id: string; date: string; odometer: number } & (
  | { kind: 'READING' }
  | {
      kind: 'REFUEL';
      liters: Prisma.Decimal;
      amount: Prisma.Decimal;
      /** Despesa no Financeiro. `null` se a pessoa não quer registrar agora. */
      expense: NewPurchase | null;
    }
  | {
      kind: 'REPLACEMENT';
      partId: string;
      /** Quanto custou cada um desta vez. Sem ele, continua o valor de antes. */
      unitCost?: Prisma.Decimal | undefined;
      expense: NewPurchase | null;
    }
);

const RELATED = {
  parts: {
    where: { archivedAt: null },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: { product: { select: { id: true, name: true, unit: true } } },
  },
  logs: { where: { cancelledAt: null } },
} satisfies Prisma.VehicleInclude;

type VehicleWithRelated = Prisma.VehicleGetPayload<{ include: typeof RELATED }>;

const LOG_RELATED = {
  part: { select: { id: true, name: true } },
} satisfies Prisma.VehicleLogInclude;

const NO_FIXED_COSTS = {
  insurance: null,
  vehicleTax: null,
  licensing: null,
  otherYearly: null,
  purchasePrice: null,
  resalePrice: null,
  yearsOfUse: null,
  yearlyKm: null,
} satisfies Record<keyof FixedCosts, null>;

/** Quantos a lista mostra, dos mais novos para os mais antigos. */
const LIST_LIMIT = 200;

/** Veículos, os itens que se gastam neles e tudo o que se anota pelo km do painel. */
@Injectable()
export class VehiclesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(SalesService) private readonly sales: SalesService,
    @Inject(StockService) private readonly stock: StockService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  list(tenantId: string, companyId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      return vehiclesOf(tx, { tenantId, companyId });
    });
  }

  get(tenantId: string, companyId: string, id: string) {
    return this.database.withTenant(tenantId, (tx) => readVehicle(tx, { tenantId, companyId }, id));
  }

  /** O primeiro vira o principal. Repetir o pedido com o mesmo `id` devolve o já gravado. */
  create(target: CompanyTarget, { id, odometer, ...data }: NewVehicle) {
    const { tenantId, companyId, userId } = target;
    return retryOnDuplicate('Vehicle', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await this.companies.requireCompany(tx, tenantId, companyId);
        await lockVehicles(tx, target);
        const existing = await tx.vehicle.findUnique({ where: { tenantId_id: { tenantId, id } } });
        if (existing) return readVehicle(tx, target, id);
        const isMain =
          (await tx.vehicle.count({ where: { tenantId, companyId, isMain: true } })) === 0;
        await tx.vehicle.create({ data: { ...data, tenantId, id, companyId, isMain } });
        // O mesmo `id`: é o único registro que nasce com o veículo.
        await tx.vehicleLog.create({
          data: {
            tenantId,
            id,
            companyId,
            vehicleId: id,
            kind: 'READING',
            logDate: toDbDate(todayInBrazil()),
            odometer,
            createdBy: userId,
          },
        });
        return this.#finish(tx, target, id, 'VEHICLE_CREATED');
      }),
    );
  }

  change(target: CompanyTarget, id: string, { isMain, fixedCosts, ...change }: VehicleChange) {
    const { tenantId, companyId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await lockVehicles(tx, target);
      const current = await requireVehicle(tx, target, id);
      const { data, events } = registryUpdate(current, {
        ...change,
        ...(fixedCosts === null ? NO_FIXED_COSTS : fixedCosts),
      });
      const becomesMain = isMain === true && !current.isMain;
      if (events.length === 0 && !becomesMain) return readVehicle(tx, target, id);
      if (becomesMain) {
        if (change.archived ?? current.archivedAt !== null) {
          throw new ConflictException('Este veículo está arquivado. Reative-o antes.');
        }
        await tx.vehicle.updateMany({
          where: { tenantId, companyId, isMain: true },
          data: { isMain: false },
        });
      }
      await tx.vehicle.update({
        where: { tenantId_id: { tenantId, id } },
        data: {
          ...data,
          ...(becomesMain && { isMain: true }),
          ...(change.archived && { isMain: false }),
        },
      });
      await keepOneMain(tx, target);
      const actions: AuditAction[] = events.map((event) => `VEHICLE_${event}` as const);
      for (const action of actions.length > 0 ? actions : (['VEHICLE_CHANGED'] as const)) {
        await this.#record(tx, target, id, action);
      }
      return readVehicle(tx, target, id);
    });
  }

  addPart(target: CompanyTarget, vehicleId: string, { id, ...data }: NewPart) {
    const { tenantId, companyId } = target;
    return retryOnDuplicate('VehiclePart', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await lockVehicles(tx, target);
        const { odometer } = await readVehicle(tx, target, vehicleId);
        const existing = await tx.vehiclePart.findUnique({
          where: { tenantId_id: { tenantId, id } },
        });
        if (existing) {
          if (existing.vehicleId === vehicleId) return readVehicle(tx, target, vehicleId);
          throw alreadyRecorded();
        }
        const { productId, installedAtKm = odometer } = data;
        if (productId) await requireProduct(tx, target, productId);
        requirePast(installedAtKm, odometer);
        await tx.vehiclePart.create({
          data: { ...data, installedAtKm, tenantId, id, companyId, vehicleId },
        });
        return this.#finish(tx, target, vehicleId, 'VEHICLE_PART_CHANGED');
      }),
    );
  }

  changePart(target: CompanyTarget, vehicleId: string, id: string, change: PartChange) {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await lockVehicles(tx, target);
      const { odometer } = await readVehicle(tx, target, vehicleId);
      const current = await requirePart(tx, target, vehicleId, id);
      const { data, events } = registryUpdate(current, change);
      if (events.length === 0) return readVehicle(tx, target, vehicleId);
      if ('productId' in data && change.productId) {
        await requireProduct(tx, target, change.productId);
      }
      if ('installedAtKm' in data && change.installedAtKm !== undefined) {
        requirePast(change.installedAtKm, odometer);
        if (current.replacements.length > 0) {
          throw new ConflictException(
            'Este item já tem troca registrada. Para corrigir o km, desfaça a troca e registre de novo.',
          );
        }
      }
      await tx.vehiclePart.update({ where: { tenantId_id: { tenantId, id } }, data });
      return this.#finish(tx, target, vehicleId, 'VEHICLE_PART_CHANGED');
    });
  }

  listLogs(tenantId: string, companyId: string, vehicleId: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await requireVehicle(tx, { tenantId, companyId }, vehicleId);
      const logs = await tx.vehicleLog.findMany({
        where: { tenantId, companyId, vehicleId, cancelledAt: null },
        include: LOG_RELATED,
        orderBy: [{ logDate: 'desc' }, { odometer: 'desc' }, { createdAt: 'desc' }],
        take: LIST_LIMIT,
      });
      return logs.map(logToView);
    });
  }

  /**
   * Anota o km, um abastecimento ou uma troca. A troca recomeça a contagem do item e tira o produto
   * do estoque. Repetir o pedido com o mesmo `id` não registra de novo.
   */
  record(target: CompanyTarget, vehicleId: string, log: NewLog) {
    const { tenantId, companyId, userId } = target;
    const { id, kind, date, odometer } = log;
    return retryOnDuplicate('VehicleLog', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await lockVehicles(tx, target);
        const vehicle = await requireVehicle(tx, target, vehicleId);
        const existing = await tx.vehicleLog.findUnique({
          where: { tenantId_id: { tenantId, id } },
        });
        if (existing) {
          const same =
            existing.vehicleId === vehicle.id &&
            existing.kind === kind &&
            existing.odometer === odometer &&
            fromDbDate(existing.logDate) === date;
          if (same) return readVehicle(tx, target, vehicleId);
          throw alreadyRecorded();
        }
        requireInOrder(vehicle, date, odometer);
        const part =
          kind === 'REPLACEMENT' ? await requirePart(tx, target, vehicleId, log.partId) : null;
        const expense = kind === 'READING' ? null : log.expense;
        const recorded =
          expense &&
          (await this.sales.recordPurchase(tx, target, expense, {
            contactId: null,
            description: `${part ? part.name : 'Abastecimento'} · ${vehicle.name}`,
          }));
        await tx.vehicleLog.create({
          data: {
            tenantId,
            id,
            companyId,
            vehicleId,
            kind,
            logDate: toDbDate(date),
            odometer,
            ...(kind === 'REFUEL' && { liters: log.liters, amount: log.amount }),
            partId: part?.id ?? null,
            ...(recorded &&
              ('entryId' in recorded
                ? { expenseEntryId: recorded.entryId }
                : { expenseTitleId: recorded.titleId })),
            createdBy: userId,
          },
        });
        if (part) {
          if (kind === 'REPLACEMENT' && log.unitCost) {
            await tx.vehiclePart.update({
              where: { tenantId_id: { tenantId, id: part.id } },
              data: { unitCost: log.unitCost },
            });
          }
          if (part.productId) {
            await this.stock.install(tx, target, id, {
              productId: part.productId,
              quantity: part.quantity,
            });
          }
        }
        await this.#record(tx, target, id, 'VEHICLE_LOG_RECORDED');
        return readVehicle(tx, target, vehicleId);
      }),
    );
  }

  /** Desfaz e devolve ao estoque o que a troca tirou. A despesa continua: estorna-se no Financeiro. */
  cancelLog(target: CompanyTarget, vehicleId: string, id: string) {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await lockVehicles(tx, target);
      const vehicle = await requireVehicle(tx, target, vehicleId);
      const log = await tx.vehicleLog.findFirst({ where: { tenantId, vehicleId, id } });
      if (!log) throw new NotFoundException('Registro não encontrado.');
      if (log.cancelledAt) return readVehicle(tx, target, vehicleId);
      if (vehicle.logs.length === 1) {
        throw new ConflictException(
          'Este é o único km anotado deste veículo. Anote o certo antes de desfazer.',
        );
      }
      await tx.vehicleLog.update({
        where: { tenantId_id: { tenantId, id } },
        data: { cancelledAt: new Date() },
      });
      await this.stock.uninstall(tx, target, id);
      await this.#record(tx, target, id, 'VEHICLE_LOG_CANCELLED');
      return readVehicle(tx, target, vehicleId);
    });
  }

  async #record(tx: TenantTransaction, target: CompanyTarget, id: string, action: AuditAction) {
    const { tenantId, userId } = target;
    await this.audit.record(tx, { tenantId, userId, action, subjectId: id });
  }

  async #finish(tx: TenantTransaction, target: CompanyTarget, id: string, action: AuditAction) {
    await this.#record(tx, target, id, action);
    return readVehicle(tx, target, id);
  }
}

type Scope = Omit<CompanyTarget, 'userId'>;

const alreadyRecorded = () =>
  new ConflictException('Isto já foi gravado com outros dados. Atualize a página para conferir.');

/** Mudanças nos veículos da empresa vão uma de cada vez: só um é o principal. */
const lockVehicles = (tx: TenantTransaction, { tenantId, companyId }: Scope) =>
  tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${`vehicles:${tenantId}:${companyId.toLowerCase()}`}, 0))`;

async function requireVehicle(
  tx: TenantTransaction,
  { tenantId, companyId }: Scope,
  id: string,
): Promise<VehicleWithRelated> {
  const vehicle = await tx.vehicle.findFirst({
    where: { tenantId, companyId, id },
    include: RELATED,
  });
  if (!vehicle) throw new NotFoundException('Veículo não encontrado.');
  return vehicle;
}

async function requirePart(
  tx: TenantTransaction,
  { tenantId, companyId }: Scope,
  vehicleId: string,
  id: string,
) {
  const part = await tx.vehiclePart.findFirst({
    where: { tenantId, companyId, vehicleId, id },
    include: { replacements: { where: { cancelledAt: null }, select: { id: true } } },
  });
  if (!part) throw new NotFoundException('Item não encontrado neste veículo.');
  return part;
}

async function requireProduct(tx: TenantTransaction, { tenantId, companyId }: Scope, id: string) {
  const product = await tx.product.findFirst({ where: { tenantId, companyId, id } });
  if (!product) throw new NotFoundException('Produto não encontrado.');
  if (product.kind === 'SERVICE') {
    throw new ConflictException(`“${product.name}” é um serviço e não tem estoque.`);
  }
}

function requirePast(installedAtKm: number, odometer: number) {
  if (installedAtKm <= odometer) return;
  throw new BadRequestException(
    `O km da última troca não pode passar do km de hoje, que é ${odometer}.`,
  );
}

/** O painel só anda para a frente. No mesmo dia, a ordem não importa. */
function requireInOrder({ logs }: VehicleWithRelated, date: string, odometer: number) {
  for (const log of logs) {
    const other = fromDbDate(log.logDate);
    if ((other < date && odometer < log.odometer) || (other > date && odometer > log.odometer)) {
      const [year, month, day] = other.split('-');
      throw new BadRequestException(
        `Confira o km: em ${day}/${month}/${year} o painel marcava ${log.odometer}.`,
      );
    }
  }
}

/** Se o principal foi arquivado, o ativo mais antigo toma o lugar. */
async function keepOneMain(tx: TenantTransaction, { tenantId, companyId }: Scope) {
  const active = await tx.vehicle.findMany({
    where: { tenantId, companyId, archivedAt: null },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, isMain: true },
  });
  const [oldest] = active;
  if (!oldest || active.some(({ isMain }) => isMain)) return;
  await tx.vehicle.update({
    where: { tenantId_id: { tenantId, id: oldest.id } },
    data: { isMain: true },
  });
}

/** Viagens vendidas com cada veículo: o que foi cobrado por km. */
async function tripsOf(tx: TenantTransaction, tenantId: string, vehicleIds: string[]) {
  const quotes = await tx.quote.findMany({
    where: { tenantId, vehicleId: { in: vehicleIds }, approvedAt: { not: null } },
    select: {
      vehicleId: true,
      saleDate: true,
      approvedAt: true,
      items: { where: { product: { unit: 'KILOMETER' } }, select: { quantity: true } },
    },
  });
  return Map.groupBy(quotes, ({ vehicleId }) => vehicleId!);
}

async function readVehicle(tx: TenantTransaction, scope: Scope, id: string) {
  await requireVehicle(tx, scope, id);
  const vehicles = await vehiclesOf(tx, scope, id);
  return vehicles[0]!;
}

async function vehiclesOf(tx: TenantTransaction, { tenantId, companyId }: Scope, id?: string) {
  const vehicles = await tx.vehicle.findMany({
    where: { tenantId, companyId, ...(id && { id }) },
    include: RELATED,
    orderBy: [{ isMain: 'desc' }, { name: 'asc' }, { id: 'asc' }],
  });
  const trips = await tripsOf(
    tx,
    tenantId,
    vehicles.map(({ id }) => id),
  );
  return vehicles.map((vehicle) => toView(vehicle, trips.get(vehicle.id) ?? []));
}

/** Quanto custa cada km de cada veículo. `null` se falta o consumo ou o preço do combustível. */
export async function vehicleCostsOf(
  tx: TenantTransaction,
  { tenantId, companyId }: Scope,
): Promise<Map<string, Prisma.Decimal | null>> {
  const vehicles = await tx.vehicle.findMany({ where: { tenantId, companyId }, include: RELATED });
  return new Map(vehicles.map((vehicle) => [vehicle.id, costsOf(vehicle).perKm]));
}

const readingsOf = ({ logs }: VehicleWithRelated) =>
  logs.map(({ logDate, odometer }) => ({ date: fromDbDate(logDate), odometer }));

const isRefuel = (log: VehicleWithRelated['logs'][number]) => log.liters && log.amount;

function costsOf(vehicle: VehicleWithRelated) {
  const refuels = vehicle.logs.filter(isRefuel).map((log): Refuel => ({
    date: fromDbDate(log.logDate),
    odometer: log.odometer,
    liters: log.liters!,
    amount: log.amount!,
  }));
  const fuel = fuelUseOf(refuels, vehicle);
  const parts = new Map(vehicle.parts.map((part) => [part.id, partCostPerKm(part)]));
  const variable = variableCostOf(fuel, [...parts.values()]);
  const { yearlyKm } = vehicle;
  const fixed = yearlyKm ? fixedCostOf({ ...vehicle, yearlyKm }, readingsOf(vehicle)) : null;
  return {
    ...{ fuel, parts, variable, fixed },
    perKm: variable && (fixed ? variable.plus(fixed.costPerKm) : variable),
  };
}

type SoldTrips = Awaited<ReturnType<typeof tripsOf>> extends Map<string, infer List> ? List : never;

function toView(vehicle: VehicleWithRelated, sold: SoldTrips) {
  const { fuel, parts, variable, fixed, perKm } = costsOf(vehicle);
  const last = vehicle.logs.reduce((a, b) =>
    b.odometer > a.odometer || (b.odometer === a.odometer && b.createdAt > a.createdAt) ? b : a,
  );
  const trips = sold.flatMap(({ saleDate, approvedAt, items }) =>
    items.map(({ quantity }): Trip => ({
      date: fromDbDate(saleDate!),
      kilometers: quantity,
      isAfterReading: saleDate! >= last.logDate && approvedAt! > last.createdAt,
    })),
  );
  const { dailyKm, ...mileage } = mileageOf(readingsOf(vehicle), trips, todayInBrazil());
  return {
    id: vehicle.id,
    name: vehicle.name,
    plate: vehicle.plate,
    fuel: vehicle.fuel,
    consumption: vehicle.consumption?.toFixed() ?? null,
    fuelPrice: vehicle.fuelPrice?.toFixed() ?? null,
    isMain: vehicle.isMain,
    archived: vehicle.archivedAt !== null,
    createdAt: vehicle.createdAt.toISOString(),
    ...mileage,
    lastReading: { date: fromDbDate(last.logDate), odometer: last.odometer },
    fuelUse: {
      consumption: fuel.consumption?.toDecimalPlaces(1).toFixed() ?? null,
      price: unitCostToJson(fuel.price),
      costPerKm: unitCostToJson(fuel.costPerKm),
      isMeasured: fuel.isMeasured,
    },
    parts: vehicle.parts.map((part) => {
      const replaced = vehicle.logs.filter(({ partId }) => partId === part.id);
      const installedAtKm = replaced.length
        ? Math.max(...replaced.map(({ odometer }) => odometer))
        : part.installedAtKm;
      return {
        id: part.id,
        name: part.name,
        product: part.product,
        quantity: part.quantity.toFixed(),
        unitCost: moneyToJson(part.unitCost),
        lifespanKm: part.lifespanKm,
        installedAtKm,
        replaced: replaced.length > 0,
        costPerKm: unitCostToJson(parts.get(part.id)!)!,
        ...wearOf({ ...part, installedAtKm }, { odometer: mileage.odometer, dailyKm }),
      };
    }),
    fixedCosts: fixed && {
      insurance: optionalMoney(vehicle.insurance),
      vehicleTax: optionalMoney(vehicle.vehicleTax),
      licensing: optionalMoney(vehicle.licensing),
      otherYearly: optionalMoney(vehicle.otherYearly),
      purchasePrice: optionalMoney(vehicle.purchasePrice),
      resalePrice: optionalMoney(vehicle.resalePrice),
      yearsOfUse: vehicle.yearsOfUse,
      yearlyKm: vehicle.yearlyKm!,
      yearlyDepreciation: optionalMoney(fixed.depreciation),
      perYear: moneyToJson(roundMoney(fixed.perYear)),
      kilometers: fixed.kilometers,
      isMeasured: fixed.isMeasured,
      costPerKm: unitCostToJson(fixed.costPerKm)!,
    },
    variableCostPerKm: unitCostToJson(variable),
    costPerKm: unitCostToJson(perKm),
  };
}

const optionalMoney = (value: Prisma.Decimal | null) => value && moneyToJson(roundMoney(value));

type LogWithRelated = Prisma.VehicleLogGetPayload<{ include: typeof LOG_RELATED }>;

const logToView = (log: LogWithRelated) => ({
  id: log.id,
  kind: log.kind,
  date: fromDbDate(log.logDate),
  odometer: log.odometer,
  liters: log.liters?.toFixed() ?? null,
  amount: log.amount && moneyToJson(log.amount),
  part: log.part,
  expense:
    log.expenseEntryId || log.expenseTitleId
      ? { entryId: log.expenseEntryId, titleId: log.expenseTitleId }
      : null,
});
