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
import { type OwnerPay, ownerPayOf, ownerPayToView, USUAL_DAYS } from '../owner-pay/owner-pay.ts';
import { costsOf as productCostsOf, unitCostToJson } from '../products/costs.ts';
import { StockService } from '../products/stock.service.ts';
import {
  type ExtraCostData,
  extraCostsOf,
  VehicleBillsService,
  WITH_BILL,
} from './vehicle-bills.service.ts';
import {
  type ExtraCost,
  fixedCostOf,
  type FixedCosts,
  type FuelUse,
  fuelUseOf,
  measuredYearlyKm,
  mileageOf,
  partCostPerKm,
  type Refuel,
  savingsOf,
  type Trip,
  variableCostOf,
  wearOf,
  yearlyAmountOf,
  yearlyCostOf,
} from './vehicle-costs.ts';

export interface FuelData {
  fuel: VehicleFuel;
  /** Km por litro. */
  consumption: Prisma.Decimal | null;
  /** Do litro. */
  fuelPrice: Prisma.Decimal | null;
  /** Item do cadastro que diz o preço, no lugar do que foi pago ou informado. */
  productId: string | null;
}

interface VehicleData {
  name: string;
  plate: string | null;
  /** O mais usado em primeiro: é ele que vale no custo por km. */
  fuels: FuelData[];
}

export interface NewVehicle extends VehicleData {
  id: string;
  /** Km do painel hoje. */
  odometer: number;
}

export type FixedCostsChange = Omit<FixedCosts, 'extras' | 'yearlyKm'> & {
  extras?: ExtraCostData[] | undefined;
  /** Soma o salário do dono e os encargos, que vêm do cadastro da empresa. */
  includesSalary: boolean;
  /** O do dia vale mais: com ele, os do ano seguem os dias de trabalho da empresa. */
  yearlyKm?: number | undefined;
  dailyKm: number | null;
};

export type VehicleChange = { [Field in keyof VehicleData]?: VehicleData[Field] | undefined } & {
  /** O principal só deixa de ser quando outro passa a ser. */
  isMain?: true | undefined;
  /** Substitui todos de uma vez. `null` os tira do custo por km. Sem `extras`, elas não mudam. */
  fixedCosts?: FixedCostsChange | null | undefined;
  archived?: boolean | undefined;
};

interface PartData {
  name: string;
  /** Item do cadastro que diz o custo e que a troca tira do estoque, se é controlado. */
  productId: string | null;
  quantity: Prisma.Decimal;
  /** Vale enquanto o item do cadastro não tem custo. */
  unitCost: Prisma.Decimal;
  lifespanKm: number;
}

