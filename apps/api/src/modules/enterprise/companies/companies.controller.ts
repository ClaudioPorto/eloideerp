import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { z } from 'zod';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import { type Identity, IdentityProvider } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import { parseCnpj } from './cnpj.ts';
import { CompaniesService, type NewCompany } from './companies.service.ts';

const MAX_NAME = 150;
const NO_CONTROL_CHARACTERS = /^\P{Cc}*$/u;
const LEGAL_NAME_MESSAGE = 'Informe o nome empresarial, com até 150 caracteres.';
const TRADE_NAME_MESSAGE = 'Nome fantasia inválido. Use até 150 caracteres.';
const CNPJ_MESSAGE = 'CNPJ inválido. Confira os 14 caracteres.';

const newCompanySchema: z.ZodType<NewCompany> = z.object(
  {
    cnpj: z.string(CNPJ_MESSAGE).transform((value, context) => {
      const cnpj = parseCnpj(value);
      if (cnpj) return cnpj;
      context.addIssue({ code: 'custom', message: CNPJ_MESSAGE });
      return z.NEVER;
    }),
    legalName: z
      .string(LEGAL_NAME_MESSAGE)
      .trim()
      .min(1, LEGAL_NAME_MESSAGE)
      .max(MAX_NAME, LEGAL_NAME_MESSAGE)
      .regex(NO_CONTROL_CHARACTERS, LEGAL_NAME_MESSAGE),
    tradeName: z
      .string(TRADE_NAME_MESSAGE)
      .trim()
      .max(MAX_NAME, TRADE_NAME_MESSAGE)
      .regex(NO_CONTROL_CHARACTERS, TRADE_NAME_MESSAGE)
      .nullish()
      .transform((value) => value || null),
  },
  'Dados inválidos.',
);

export class NewCompanyRequest {
  @ApiProperty({ example: '12.ABC.345/01DE-35', description: 'Com ou sem pontuação' })
  cnpj!: string;

  @ApiProperty({ maxLength: MAX_NAME })
  legalName!: string;

  @ApiProperty({ type: String, maxLength: MAX_NAME, nullable: true, required: false })
  tradeName?: string | null;
}

export class EstablishmentResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '12ABC34501DE35' })
  cnpj!: string;

  @ApiProperty({ type: String, nullable: true })
  tradeName!: string | null;
}

export class CompanyResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  legalName!: string;

  @ApiProperty({ type: [EstablishmentResponse] })
  establishments!: EstablishmentResponse[];
}

@ApiTags('empresa')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@Controller('companies')
export class CompaniesController {
  constructor(
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(IdentityProvider) private readonly identity: IdentityProvider,
  ) {}

  /**
   * Cadastra a empresa do usuário e a torna ativa na sessão.
   * Exige só a sessão porque o tenant nasce aqui.
   */
  @Post()
  @Access('user')
  @ApiBody({ type: NewCompanyRequest })
  @ApiCreatedResponse({
    type: [CompanyResponse],
    description: 'Repetir o pedido com o mesmo CNPJ devolve o cadastro existente',
  })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'A conta já tem uma empresa com outro CNPJ' })
  async register(
    @CurrentIdentity() identity: Identity,
    @Body(new ZodBodyPipe(newCompanySchema)) data: NewCompany,
  ): Promise<CompanyResponse[]> {
    const tenantId = await this.companies.register(identity.userId, data);
    await this.identity.setActiveTenant(identity.sessionId, tenantId);
    return this.companies.list(tenantId);
  }

  /** Empresas do tenant ativo. */
  @Get()
  @ApiOkResponse({ type: [CompanyResponse] })
  @ApiForbiddenResponse({ description: 'Nenhum tenant disponível ou escolhido' })
  list(@CurrentScope() scope: MembershipSummary): Promise<CompanyResponse[]> {
    return this.companies.list(scope.tenantId);
  }
}
