import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import {
  NewLogRequest,
  newLogSchema,
  NewPartRequest,
  newPartSchema,
  NewVehicleRequest,
  newVehicleSchema,
  PartChangeRequest,
  partChangeSchema,
  VehicleChangeRequest,
  vehicleChangeSchema,
  VehicleLogResponse,
  VehicleResponse,
} from './vehicle.dto.ts';
import {
  type NewLog,
  type NewPart,
  type NewVehicle,
  type PartChange,
  type VehicleChange,
  VehiclesService,
} from './vehicles.service.ts';

/** Usa o recurso e as permissões do Financeiro, como os orçamentos. */
@ApiTags('veículos')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa, o veículo ou o item não existe neste tenant' })
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@Controller('companies/:companyId/vehicles')
export class VehiclesController {
  constructor(@Inject(VehiclesService) private readonly vehicles: VehiclesService) {}

  /** Veículos, com o principal em primeiro. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: [VehicleResponse] })
  list(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<VehicleResponse[]> {
    return this.vehicles.list(tenantId, companyId);
  }

  @Get(':vehicleId')
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: VehicleResponse })
  get(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('vehicleId', ParseUUIDPipe) id: string,
  ): Promise<VehicleResponse> {
    return this.vehicles.get(tenantId, companyId, id);
  }

  /** O primeiro veículo vira o principal. */
  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewVehicleRequest })
  @ApiCreatedResponse({ type: VehicleResponse })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newVehicleSchema)) data: NewVehicle,
  ): Promise<VehicleResponse> {
    return this.vehicles.create({ tenantId, companyId, userId }, data);
  }

  @Patch(':vehicleId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: VehicleChangeRequest })
  @ApiOkResponse({ type: VehicleResponse })
  @ApiConflictResponse({ description: 'Arquivado não pode ser o principal' })
  change(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('vehicleId', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(vehicleChangeSchema)) change: VehicleChange,
  ): Promise<VehicleResponse> {
    return this.vehicles.change({ tenantId, companyId, userId }, id, change);
  }

  /** Item que se gasta com os quilômetros. Devolve o veículo, com o custo por km. */
  @Post(':vehicleId/parts')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewPartRequest })
  @ApiCreatedResponse({ type: VehicleResponse })
  @ApiConflictResponse({ description: 'Serviço no lugar de produto, ou `id` já usado' })
  addPart(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Body(new ZodBodyPipe(newPartSchema)) data: NewPart,
  ): Promise<VehicleResponse> {
    return this.vehicles.addPart({ tenantId, companyId, userId }, vehicleId, data);
  }

  @Patch(':vehicleId/parts/:partId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: PartChangeRequest })
  @ApiOkResponse({ type: VehicleResponse })
  @ApiConflictResponse({ description: 'O km da última troca veio de uma troca registrada' })
  changePart(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('partId', ParseUUIDPipe) partId: string,
    @Body(new ZodBodyPipe(partChangeSchema)) change: PartChange,
  ): Promise<VehicleResponse> {
    return this.vehicles.changePart({ tenantId, companyId, userId }, vehicleId, partId, change);
  }

  /** Km anotados, abastecimentos e trocas, do mais novo para o mais antigo. */
  @Get(':vehicleId/logs')
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: [VehicleLogResponse] })
  listLogs(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
  ): Promise<VehicleLogResponse[]> {
    return this.vehicles.listLogs(tenantId, companyId, vehicleId);
  }

  @Post(':vehicleId/logs')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewLogRequest })
  @ApiCreatedResponse({ type: VehicleResponse })
  @ApiConflictResponse({ description: '`id` já usado com outros dados' })
  record(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Body(new ZodBodyPipe(newLogSchema)) log: NewLog,
  ): Promise<VehicleResponse> {
    return this.vehicles.record({ tenantId, companyId, userId }, vehicleId, log);
  }

  /** Desfaz o registro. A despesa no Financeiro continua. */
  @Post(':vehicleId/logs/:logId/cancellation')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: VehicleResponse })
  @ApiConflictResponse({ description: 'É o único km anotado' })
  cancelLog(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('logId', ParseUUIDPipe) logId: string,
  ): Promise<VehicleResponse> {
    return this.vehicles.cancelLog({ tenantId, companyId, userId }, vehicleId, logId);
  }
}
