import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import type { AuditAction, VehicleFuel } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { monthInstants, toDbDate, todayInBrazil } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { type CompanyTarget, type NewSale, SalesService } from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { unitCostToJson } from '../products/costs.ts';
import {
  alreadyRecorded,
  lockVehicles,
  requireFuel,
  requireInOrder,
  requireVehicle,
  type Scope,
  vehicleCostsOf,
} from '../vehicles/vehicles.service.ts';
import {
  type KilometerCost,
  revenueOf,
  rideResult,
  shiftResult,
  tripsFit,
} from './shift-result.ts';

export interface NewShift {
  id: string;
  /** Sem ele, é o principal. */
  vehicleId?: string | undefined;
  /** Sem ele, é o mais usado do veículo. */
  fuel?: VehicleFuel | undefined;
  startedAt: Date;
  /** Km do painel na saída. */
  odometer: number;
}

export interface NewTrip {
  id: string;
  occurredAt: Date;
  amount: Prisma.Decimal;
  kilometers: Prisma.Decimal;
  /** Km do painel no fim. `null` se a pessoa só sabe quantos km rodou. */
  endOdometer: number | null;
  /** Sem ele, vale o do turno. */
  fuel?: VehicleFuel | undefined;
}

export interface ShiftClosing {
  /** O do registro de km que o fechamento cria no veículo. */
  id: string;
  endedAt: Date;
  /** Km do painel na volta. */
  odometer: number;
  /** O dos km sem passageiro e das corridas que não têm um, se não foi o da abertura. */
  fuel?: VehicleFuel | undefined;
  /** Receita do turno inteiro. `null` só se não houve corrida. */
  income: NewSale | null;
}

