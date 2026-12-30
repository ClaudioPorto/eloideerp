import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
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
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import {
  AppointmentChangeRequest,
  appointmentChangeSchema,
  AppointmentResponse,
  NewAppointmentRequest,
  newAppointmentSchema,
  periodSchema,
} from './appointment.dto.ts';
import {
  type AppointmentChange,
  AppointmentsService,
  type NewAppointment,
  type Period,
} from './appointments.service.ts';

/** Usa o recurso e as permissões do Financeiro, como os orçamentos. */
@ApiTags('agenda')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({
  description: 'A empresa, o cliente, o colaborador ou o agendamento não existe neste tenant',
})
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@Controller('companies/:companyId/appointments')
export class AppointmentsController {
  constructor(@Inject(AppointmentsService) private readonly appointments: AppointmentsService) {}

  /** Agendamentos do período, na ordem do relógio, com os cancelados. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiQuery({ name: 'from', description: 'Primeiro dia, AAAA-MM-DD' })
  @ApiQuery({ name: 'to', description: 'Último dia, AAAA-MM-DD' })
  @ApiOkResponse({ type: [AppointmentResponse] })
  list(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query(new ZodBodyPipe(periodSchema)) period: Period,
  ): Promise<AppointmentResponse[]> {
    return this.appointments.list(tenantId, companyId, period);
  }

  /** Não impede dois agendamentos no mesmo horário. */
  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewAppointmentRequest })
  @ApiCreatedResponse({ type: AppointmentResponse })
  @ApiConflictResponse({ description: 'Cliente ou colaborador arquivado, ou `id` já usado' })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newAppointmentSchema)) data: NewAppointment,
  ): Promise<AppointmentResponse> {
    return this.appointments.create({ tenantId, companyId, userId }, data);
  }

  /** Muda só os campos enviados. Confirmar, concluir e cancelar mudam `status`. */
  @Patch(':appointmentId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: AppointmentChangeRequest })
  @ApiOkResponse({ type: AppointmentResponse })
  @ApiConflictResponse({ description: 'Cliente ou colaborador arquivado, ou comissão já paga' })
  change(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('appointmentId', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(appointmentChangeSchema)) change: AppointmentChange,
  ): Promise<AppointmentResponse> {
    return this.appointments.change({ tenantId, companyId, userId }, id, change);
  }
}
