import { Controller, Delete, Get, HttpCode, Inject, Put } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Access } from '../../shared/http/access.ts';
import type { Identity } from '../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../platform/index.ts';
import { DeletionRequestService } from './deletion-request.service.ts';

class DeletionRequestResponse {
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Nulo quando não há pedido aberto',
  })
  requestedAt!: Date | null;
}

@ApiTags('privacidade')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({ description: 'Sem vínculo ou sem permissão' })
@Controller('deletion-request')
export class DeletionRequestController {
  constructor(@Inject(DeletionRequestService) private readonly requests: DeletionRequestService) {}

  /** Pedido de exclusão em aberto. */
  @Get()
  @Access({ permission: 'deletion.request', capability: null })
  @ApiOkResponse({ type: DeletionRequestResponse })
  async current(@CurrentScope() { tenantId }: MembershipSummary): Promise<DeletionRequestResponse> {
    return { requestedAt: await this.requests.current(tenantId) };
  }

  /** Pede a exclusão dos dados do cliente. Só registra: nada é apagado por esta rota. */
  @Put()
  @HttpCode(204)
  @Access({ permission: 'deletion.request', capability: null })
  @ApiNoContentResponse()
  request(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
  ): Promise<void> {
    return this.requests.request({ tenantId, userId });
  }

  /** Desiste do pedido aberto. */
  @Delete()
  @HttpCode(204)
  @Access({ permission: 'deletion.request', capability: null })
  @ApiNoContentResponse()
  cancel(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
  ): Promise<void> {
    return this.requests.cancel({ tenantId, userId });
  }
}