const RELATED = {
  vehicle: { select: { id: true, name: true } },
  startLog: { select: { odometer: true } },
  endLog: { select: { odometer: true } },
  trips: {
    where: { cancelledAt: null },
    orderBy: [{ occurredAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.DriverShiftInclude;

type ShiftWithRelated = Prisma.DriverShiftGetPayload<{ include: typeof RELATED }>;

/** Turnos e corridas de quem dirige. A receita entra no Financeiro uma vez, no fechamento. */
@Injectable()
export class DriverShiftsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(SalesService) private readonly sales: SalesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Os que começaram no mês e os abertos, do mais novo para o mais antigo. */
  list(tenantId: string, companyId: string, month: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const shifts = await tx.driverShift.findMany({
        where: {
          ...{ tenantId, companyId, cancelledAt: null },
          OR: [{ startedAt: monthInstants(month) }, { endedAt: null }],
        },
        include: RELATED,
        orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      });
      const isOpen = shifts.some(({ endedAt }) => !endedAt);
      const costs = isOpen ? await vehicleCostsOf(tx, { tenantId, companyId }) : undefined;
      return shifts.map((shift) => toView(shift, costs?.get(shift.vehicleId)));
    });
  }

  get(tenantId: string, companyId: string, id: string) {
    return this.database.withTenant(tenantId, (tx) => readShift(tx, { tenantId, companyId }, id));
  }

  /** Repetir o pedido com o mesmo `id` e os mesmos dados devolve o turno já aberto. */
  open(target: CompanyTarget, { id, vehicleId, fuel, startedAt, odometer }: NewShift) {
    const { tenantId, companyId } = target;
    return retryOnDuplicate('DriverShift', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await this.companies.requireCompany(tx, tenantId, companyId);
        await lockVehicles(tx, target);
        const existing = await tx.driverShift.findUnique({
          where: { tenantId_id: { tenantId, id } },
          include: RELATED,
        });
        if (existing) {
          const same =
            existing.companyId === companyId &&
            (vehicleId === undefined || existing.vehicleId === vehicleId) &&
            (fuel === undefined || existing.fuel === fuel) &&
            existing.startLog.odometer === odometer &&
            existing.startedAt.getTime() === startedAt.getTime();
          if (same) return readShift(tx, target, id);
          throw alreadyRecorded();
        }
        const vehicle = await requireVehicle(tx, target, vehicleId ?? (await mainOf(tx, target)));
        if (vehicle.archivedAt) {
          throw new ConflictException('Este veículo está arquivado. Reative-o antes.');
        }
        if (fuel) requireFuel(vehicle, fuel);
        const others = await shiftsOf(tx, target, vehicle.id);
        if (others.some(({ endedAt }) => !endedAt)) {
          throw new ConflictException('Este veículo já está em um turno. Feche-o antes.');
        }
        requireFreeKm(others, odometer, odometer);
        requireInOrder(vehicle, todayInBrazil(startedAt), odometer);
        // O mesmo `id`: é o registro que nasce com o turno.
        await createReading(tx, target, { id, vehicleId: vehicle.id, at: startedAt, odometer });
        await tx.driverShift.create({
          data: {
            ...{ tenantId, id, companyId, startedAt },
            ...{
              vehicleId: vehicle.id,
              fuel: fuel ?? vehicle.fuel,
              startLogId: id,
              createdBy: target.userId,
            },
          },
        });
        return this.#finish(tx, target, id, 'DRIVER_SHIFT_OPENED');
      }),
    );
  }

  addTrip(target: CompanyTarget, shiftId: string, { id, ...data }: NewTrip) {
    const { tenantId, companyId, userId } = target;
    return retryOnDuplicate('DriverTrip', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await lockVehicles(tx, target);
        const shift = await requireShift(tx, target, shiftId);
        const existing = await tx.driverTrip.findUnique({
          where: { tenantId_id: { tenantId, id } },
        });
        if (existing) {
          const same =
            existing.shiftId === shift.id &&
            existing.amount.equals(data.amount) &&
            existing.kilometers.equals(data.kilometers) &&
            existing.endOdometer === data.endOdometer &&
            (data.fuel === undefined || existing.fuel === data.fuel) &&
            existing.occurredAt.getTime() === data.occurredAt.getTime();
          if (same) return readShift(tx, target, shiftId);
          throw alreadyRecorded();
        }
        requireOpen(shift);
        if (data.occurredAt < shift.startedAt) {
          throw new BadRequestException('A corrida não pode ser antes do início do turno.');
        }
        const { endOdometer, fuel } = data;
        if (fuel) requireFuel(await requireVehicle(tx, target, shift.vehicleId), fuel);
        const start = shift.startLog.odometer;
        if (endOdometer !== null && !tripsFit([data], endOdometer - start)) {
          throw new BadRequestException(`Confira o km: o turno começou com ${start}.`);
        }
        await tx.driverTrip.create({
          data: {
            ...{ ...data, fuel: fuel ?? null },
            ...{ tenantId, id, companyId, shiftId: shift.id, createdBy: userId },
          },
        });
        await this.#record(tx, target, id, 'DRIVER_TRIP_RECORDED');
        return readShift(tx, target, shiftId);
      }),
    );
  }

  /** Só com o turno aberto: fechado, a receita dele já está no Financeiro. */
  cancelTrip(target: CompanyTarget, shiftId: string, id: string) {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await lockVehicles(tx, target);
      const shift = await requireShift(tx, target, shiftId);
      const trip = await tx.driverTrip.findFirst({ where: { tenantId, shiftId, id } });
      if (!trip) throw new NotFoundException('Corrida não encontrada.');
      if (trip.cancelledAt) return readShift(tx, target, shiftId);
      requireOpen(shift);
      await tx.driverTrip.update({
        where: { tenantId_id: { tenantId, id } },
        data: { cancelledAt: new Date() },
      });
      await this.#record(tx, target, id, 'DRIVER_TRIP_CANCELLED');
      return readShift(tx, target, shiftId);
    });
  }

  /**
   * Anota o km da volta, guarda o custo do km e registra a receita no Financeiro, tudo na mesma
   * transação. Repetir o pedido com o mesmo `id` não registra de novo.
   */
  close(target: CompanyTarget, id: string, { income, ...closing }: ShiftClosing) {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await lockVehicles(tx, target);
      const shift = await requireShift(tx, target, id);
      const { endedAt, odometer } = closing;
      if (shift.endLogId === closing.id) {
        const same =
          (closing.fuel === undefined || shift.fuel === closing.fuel) &&
          shift.endLog!.odometer === odometer &&
          shift.endedAt!.getTime() === endedAt.getTime();
        if (same) return readShift(tx, target, id);
        throw alreadyRecorded();
      }
      requireOpen(shift);
      const { trips, startedAt, vehicleId } = shift;
      const start = shift.startLog.odometer;
      if (endedAt < (trips.at(-1)?.occurredAt ?? startedAt)) {
        throw new BadRequestException('O turno não pode terminar antes do início ou da corrida.');
      }
      if (odometer < start) {
        throw new BadRequestException(`Confira o km: o turno começou com ${start}.`);
      }
      const last = Math.max(start, ...trips.map(({ endOdometer }) => endOdometer ?? start));
      if (odometer < last) {
        throw new BadRequestException(`Confira o km: uma corrida terminou com ${last}.`);
      }
      if (!tripsFit(trips, odometer - start)) {
        throw new BadRequestException(
          `Confira o km: as corridas somam mais que os ${odometer - start} km do painel.`,
        );
      }
      requireFreeKm(
        (await shiftsOf(tx, target, vehicleId)).filter((other) => other.id !== shift.id),
        start,
        odometer,
      );
      const day = todayInBrazil(endedAt);
      const vehicle = await requireVehicle(tx, target, vehicleId);
      if (closing.fuel) requireFuel(vehicle, closing.fuel);
      requireInOrder(vehicle, day, odometer);
      await createReading(tx, target, { id: closing.id, vehicleId, at: endedAt, odometer });
      const costs = (await vehicleCostsOf(tx, target)).get(vehicleId)!;
      const { fuel, perKm, variable } = costWith(costs, closing.fuel ?? shift.fuel);
      for (const used of new Set(trips.flatMap((trip) => trip.fuel ?? []))) {
        const cost = costWith(costs, used, fuel);
        await tx.driverTrip.updateMany({
          where: { tenantId, shiftId: id, fuel: used, cancelledAt: null },
          data: { costPerKm: cost.perKm, variableCostPerKm: cost.variable },
        });
      }
      const sale = await this.#recordIncome(tx, target, shift, day, income);
      await tx.driverShift.update({
        where: { tenantId_id: { tenantId, id } },
        data: {
          ...{ endedAt, endLogId: closing.id, ...sale },
          ...{ fuel, costPerKm: perKm, variableCostPerKm: variable },
        },
      });
      return this.#finish(tx, target, id, 'DRIVER_SHIFT_CLOSED');
    });
  }

  /**
   * Volta a ficar aberto, para corrigir: desfaz o km da volta e estorna a receita. Recusa se ela já
   * tem parcela paga. Repetir não muda nada.
   */
  reopen(target: CompanyTarget, id: string) {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await lockVehicles(tx, target);
      const shift = await requireShift(tx, target, id);
      requireNotCancelled(shift);
      if (!shift.endLogId) return readShift(tx, target, id);
      const others = await shiftsOf(tx, target, shift.vehicleId);
      if (others.some(({ endedAt }) => !endedAt)) {
        throw new ConflictException('Este veículo já está em outro turno. Feche-o antes.');
      }
      const { saleEntryId: entryId, saleTitleId: titleId } = shift;
      await this.sales.undo(tx, target, { entryId, titleId }, 'Turno reaberto');
      await cancelReading(tx, tenantId, shift.endLogId);
      await tx.driverShift.update({
        where: { tenantId_id: { tenantId, id } },
        data: {
          ...{ endedAt: null, endLogId: null, costPerKm: null, variableCostPerKm: null },
          ...{ saleEntryId: null, saleTitleId: null },
        },
      });
      return this.#finish(tx, target, id, 'DRIVER_SHIFT_REOPENED');
    });
  }

  /** Para um turno aberto por engano, sem corridas. Repetir não muda nada. */
  cancel(target: CompanyTarget, id: string) {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await lockVehicles(tx, target);
      const shift = await requireShift(tx, target, id);
      if (shift.cancelledAt) return readShift(tx, target, id);
      requireOpen(shift);
      if (shift.trips.length > 0) {
        throw new ConflictException('Este turno tem corridas. Desfaça-as antes de cancelar.');
      }
      const { logs } = await requireVehicle(tx, target, shift.vehicleId);
      if (logs.length === 1) {
        throw new ConflictException(
          'Este é o único km anotado deste veículo. Anote o certo antes de cancelar.',
        );
      }
      await cancelReading(tx, tenantId, shift.startLogId);
      await tx.driverShift.update({
        where: { tenantId_id: { tenantId, id } },
        data: { cancelledAt: new Date() },
      });
      return this.#finish(tx, target, id, 'DRIVER_SHIFT_CANCELLED');
    });
  }

  async #recordIncome(
    tx: TenantTransaction,
    target: CompanyTarget,
    { trips, startedAt, vehicle }: ShiftWithRelated,
    lastDay: string,
    income: NewSale | null,
  ) {
    if (!income) {
      if (trips.length === 0) return {};
      throw new BadRequestException('Informe onde entra o que você recebeu no turno.');
    }
    if (trips.length === 0) {
      throw new BadRequestException('Este turno não tem corridas para registrar no Financeiro.');
    }
    const { saleDate } = income;
    if (saleDate < todayInBrazil(startedAt) || saleDate > lastDay) {
      throw new BadRequestException('A data da receita precisa ser um dia do turno.');
    }
    await this.sales.requireNew(tx, target.tenantId, income.id);
    const recorded = await this.sales.record(tx, target, income, {
      contactId: null,
      amount: revenueOf(trips),
      description: `Corridas do turno · ${vehicle.name}`,
    });
    return 'entryId' in recorded
      ? { saleEntryId: recorded.entryId }
      : { saleTitleId: recorded.titleId };
  }

  async #record(tx: TenantTransaction, target: CompanyTarget, id: string, action: AuditAction) {
    const { tenantId, userId } = target;
    await this.audit.record(tx, { tenantId, userId, action, subjectId: id });
  }

  async #finish(tx: TenantTransaction, target: CompanyTarget, id: string, action: AuditAction) {
    await this.#record(tx, target, id, action);
    return readShift(tx, target, id);
  }
}