export interface NewPart extends Omit<PartData, 'unitCost'> {
  id: string;
  /** Só pode faltar se o item do cadastro tem custo. */
  unitCost?: Prisma.Decimal | undefined;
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
      /** Sem ele, é o mais usado do veículo. */
      fuel?: VehicleFuel | undefined;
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

const PRODUCT = { select: { id: true, name: true, unit: true, kind: true, tracksStock: true } };

const RELATED = {
  fuelProduct: PRODUCT,
  otherFuels: { orderBy: { position: 'asc' }, include: { product: PRODUCT } },
  extraCosts: { orderBy: { position: 'asc' }, include: WITH_BILL },
  parts: {
    where: { archivedAt: null },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: { product: PRODUCT },
  },
  logs: { where: { cancelledAt: null }, orderBy: [{ odometer: 'asc' }, { createdAt: 'asc' }] },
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
  dailyKm: null,
  includesSalary: false,
};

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
    @Inject(VehicleBillsService) private readonly bills: VehicleBillsService,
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
  create(target: CompanyTarget, { id, odometer, fuels, ...data }: NewVehicle) {
    const { tenantId, companyId, userId } = target;
    return retryOnDuplicate('Vehicle', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await this.companies.requireCompany(tx, tenantId, companyId);
        await lockVehicles(tx, target);
        const existing = await tx.vehicle.findUnique({ where: { tenantId_id: { tenantId, id } } });
        if (existing) return readVehicle(tx, target, id);
        await requireFuelProducts(tx, target, fuels);
        const isMain =
          (await tx.vehicle.count({ where: { tenantId, companyId, isMain: true } })) === 0;
        await tx.vehicle.create({
          data: { ...data, ...mainFuelOf(fuels), tenantId, id, companyId, isMain },
        });
        await saveOtherFuels(tx, target, id, fuels);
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

  change(
    target: CompanyTarget,
    id: string,
    { isMain, fuels, fixedCosts, ...change }: VehicleChange,
  ) {
    const { tenantId, companyId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await lockVehicles(tx, target);
      const current = await requireVehicle(tx, target, id);
      const { extras, ...yearly } = fixedCosts
        ? await withYearlyKm(tx, target, fixedCosts)
        : { ...NO_FIXED_COSTS, extras: [] };
      const { data, events } = registryUpdate(current, {
        ...change,
        ...(fuels && mainFuelOf(fuels)),
        ...(fixedCosts !== undefined && yearly),
      });
      const newFuels = fuels && !sameList(fuels, fuelsOf(current)) ? fuels : null;
      const hasNewExtras =
        fixedCosts !== undefined && extras
          ? await this.bills.save(
              tx,
              target,
              { ...current, name: change.name ?? current.name },
              extras,
            )
          : false;
      const becomesMain = isMain === true && !current.isMain;
      if (events.length === 0 && !newFuels && !hasNewExtras && !becomesMain) {
        return readVehicle(tx, target, id);
      }
      if (newFuels) await requireFuelProducts(tx, target, newFuels);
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
      if (newFuels) await saveOtherFuels(tx, target, id, newFuels);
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
        const unitCost = data.unitCost ?? (await productCostOf(tx, target, productId));
        await tx.vehiclePart.create({
          data: { ...data, unitCost, installedAtKm, tenantId, id, companyId, vehicleId },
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
        const fuel = kind === 'REFUEL' ? (log.fuel ?? vehicle.fuel) : null;
        if (fuel) requireFuel(vehicle, fuel);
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
            ...(kind === 'REFUEL' && { fuel, liters: log.liters, amount: log.amount }),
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
      const shift = await tx.driverShift.findFirst({
        where: { tenantId, cancelledAt: null, OR: [{ startLogId: id }, { endLogId: id }] },
      });
      if (shift) {
        throw new ConflictException('Este km é de um turno. Reabra ou cancele o turno.');
      }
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

export type Scope = Omit<CompanyTarget, 'userId'>;

export const alreadyRecorded = () =>
  new ConflictException('Isto já foi gravado com outros dados. Atualize a página para conferir.');

/** Mudanças nos veículos da empresa vão uma de cada vez: só um é o principal. */
export const lockVehicles = (tx: TenantTransaction, { tenantId, companyId }: Scope) =>
  tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${`vehicles:${tenantId}:${companyId.toLowerCase()}`}, 0))`;

export async function requireVehicle(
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

/** Produto ou serviço: a troca de óleo pode ser um serviço, com o custo pela ficha técnica. */
async function requireProduct(tx: TenantTransaction, { tenantId, companyId }: Scope, id: string) {
  const product = await tx.product.findFirst({ where: { tenantId, companyId, id } });
  if (!product) throw new NotFoundException('Produto não encontrado.');
}

/** Fica guardado no item, para o caso de o cadastro perder o custo. */
async function productCostOf(
  tx: TenantTransaction,
  { tenantId, companyId }: Scope,
  id: string | null,
) {
  const cost = id && (await productCostsOf(tx, tenantId, companyId)).get(id)?.unit;
  if (!cost) throw new BadRequestException('Informe quanto custa cada um, em reais.');
  return roundMoney(cost);
}

async function requireFuelProducts(tx: TenantTransaction, scope: Scope, fuels: FuelData[]) {
  for (const { productId } of fuels) if (productId) await requireProduct(tx, scope, productId);
}

/** O mais usado fica no próprio veículo. */
function mainFuelOf([main]: FuelData[]) {
  const { fuel, consumption, fuelPrice, productId } = main!;
  return { fuel, consumption, fuelPrice, fuelProductId: productId };
}

const fuelsOf = ({ fuel, consumption, fuelPrice, ...vehicle }: VehicleWithRelated) => [
  {
    ...{ fuel, consumption, fuelPrice },
    ...{ productId: vehicle.fuelProductId, product: vehicle.fuelProduct },
  },
  ...vehicle.otherFuels,
];

/** Se cada item de `next` é igual ao de `current`, na mesma ordem. */
const sameList = <Item extends object>(next: Item[], current: Item[]) =>
  next.length === current.length &&
  next.every((item, index) =>
    Object.entries(item).every(
      ([field, value]) => String(value) === String(current[index]![field as keyof Item]),
    ),
  );

async function saveOtherFuels(
  tx: TenantTransaction,
  { tenantId, companyId }: Scope,
  vehicleId: string,
  [, ...others]: FuelData[],
) {
  await tx.vehicleOtherFuel.deleteMany({ where: { tenantId, vehicleId } });
  await tx.vehicleOtherFuel.createMany({
    data: others.map((data, position) => ({ ...data, tenantId, companyId, vehicleId, position })),
  });
}

function requirePast(installedAtKm: number, odometer: number) {
  if (installedAtKm <= odometer) return;
  throw new BadRequestException(
    `O km da última troca não pode passar do km de hoje, que é ${odometer}.`,
  );
}

export function requireFuel(vehicle: VehicleWithRelated, fuel: VehicleFuel) {
  if (fuelsOf(vehicle).some((item) => item.fuel === fuel)) return;
  throw new BadRequestException('Este veículo não usa este combustível.');
}

/** O painel só anda para a frente. No mesmo dia, a ordem não importa. */
export function requireInOrder({ logs }: VehicleWithRelated, date: string, odometer: number) {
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

interface SoldTrip {
  date: Date;
  kilometers: Prisma.Decimal;
  recordedAt: Date;
}

/** Viagens vendidas com cada veículo, em orçamentos e em turnos: o que foi cobrado por km. */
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
  const rides = await tx.driverTrip.findMany({
    where: { tenantId, cancelledAt: null, shift: { vehicleId: { in: vehicleIds } } },
    select: {
      occurredAt: true,
      kilometers: true,
      createdAt: true,
      shift: { select: { vehicleId: true } },
    },
  });
  const trips = new Map<string, SoldTrip[]>(vehicleIds.map((id) => [id, []]));
  for (const { vehicleId, saleDate, approvedAt, items } of quotes) {
    for (const { quantity } of items) {
      const trip = { date: saleDate!, kilometers: quantity, recordedAt: approvedAt! };
      trips.get(vehicleId!)!.push(trip);
    }
  }
  for (const { shift, occurredAt, kilometers, createdAt } of rides) {
    const date = toDbDate(todayInBrazil(occurredAt));
    trips.get(shift.vehicleId)!.push({ date, kilometers, recordedAt: createdAt });
  }
  return trips;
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
  const products = await linkedCostsOf(tx, { tenantId, companyId }, vehicles);
  const pay = await payFor(tx, { tenantId, companyId }, vehicles);
  return vehicles.map((vehicle) => toView(vehicle, trips.get(vehicle.id) ?? [], products, pay));
}

/** Só lê o salário e os dias da empresa se algum veículo precisa deles. */
const payFor = (tx: TenantTransaction, scope: Scope, vehicles: VehicleWithRelated[]) =>
  vehicles.some(({ dailyKm, includesSalary }) => dailyKm || includesSalary)
    ? ownerPayOf(tx, scope)
    : null;

const yearlyKmOf = (dailyKm: number, pay: OwnerPay | null) =>
  dailyKm * (pay?.daysPerMonth ?? USUAL_DAYS) * 12;

const salaryCostOf = ({ salary, charges }: OwnerPay): ExtraCost => ({
  ...{ name: 'Salário', period: 'MONTH' },
  amount: salary.plus(charges.total),
});

async function withYearlyKm(
  tx: TenantTransaction,
  scope: Scope,
  { yearlyKm, ...costs }: FixedCostsChange,
) {
  const { dailyKm, includesSalary } = costs;
  const pay = await ownerPayOf(tx, scope);
  if (includesSalary && !pay) {
    throw new BadRequestException('Informe antes o seu salário e os dias de trabalho, em Empresa.');
  }
  return { ...costs, yearlyKm: dailyKm ? yearlyKmOf(dailyKm, pay) : yearlyKm! };
}

type ProductCosts = Awaited<ReturnType<typeof productCostsOf>>;

/** Custos do cadastro. O de um item pode depender de todos: só lê se algum veículo usa. */
async function linkedCostsOf(
  tx: TenantTransaction,
  { tenantId, companyId }: Scope,
  vehicles: VehicleWithRelated[],
): Promise<ProductCosts> {
  const isLinked = vehicles.some((vehicle) =>
    [...fuelsOf(vehicle), ...vehicle.parts].some(({ productId }) => productId),
  );
  return isLinked ? productCostsOf(tx, tenantId, companyId) : new Map();
}

/** Como o salário era digitado no veículo, antes de vir do cadastro da empresa. */
const TYPED_SALARY = 'Salário e encargos';

/**
 * Um doze avos do que os veículos ativos custam por ano, conta por conta. A perda de valor fica de
 * fora, porque ninguém a paga; o salário também, porque é da empresa; e as contas que já são fixas,
 * porque a meta soma todas elas à parte. `driving` é o combustível e o
 * desgaste de um dia do veículo principal, se a pessoa informou os km do dia.
 */
export async function monthlyVehicleCostsOf(tx: TenantTransaction, { tenantId, companyId }: Scope) {
  const vehicles = await tx.vehicle.findMany({
    where: { tenantId, companyId, archivedAt: null },
    include: RELATED,
    orderBy: [{ isMain: 'desc' }, { name: 'asc' }, { id: 'asc' }],
  });
  const bills = vehicles.flatMap((vehicle) =>
    [
      { name: 'Seguro', perYear: vehicle.insurance },
      { name: 'IPVA', perYear: vehicle.vehicleTax },
      { name: 'Licenciamento', perYear: vehicle.licensing },
      { name: 'Outros', perYear: vehicle.otherYearly },
      ...extraCostsOf(vehicle.extraCosts)
        .filter(({ name, bill }) => name !== TYPED_SALARY && !bill)
        .map((extra) => ({ name: extra.name, perYear: yearlyAmountOf(extra) })),
    ].flatMap(({ name, perYear }) =>
      perYear?.gt(0)
        ? [{ vehicle: vehicle.name, name, amount: roundMoney(perYear.dividedBy(12)) }]
        : [],
    ),
  );
  const main = vehicles.find(({ isMain }) => isMain);
  if (!main?.dailyKm) return { bills, driving: null };
  const products = await linkedCostsOf(tx, { tenantId, companyId }, [main]);
  const { variable } = costsOf(main, products, null);
  const { dailyKm: kilometers } = main;
  return {
    bills,
    driving: variable && { kilometers, cost: roundMoney(variable.times(kilometers)) },
  };
}

/**
 * Quanto custa cada km de cada veículo, com o combustível mais usado e com cada um, nessa ordem.
 * Nulos se falta o consumo ou o preço do combustível.
 */
export async function vehicleCostsOf(tx: TenantTransaction, { tenantId, companyId }: Scope) {
  const vehicles = await tx.vehicle.findMany({ where: { tenantId, companyId }, include: RELATED });
  const products = await linkedCostsOf(tx, { tenantId, companyId }, vehicles);
  const pay = await payFor(tx, { tenantId, companyId }, vehicles);
  return new Map(
    vehicles.map((vehicle) => {
      const { variable, perKm, withFuel } = costsOf(vehicle, products, pay);
      const fuels = new Map(fuelsOf(vehicle).map(({ fuel }, index) => [fuel, withFuel[index]!]));
      return [vehicle.id, { variable, perKm, fuels }];
    }),
  );
}

const readingsOf = ({ logs }: VehicleWithRelated) =>
  logs.map(({ logDate, odometer }) => ({ date: fromDbDate(logDate), odometer }));

const isRefuel = (log: VehicleWithRelated['logs'][number]) => log.liters && log.amount;

function costsOf(vehicle: VehicleWithRelated, products: ProductCosts, pay: OwnerPay | null) {
  const productCost = (id: string | null) => (id && products.get(id)?.unit) || null;
  const refuels = vehicle.logs.filter(isRefuel).map((log): Refuel => ({
    date: fromDbDate(log.logDate),
    odometer: log.odometer,
    fuel: log.fuel ?? vehicle.fuel,
    liters: log.liters!,
    amount: log.amount!,
  }));
  const uses = fuelsOf(vehicle).map((fuel) =>
    fuelUseOf(refuels, { ...fuel, productCost: productCost(fuel.productId) }),
  );
  const parts = new Map(
    vehicle.parts.map((part) => {
      const fromProduct = productCost(part.productId);
      const unitCost = fromProduct ?? part.unitCost;
      const perKm = partCostPerKm({ ...part, unitCost });
      return [part.id, { unitCost, perKm, isFromProduct: fromProduct !== null }];
    }),
  );
  const wear = [...parts.values()].map(({ perKm }) => perKm);
  const yearlyKm = vehicle.dailyKm ? yearlyKmOf(vehicle.dailyKm, pay) : vehicle.yearlyKm;
  const salary = vehicle.includesSalary && pay ? salaryCostOf(pay) : null;
  const extras = [...extraCostsOf(vehicle.extraCosts), ...(salary ? [salary] : [])];
  const readings = readingsOf(vehicle);
  const fixed = yearlyKm ? fixedCostOf({ ...vehicle, yearlyKm, extras }, readings) : null;
  const savings = savingsOf(uses, measuredYearlyKm(readings) ?? yearlyKm);
  const withFuel = uses.map((use) => {
    const variable = variableCostOf(use, wear);
    return { variable, perKm: variable && (fixed ? variable.plus(fixed.costPerKm) : variable) };
  });
  return { uses, savings, parts, fixed, withFuel, yearlyKm, ...withFuel[0]! };
}

const productToView = (product: VehicleWithRelated['fuelProduct']) =>
  product && {
    id: product.id,
    name: product.name,
    unit: product.unit,
    tracksStock: product.kind === 'PRODUCT' && product.tracksStock,
  };

const fuelUseToView = (use: FuelUse) => ({
  consumption: use.consumption?.toDecimalPlaces(1).toFixed() ?? null,
  price: unitCostToJson(use.price),
  priceSource: use.priceSource,
  costPerKm: unitCostToJson(use.costPerKm),
  isMeasured: use.isMeasured,
});

function toView(
  vehicle: VehicleWithRelated,
  sold: SoldTrip[],
  products: ProductCosts,
  pay: OwnerPay | null,
) {
  const costs = costsOf(vehicle, products, pay);
  const { uses, savings, parts, variable, fixed, perKm, withFuel, yearlyKm } = costs;
  const last = vehicle.logs.reduce((a, b) =>
    b.odometer > a.odometer || (b.odometer === a.odometer && b.createdAt > a.createdAt) ? b : a,
  );
  const trips = sold.map(({ date, kilometers, recordedAt }): Trip => ({
    date: fromDbDate(date),
    kilometers,
    isAfterReading: date >= last.logDate && recordedAt > last.createdAt,
  }));
  const { dailyKm, ...mileage } = mileageOf(readingsOf(vehicle), trips, todayInBrazil());
  return {
    id: vehicle.id,
    name: vehicle.name,
    plate: vehicle.plate,
    fuel: vehicle.fuel,
    fuelUse: fuelUseToView(uses[0]!),
    fuels: fuelsOf(vehicle).map(({ fuel, consumption, fuelPrice, product }, index) => {
      const { perKm, perYear, isCheapest } = savings[index]!;
      return {
        fuel,
        consumption: consumption?.toFixed() ?? null,
        fuelPrice: fuelPrice?.toFixed() ?? null,
        product: productToView(product),
        use: fuelUseToView(uses[index]!),
        savingPerKm: unitCostToJson(perKm),
        yearlySaving: optionalMoney(perYear),
        isCheapest,
        vehicleCostPerKm: unitCostToJson(withFuel[index]!.perKm),
        vehicleVariableCostPerKm: unitCostToJson(withFuel[index]!.variable),
      };
    }),
    isMain: vehicle.isMain,
    archived: vehicle.archivedAt !== null,
    createdAt: vehicle.createdAt.toISOString(),
    ...mileage,
    lastReading: { date: fromDbDate(last.logDate), odometer: last.odometer },
    parts: vehicle.parts.map((part) => {
      const replaced = vehicle.logs.filter(({ partId }) => partId === part.id);
      const installedAtKm = replaced.length
        ? Math.max(...replaced.map(({ odometer }) => odometer))
        : part.installedAtKm;
      const { unitCost, perKm, isFromProduct } = parts.get(part.id)!;
      return {
        id: part.id,
        name: part.name,
        product: productToView(part.product),
        quantity: part.quantity.toFixed(),
        unitCost: moneyToJson(roundMoney(unitCost)),
        isCostFromProduct: isFromProduct,
        lifespanKm: part.lifespanKm,
        installedAtKm,
        replaced: replaced.length > 0,
        costPerKm: unitCostToJson(perKm)!,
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
      yearlyKm: yearlyKm!,
      dailyKm: vehicle.dailyKm,
      includesSalary: vehicle.includesSalary,
      salary: vehicle.includesSalary && pay ? ownerPayToView(pay) : null,
      extras: extraCostsOf(vehicle.extraCosts).map((extra) => ({
        name: extra.name,
        amount: moneyToJson(extra.amount),
        period: extra.period,
        financedAmount: optionalMoney(extra.financedAmount),
        bill: extra.bill,
        perYear: moneyToJson(roundMoney(yearlyCostOf(extra, fixed.depreciation !== null))),
        isInterestOnly: extra.financed !== null && fixed.depreciation !== null,
      })),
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
  fuel: log.fuel,
  liters: log.liters?.toFixed() ?? null,
  amount: log.amount && moneyToJson(log.amount),
  part: log.part,
  expense:
    log.expenseEntryId || log.expenseTitleId
      ? { entryId: log.expenseEntryId, titleId: log.expenseTitleId }
      : null,
});

/**
 * O custo por km de cada veículo ativo, com os km de um ano e se o salário do dono já está nele. O
 * principal vem primeiro.
 */
export async function kilometerCostsOf(tx: TenantTransaction, { tenantId, companyId }: Scope) {
  const vehicles = await tx.vehicle.findMany({
    where: { tenantId, companyId, archivedAt: null },
    include: RELATED,
    orderBy: [{ isMain: 'desc' }, { name: 'asc' }, { id: 'asc' }],
  });
  const products = await linkedCostsOf(tx, { tenantId, companyId }, vehicles);
  const pay = await payFor(tx, { tenantId, companyId }, vehicles);
  return vehicles.map((vehicle) => {
    const { perKm, fixed } = costsOf(vehicle, products, pay);
    const kilometers = fixed?.kilometers ?? measuredYearlyKm(readingsOf(vehicle));
    return {
      ...{ id: vehicle.id, name: vehicle.name, isMain: vehicle.isMain, costPerKm: perKm },
      yearlyKm: kilometers === null ? null : new Prisma.Decimal(kilometers),
      hasSalary:
        vehicle.includesSalary || vehicle.extraCosts.some(({ name }) => name === TYPED_SALARY),
    };
  });
}
