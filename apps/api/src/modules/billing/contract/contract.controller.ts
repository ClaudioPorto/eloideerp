import { Controller, Get, Inject } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Capability } from '../../../generated/prisma/enums.ts';
import { Access } from '../../../shared/http/access.ts';
import { CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import { ContractService, type ContractSummary } from './contract.service.ts';

class ContractPeriodResponse {
  @ApiProperty({ type: String, format: 'date-time' })
  validFrom!: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Instante em que o prazo acaba; nulo quando não há prazo',
  })
  validTo!: Date | null;
}

class ContractResponse {
  @ApiProperty({
    enum: Capability,
    isArray: true,
    description: 'Recursos ligados e com direito contratual agora',
  })
  capabilities!: Capability[];

  @ApiProperty({
    type: ContractPeriodResponse,
    nullable: true,
    description: 'Nulo quando não há contrato valendo; pode haver o direito inicial, do cadastro',
  })
  contract!: ContractPeriodResponse | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Quando o teste grátis acaba. Nulo sem teste ou se ele não tem prazo',
  })
  trialEndsAt!: Date | null;
}

@ApiTags('contrato')
@Controller('contract')
export class ContractController {
  constructor(@Inject(ContractService) private readonly contracts: ContractService) {}

  /**
   * Contrato do cliente e recursos disponíveis. Exige só o vínculo, porque precisa responder
   * também a quem ficou sem nenhum direito.
   */
  @Get()
  @Access('member')
  @ApiOkResponse({ type: ContractResponse })
  @ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
  @ApiForbiddenResponse({ description: 'Nenhum tenant disponível ou escolhido' })
  current(@CurrentScope() scope: MembershipSummary): Promise<ContractSummary> {
    return this.contracts.current(scope.tenantId);
  }
}