async function mainOf(tx: TenantTransaction, { tenantId, companyId }: Scope) {
  const main = await tx.vehicle.findFirst({ where: { tenantId, companyId, isMain: true } });
  if (!main) throw new BadRequestException('Cadastre um veículo antes de abrir o turno.');
  return main.id;
}

async function requireShift(
  tx: TenantTransaction,
  { tenantId, companyId }: Scope,
  id: string,
): Promise<ShiftWithRelated> {
  const shift = await tx.driverShift.findFirst({
    where: { tenantId, companyId, id },
    include: RELATED,
  });
  if (!shift) throw new NotFoundException('Turno não encontrado.');
  return shift;
}

function requireNotCancelled({ cancelledAt }: ShiftWithRelated) {
  if (cancelledAt) throw new ConflictException('Este turno foi cancelado. Abra outro.');
}

function requireOpen(shift: ShiftWithRelated) {
  requireNotCancelled(shift);
  if (shift.endedAt) {
    throw new ConflictException('Este turno já foi fechado. Reabra-o antes de mudar.');
  }
}

const shiftsOf = (
  tx: TenantTransaction,
  { tenantId, companyId }: Scope,
  vehicleId: string,
): Promise<ShiftWithRelated[]> =>
  tx.driverShift.findMany({
    where: { tenantId, companyId, vehicleId, cancelledAt: null },
    include: RELATED,
  });

