import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { z } from 'zod';
import { FinancialAccountKind } from '../../../generated/prisma/enums.ts';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import { moneySchema } from '../../../shared/money/money.ts';
import { todayInBrazil } from '../../../shared/time/civil-date.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import {
  nameSchema,
  NEW_ID,
  newIdSchema,
  type RegistryChange,
  RegistryChangeRequest,
  registryChangeSchema,
} from '../registry.ts';
import { AccountsService, type AccountCreation } from './accounts.service.ts';

const BALANCE_MESSAGE = 'Informe o saldo inicial em reais, com até duas casas decimais.';
const DATE_MESSAGE = 'Informe a data do saldo inicial, até hoje.';

const newAccountSchema: z.ZodType<AccountCreation> = z.object(
  {
    id: newIdSchema,
    name: nameSchema,
    kind: z.enum(FinancialAccountKind, 'Tipo de conta inválido.'),
    openingBalance: moneySchema(BALANCE_MESSAGE),
    openingDate: z.iso.date(DATE_MESSAGE).refine((date) => date <= todayInBrazil(), DATE_MESSAGE),
  },
  'Dados inválidos.',
);

export class NewAccountRequest {
  @ApiProperty(NEW_ID)
  id?: string;

  @ApiProperty({ maxLength: 60 })
  name!: string;

  @ApiProperty({ enum: FinancialAccountKind })
  kind!: FinancialAccountKind;

  @ApiProperty({ example: '1234.56', description: 'Texto, com ponto e até duas casas decimais' })
  openingBalance!: string;

  @ApiProperty({ format: 'date', description: 'O saldo é o do início deste dia' })
  openingDate!: string;
}

export class AccountResponse extends NewAccountRequest {
  @ApiProperty({ format: 'uuid' })
  declare id: string;

  @ApiProperty()
  archived!: boolean;
}

@ApiTags('financeiro')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa ou a conta não existe neste tenant' })
@Controller('companies/:companyId/financial-accounts')
export class AccountsController {
  constructor(@Inject(AccountsService) private readonly accounts: AccountsService) {}

  /** Contas da empresa, em ordem alfabética, com as arquivadas. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: [AccountResponse] })
  list(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<AccountResponse[]> {
    return this.accounts.list(scope.tenantId, companyId);
  }

  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewAccountRequest })
  @ApiCreatedResponse({ type: AccountResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Já existe uma conta ativa com este nome' })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newAccountSchema)) data: AccountCreation,
  ): Promise<AccountResponse> {
    return this.accounts.create({ tenantId, companyId, userId }, data);
  }

  /** Muda o nome, arquiva ou reativa. O tipo e o saldo inicial não mudam. */
  @Patch(':accountId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: RegistryChangeRequest })
  @ApiOkResponse({ type: AccountResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Já existe uma conta ativa com este nome' })
  change(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('accountId', ParseUUIDPipe) accountId: string,
    @Body(new ZodBodyPipe(registryChangeSchema)) data: RegistryChange,
  ): Promise<AccountResponse> {
    return this.accounts.change({ tenantId, companyId, userId }, accountId, data);
  }
}
