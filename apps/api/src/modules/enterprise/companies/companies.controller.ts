import { Body, Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { z } from 'zod';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import { type Identity, IdentityProvider } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import { todayInBrazil } from '../../../shared/time/civil-date.ts';
import { ActivitiesService } from '../activities/activities.service.ts';
import { ActivitiesResponse, CnaeOptionResponse } from '../activities/activity.dto.ts';
import type { RegisteredCompany } from '../activities/registered-company.ts';
import { ProfileResponse } from '../profiles/profile.dto.ts';
import { parseCnpj } from './cnpj.ts';
import { CompaniesService, type NewCompany } from './companies.service.ts';

const MAX_NAME = 150;
const NO_CONTROL_CHARACTERS = /^\P{Cc}*$/u;
const LEGAL_NAME_MESSAGE = 'Informe o nome empresarial, com até 150 caracteres.';
const TRADE_NAME_MESSAGE = 'Nome fantasia inválido. Use até 150 caracteres.';
/** O MEI passou a existir nesta data (LC 128/2008, art. 14, III). */
const FIRST_MEI_DAY = '2009-07-01';
const MEI_SINCE_MESSAGE = 'Informe desde quando é MEI: uma data entre 01/07/2009 e hoje.';
const CNPJ_MESSAGE = 'CNPJ inválido. Confira os 14 caracteres.';

const cnpj = z.string(CNPJ_MESSAGE).transform((value, context) => {
  const parsed = parseCnpj(value);
  if (parsed) return parsed;
  context.addIssue({ code: 'custom', message: CNPJ_MESSAGE });
  return z.NEVER;
});

const lookupSchema = z.object({ cnpj }, 'Dados inválidos.');

const newCompanySchema: z.ZodType<NewCompany> = z.object(
  {
    cnpj,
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
    meiSince: z.iso
      .date(MEI_SINCE_MESSAGE)
      .refine((date) => date >= FIRST_MEI_DAY && date <= todayInBrazil(), MEI_SINCE_MESSAGE),
  },
  'Dados inválidos.',
);

export class CompanyLookupRequest {
  @ApiProperty({ example: '12.ABC.345/01DE-35', description: 'Com ou sem pontuação' })
  cnpj!: string;
}

export class RegisteredCompanyResponse implements RegisteredCompany {
  @ApiProperty({ type: String, nullable: true, description: 'Sem o CPF do dono, se havia' })
  legalName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  tradeName!: string | null;

  @ApiProperty({ type: Boolean, nullable: true, description: 'Se está como MEI na Receita' })
  isMei!: boolean | null;

  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'Início como MEI' })
  meiSince!: string | null;

  @ApiProperty({ type: [CnaeOptionResponse], description: 'A principal em primeiro' })
  activities!: CnaeOptionResponse[];
}

export class NewCompanyRequest extends CompanyLookupRequest {
  @ApiProperty({ maxLength: MAX_NAME })
  legalName!: string;

  @ApiProperty({ type: String, maxLength: MAX_NAME, nullable: true, required: false })
  tradeName?: string | null;

  @ApiProperty({ format: 'date', description: 'Primeiro dia como MEI' })
  meiSince!: string;
}

export class EstablishmentResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '12ABC34501DE35' })
  cnpj!: string;

  @ApiProperty({ type: String, nullable: true })
  tradeName!: string | null;
}

export class CompanyResponse extends ActivitiesResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  legalName!: string;

  @ApiProperty({ type: [EstablishmentResponse] })
  establishments!: EstablishmentResponse[];

  @ApiProperty({ type: ProfileResponse, nullable: true, description: 'Perfil que vale hoje' })
  currentProfile!: ProfileResponse | null;
}

@ApiTags('empresa')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@Controller('companies')
export class CompaniesController {
  constructor(
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
    @Inject(IdentityProvider) private readonly identity: IdentityProvider,
  ) {}

  /**
   * O que a Receita Federal tem de um CNPJ, para preencher o cadastro. O CNPJ vai no corpo para não
   * aparecer nos registros de acesso. Exige só a sessão porque a empresa ainda não existe.
   */
  @Post('lookup')
  @HttpCode(200)
  @Access('user')
  @ApiBody({ type: CompanyLookupRequest })
  @ApiOkResponse({ type: RegisteredCompanyResponse })
  @ApiBadRequestResponse({ description: 'CNPJ inválido' })
  @ApiNotFoundResponse({ description: 'CNPJ não encontrado' })
  @ApiServiceUnavailableResponse({ description: 'A consulta externa não respondeu' })
  lookUp(
    @CurrentIdentity() { userId }: Identity,
    @Body(new ZodBodyPipe(lookupSchema)) { cnpj }: { cnpj: string },
  ): Promise<RegisteredCompanyResponse> {
    return this.activities.registered(userId, cnpj);
  }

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
  @Access({ permission: 'company.read', capability: 'COMPANY' })
  @ApiOkResponse({ type: [CompanyResponse] })
  @ApiForbiddenResponse({ description: 'Nenhum tenant disponível ou escolhido' })
  list(@CurrentScope() scope: MembershipSummary): Promise<CompanyResponse[]> {
    return this.companies.list(scope.tenantId);
  }
}