/** Os mesmos km não podem contar em dois turnos. */
function requireFreeKm(shifts: ShiftWithRelated[], start: number, end: number) {
  const other = shifts.find(
    ({ startLog, endLog }) =>
      endLog && endLog.odometer > start && (startLog.odometer < end || startLog.odometer === start),
  );
  if (!other) return;
  throw new BadRequestException(
    `Confira o km: outro turno foi de ${other.startLog.odometer} a ${other.endLog!.odometer}.`,
  );
}

async function createReading(
  tx: TenantTransaction,
  { tenantId, companyId, userId }: CompanyTarget,
  { id, vehicleId, at, odometer }: { id: string; vehicleId: string; at: Date; odometer: number },
) {
  const existing = await tx.vehicleLog.findUnique({ where: { tenantId_id: { tenantId, id } } });
  if (existing) throw alreadyRecorded();
  const logDate = toDbDate(todayInBrazil(at));
  await tx.vehicleLog.create({
    data: {
      ...{ tenantId, id, companyId, vehicleId, kind: 'READING' },
      ...{ logDate, odometer, createdBy: userId },
    },
  });
}

const cancelReading = (tx: TenantTransaction, tenantId: string, id: string) =>
  tx.vehicleLog.update({
    where: { tenantId_id: { tenantId, id } },
    data: { cancelledAt: new Date() },
  });

