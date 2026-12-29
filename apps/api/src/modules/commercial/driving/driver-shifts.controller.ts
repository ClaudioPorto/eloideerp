import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import { monthSchema } from '../../financial/index.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import {
  type NewShift,
  type NewTrip,
  type ShiftClosing,
  DriverShiftsService,
} from './driver-shifts.service.ts';
import {
  NewShiftRequest,
  newShiftSchema,
  NewTripRequest,
  newTripSchema,
  ShiftClosingRequest,
  shiftClosingSchema,
  ShiftResponse,
} from './driving.dto.ts';

/** Usa o recurso e as permissões do Financeiro: fechar um turno registra a receita nele. */
@ApiTags('motorista')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({
  description: 'A empresa, o veículo, o turno ou a corrida não existe neste tenant',
})
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@Controller('companies/:companyId/driver-shifts')
export class DriverShiftsController {
  constructor(@Inject(DriverShiftsService) private readonly shifts: DriverShiftsService) {}

  /** Turnos que começaram no mês e os que ainda estão abertos, do mais novo para o mais antigo. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiQuery({ name: 'month', example: '2026-12' })
  @ApiOkResponse({ type: [ShiftResponse] })
  list(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('month', new ZodBodyPipe(monthSchema)) month: string,
  ): Promise<ShiftResponse[]> {
    return this.shifts.list(tenantId, companyId, month);
  }

  @Get(':shiftId')
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: ShiftResponse })
  get(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('shiftId', ParseUUIDPipe) shiftId: string,
  ): Promise<ShiftResponse> {
    return this.shifts.get(tenantId, companyId, shiftId);
  }

  /** Abre o turno com o km do painel, que também fica anotado no veículo. */
  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewShiftRequest })
  @ApiCreatedResponse({ type: ShiftResponse })
  @ApiConflictResponse({ description: 'O veículo já está em um turno ou está arquivado' })
  open(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newShiftSchema)) data: NewShift,
  ): Promise<ShiftResponse> {
    return this.shifts.open({ tenantId, companyId, userId }, data);
  }

  /** Registra uma corrida. O Financeiro só recebe o total, no fechamento. */
  @Post(':shiftId/trips')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewTripRequest })
  @ApiCreatedResponse({ type: ShiftResponse })
  @ApiConflictResponse({ description: 'O turno já foi fechado' })
  addTrip(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('shiftId', ParseUUIDPipe) shiftId: string,
    @Body(new ZodBodyPipe(newTripSchema)) data: NewTrip,
  ): Promise<ShiftResponse> {
    return this.shifts.addTrip({ tenantId, companyId, userId }, shiftId, data);
  }

  /** Desfaz uma corrida de um turno aberto. */
  @Post(':shiftId/trips/:tripId/cancellation')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: ShiftResponse })
  @ApiConflictResponse({ description: 'O turno já foi fechado' })
  cancelTrip(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('shiftId', ParseUUIDPipe) shiftId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
  ): Promise<ShiftResponse> {
    return this.shifts.cancelTrip({ tenantId, companyId, userId }, shiftId, tripId);
  }

  /** Fecha o turno com o km do painel e registra a receita dele no Financeiro, uma vez só. */
  @Post(':shiftId/closing')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: ShiftClosingRequest })
  @ApiOkResponse({ type: ShiftResponse })
  @ApiConflictResponse({ description: 'O turno já foi fechado' })
  close(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('shiftId', ParseUUIDPipe) shiftId: string,
    @Body(new ZodBodyPipe(shiftClosingSchema)) data: ShiftClosing,
  ): Promise<ShiftResponse> {
    return this.shifts.close({ tenantId, companyId, userId }, shiftId, data);
  }

  /** Reabre para corrigir: estorna a receita e desfaz o km da volta. */
  @Post(':shiftId/reopening')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: ShiftResponse })
  @ApiConflictResponse({
    description: 'O veículo está em outro turno ou a receita já tem parcela paga',
  })
  reopen(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('shiftId', ParseUUIDPipe) shiftId: string,
  ): Promise<ShiftResponse> {
    return this.shifts.reopen({ tenantId, companyId, userId }, shiftId);
  }

  /** Cancela um turno aberto por engano, sem corridas. */
  @Post(':shiftId/cancellation')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: ShiftResponse })
  @ApiConflictResponse({ description: 'O turno tem corridas ou já foi fechado' })
  cancel(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('shiftId', ParseUUIDPipe) shiftId: string,
  ): Promise<ShiftResponse> {
    return this.shifts.cancel({ tenantId, companyId, userId }, shiftId);
  }
}
