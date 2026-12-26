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
import type { Prisma } from '../../../generated/prisma/client.ts';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import {
  NewRecurringTitleRequest,
  newRecurringTitleSchema,
  RecurringAmountRequest,
  recurringAmountSchema,
  RecurringTitleResponse,
} from './recurring-title.dto.ts';
import { type NewRecurringTitle, RecurringTitlesService } from './recurring-titles.service.ts';

@ApiTags('financeiro')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa ou a conta fixa não existe neste tenant' })
@Controller('companies/:companyId/recurring-titles')
export class RecurringTitlesController {
  constructor(@Inject(RecurringTitlesService) private readonly recurring: RecurringTitlesService) {}

  /** Contas fixas que ainda se repetem. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: [RecurringTitleResponse] })
  list(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<RecurringTitleResponse[]> {
    return this.recurring.list(scope.tenantId, companyId);
  }

  /** Registra um valor que se repete todo mês. Cada mês vira um título, 30 dias antes. */
  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewRecurringTitleRequest })
  @ApiCreatedResponse({ type: RecurringTitleResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Cadastro arquivado ou `id` já usado com outros dados' })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newRecurringTitleSchema)) data: NewRecurringTitle,
  ): Promise<RecurringTitleResponse> {
    return this.recurring.create({ tenantId, companyId, userId }, data);
  }

  /** Muda o valor dos próximos meses. Os títulos já criados não mudam. */
  @Patch(':recurringTitleId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: RecurringAmountRequest })
  @ApiOkResponse({ type: RecurringTitleResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Já encerrada' })
  changeAmount(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('recurringTitleId', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(recurringAmountSchema)) { amount }: { amount: Prisma.Decimal },
  ): Promise<RecurringTitleResponse> {
    return this.recurring.changeAmount({ tenantId, companyId, userId }, id, amount);
  }

  /** Para de repetir. Cancela o que tem data depois de hoje e não foi pago. */
  @Post(':recurringTitleId/end')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: RecurringTitleResponse })
  end(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('recurringTitleId', ParseUUIDPipe) id: string,
  ): Promise<RecurringTitleResponse> {
    return this.recurring.end({ tenantId, companyId, userId }, id);
  }
}
