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
import { EntriesService, type EntryEdit, type NewEntry } from './entries.service.ts';
import {
  EntriesMonthResponse,
  EntryEditRequest,
  entryEditSchema,
  EntryResponse,
  monthSchema,
  NewEntryRequest,
  newEntrySchema,
  ReasonRequest,
  reasonSchema,
} from './entry.dto.ts';

@ApiTags('financeiro')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({
  description: 'A empresa, a conta, a categoria ou o lançamento não existe neste tenant',
})
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@Controller('companies/:companyId/financial-entries')
export class EntriesController {
  constructor(@Inject(EntriesService) private readonly entries: EntriesService) {}

  /** Lançamentos do mês, pela data de pagamento, do mais recente para o mais antigo. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiQuery({ name: 'month', example: '2026-12' })
  @ApiOkResponse({ type: EntriesMonthResponse })
  list(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('month', new ZodBodyPipe(monthSchema)) month: string,
  ): Promise<EntriesMonthResponse> {
    return this.entries.listMonth(scope.tenantId, companyId, month);
  }

  /** Registra uma receita recebida ou uma despesa paga. */
  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewEntryRequest })
  @ApiCreatedResponse({ type: EntryResponse })
  @ApiConflictResponse({
    description: 'Conta ou categoria arquivada, ou `id` já usado com outros dados',
  })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newEntrySchema)) data: NewEntry,
  ): Promise<EntryResponse> {
    return this.entries.create({ tenantId, companyId, userId }, data);
  }

  /** Troca a conta, a categoria e o cliente ou fornecedor. O valor e as datas não mudam. */
  @Patch(':entryId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: EntryEditRequest })
  @ApiOkResponse({ type: EntryResponse })
  @ApiConflictResponse({ description: 'Registro estornado, ou conta ou categoria arquivada' })
  edit(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('entryId', ParseUUIDPipe) entryId: string,
    @Body(new ZodBodyPipe(entryEditSchema)) data: EntryEdit,
  ): Promise<EntryResponse> {
    return this.entries.edit({ tenantId, companyId, userId }, entryId, data);
  }

  /** Anula o lançamento inteiro. Ele continua na lista, mas sai dos totais. */
  @Post(':entryId/reversal')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: ReasonRequest })
  @ApiOkResponse({ type: EntryResponse })
  reverse(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('entryId', ParseUUIDPipe) entryId: string,
    @Body(new ZodBodyPipe(reasonSchema)) data: { reason: string },
  ): Promise<EntryResponse> {
    return this.entries.reverse({ tenantId, companyId, userId }, entryId, data.reason);
  }
}