async function readShift(tx: TenantTransaction, scope: Scope, id: string) {
  const shift = await requireShift(tx, scope, id);
  const costs = shift.endedAt ? undefined : await vehicleCostsOf(tx, scope);
  return toView(shift, costs?.get(shift.vehicleId));
}

type VehicleCosts =
  Awaited<ReturnType<typeof vehicleCostsOf>> extends Map<string, infer Costs> ? Costs : never;

/** Custo com o primeiro dos escolhidos que o veículo ainda usa. Sem nenhum, vale o principal. */
function costWith({ fuels }: VehicleCosts, ...chosen: (VehicleFuel | null)[]) {
  const fuel = chosen.find((item) => item && fuels.has(item)) ?? [...fuels.keys()][0]!;
  return { fuel, ...fuels.get(fuel)! };
}

const storedCost = (from: {
  costPerKm: Prisma.Decimal | null;
  variableCostPerKm: Prisma.Decimal | null;
}): KilometerCost => ({ perKm: from.costPerKm, variable: from.variableCostPerKm });

/** `costsToday` vale enquanto o turno está aberto; fechado, vale o custo guardado. */
function toView(shift: ShiftWithRelated, costsToday: VehicleCosts | undefined) {
  const { startLog, endLog, endedAt } = shift;
  const today = endedAt ? undefined : costsToday;
  const cost = today ? costWith(today, shift.fuel) : storedCost(shift);
  const trips = shift.trips.map((trip) => ({
    ...trip,
    cost: !trip.fuel ? cost : today ? costWith(today, trip.fuel, shift.fuel) : storedCost(trip),
  }));
  const result = shiftResult(trips, endLog && endLog.odometer - startLog.odometer, cost);
  return {
    id: shift.id,
    status: shift.cancelledAt
      ? ('CANCELLED' as const)
      : endedAt
        ? ('CLOSED' as const)
        : ('OPEN' as const),
    vehicle: shift.vehicle,
    fuel: shift.fuel,
    startedAt: shift.startedAt.toISOString(),
    endedAt: endedAt?.toISOString() ?? null,
    startOdometer: startLog.odometer,
    endOdometer: endLog?.odometer ?? null,
    trips: trips.map((trip) => {
      const { cost: tripCost, profit } = rideResult(trip);
      return {
        id: trip.id,
        occurredAt: trip.occurredAt.toISOString(),
        amount: moneyToJson(trip.amount),
        kilometers: trip.kilometers.toFixed(),
        endOdometer: trip.endOdometer,
        fuel: trip.fuel ?? shift.fuel,
        cost: tripCost && moneyToJson(tripCost),
        profit: profit && moneyToJson(profit),
      };
    }),
    revenue: moneyToJson(result.revenue),
    kilometers: result.kilometers.toFixed(),
    tripKilometers: result.tripKilometers.toFixed(),
    emptyKilometers: result.emptyKilometers?.toFixed() ?? null,
    costPerKm: unitCostToJson(cost.perKm),
    cost: result.cost && moneyToJson(result.cost),
    profit: result.profit && moneyToJson(result.profit),
    leftover: result.leftover && moneyToJson(result.leftover),
    sale:
      shift.saleEntryId || shift.saleTitleId
        ? { entryId: shift.saleEntryId, titleId: shift.saleTitleId }
        : null,
  };
}
