import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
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
import { monthSchema } from '../entries/entry.dto.ts';
import {
  accountIdSchema,
  ImportedStatementResponse,
  LineEntryRequest,
  lineEntrySchema,
  LineSettlementRequest,
  lineSettlementSchema,
  LineTransferRequest,
  lineTransferSchema,
  MatchesRequest,
  matchesSchema,
  NewStatementRequest,
  newStatementSchema,
  StatementReviewResponse,
} from './bank-statement.dto.ts';
import {
  BankStatementsService,
  type LineEntry,
  type LineMatch,
  type LineSettlement,
  type LineTransfer,
  type NewStatement,
} from './bank-statements.service.ts';

const MANAGE = { permission: 'financial.manage', capability: 'FINANCIAL' } as const;

@ApiTags('financeiro')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({
  description: 'A empresa, a conta, o extrato, a linha ou o registro não existe neste tenant',
})
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@ApiConflictResponse({ description: 'Linha já conferida ou registro ligado a outra linha' })
@Controller('companies/:companyId/bank-statements')
export class BankStatementsController {
  constructor(@Inject(BankStatementsService) private readonly statements: BankStatementsService) {}

  /** Extratos de uma conta, o saldo e as linhas: as do mês ou, sem mês, as que faltam conferir. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiQuery({ name: 'accountId', format: 'uuid' })
  @ApiQuery({ name: 'month', example: '2026-12', required: false })
  @ApiOkResponse({ type: StatementReviewResponse })
  review(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('accountId', new ZodBodyPipe(accountIdSchema)) accountId: string,
    @Query('month', new ZodBodyPipe(monthSchema.optional())) month?: string,
  ): Promise<StatementReviewResponse> {
    return this.statements.review(tenantId, companyId, accountId, month);
  }

  /** Guarda os movimentos que o site leu do arquivo do banco. Os repetidos não entram de novo. */
  @Post()
  @Access(MANAGE)
  @ApiBody({ type: NewStatementRequest })
  @ApiCreatedResponse({ type: ImportedStatementResponse })
  import(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newStatementSchema)) data: NewStatement,
  ): Promise<ImportedStatementResponse> {
    return this.statements.import({ tenantId, companyId, userId }, data);
  }

  /** Apaga o extrato e as linhas dele. O que já foi registrado no financeiro continua. */
  @Delete(':statementId')
  @HttpCode(204)
  @Access(MANAGE)
  @ApiNoContentResponse()
  remove(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('statementId', ParseUUIDPipe) statementId: string,
  ): Promise<void> {
    return this.statements.remove({ tenantId, companyId, userId }, statementId);
  }

  /** Confirma que linhas do extrato são registros que já existem, todas ou nenhuma. */
  @Post('matches')
  @HttpCode(204)
  @Access(MANAGE)
  @ApiBody({ type: MatchesRequest })
  @ApiNoContentResponse()
  match(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(matchesSchema)) { matches }: { matches: LineMatch[] },
  ): Promise<void> {
    return this.statements.match({ tenantId, companyId, userId }, matches);
  }

  /** Registra a receita ou a despesa que só estava no banco, com o valor e a data dele. */
  @Post('lines/:lineId/entry')
  @HttpCode(204)
  @Access(MANAGE)
  @ApiBody({ type: LineEntryRequest })
  @ApiNoContentResponse()
  createEntry(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Body(new ZodBodyPipe(lineEntrySchema)) data: LineEntry,
  ): Promise<void> {
    return this.statements.createEntry({ tenantId, companyId, userId }, lineId, data);
  }

  /** Registra a linha como dinheiro que passou de uma conta da empresa para outra. */
  @Post('lines/:lineId/transfer')
  @HttpCode(204)
  @Access(MANAGE)
  @ApiBody({ type: LineTransferRequest })
  @ApiNoContentResponse()
  createTransfer(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Body(new ZodBodyPipe(lineTransferSchema)) data: LineTransfer,
  ): Promise<void> {
    return this.statements.createTransfer({ tenantId, companyId, userId }, lineId, data);
  }

  /** Marca como paga ou recebida a conta em aberto que esta linha pagou. */
  @Post('lines/:lineId/settlement')
  @HttpCode(204)
  @Access(MANAGE)
  @ApiBody({ type: LineSettlementRequest })
  @ApiNoContentResponse()
  settleTitle(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Body(new ZodBodyPipe(lineSettlementSchema)) data: LineSettlement,
  ): Promise<void> {
    return this.statements.settleTitle({ tenantId, companyId, userId }, lineId, data);
  }

  /** Deixa a linha fora do financeiro. Repetir não muda nada. */
  @Put('lines/:lineId/ignored')
  @HttpCode(204)
  @Access(MANAGE)
  @ApiNoContentResponse()
  ignore(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
  ): Promise<void> {
    return this.statements.ignore({ tenantId, companyId, userId }, lineId);
  }

  /** A linha volta para as que faltam conferir. O registro a que estava ligada não muda. */
  @Post('lines/:lineId/reopening')
  @HttpCode(204)
  @Access(MANAGE)
  @ApiNoContentResponse()
  reopen(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
  ): Promise<void> {
    return this.statements.reopen({ tenantId, companyId, userId }, lineId);
  }
}
