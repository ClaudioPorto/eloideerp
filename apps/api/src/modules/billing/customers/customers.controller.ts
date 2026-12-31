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
} from '@nestjs/common';
import {
  ApiBody,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity } from '../../platform/index.ts';
import {
  CustomerDetailsResponse,
  CustomerResponse,
  LicenseChangeRequest,
  licenseChangeSchema,
  toCustomerDetails,
  toCustomerResponse,
} from './customer.dto.ts';
import { CustomersService, type LicenseChange } from './customers.service.ts';

@ApiTags('administração')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({ description: 'Não administra o EloideERP' })
@Access('platform-admin')
@Controller('admin/customers')
export class CustomersController {
  constructor(@Inject(CustomersService) private readonly customers: CustomersService) {}

  @Get()
  @ApiOkResponse({ type: [CustomerResponse] })
  async list(@CurrentIdentity() { userId }: Identity): Promise<CustomerResponse[]> {
    return (await this.customers.list(userId)).map(toCustomerResponse);
  }

  @Get(':tenantId')
  @ApiOkResponse({ type: CustomerDetailsResponse })
  @ApiNotFoundResponse()
  async find(
    @CurrentIdentity() { userId }: Identity,
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
  ): Promise<CustomerDetailsResponse> {
    return toCustomerDetails(await this.customers.find(userId, tenantId));
  }

  /** Define a licença à mão. Vale na hora e encerra a anterior. */
  @Put(':tenantId/license')
  @HttpCode(204)
  @ApiBody({ type: LicenseChangeRequest })
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: 'A licença vem de uma assinatura' })
  setLicense(
    @CurrentIdentity() { userId }: Identity,
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body(new ZodBodyPipe(licenseChangeSchema)) change: LicenseChange,
  ): Promise<void> {
    return this.customers.setLicense(userId, tenantId, change);
  }

  /** Encerra a licença. As telas do cliente fecham, e nada é apagado. */
  @Delete(':tenantId/license')
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: 'A licença vem de uma assinatura' })
  endLicense(
    @CurrentIdentity() { userId }: Identity,
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
  ): Promise<void> {
    return this.customers.endLicense(userId, tenantId);
  }

  /** Lê de novo a assinatura no Stripe. */
  @Post(':tenantId/subscription/sync')
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  syncSubscription(
    @CurrentIdentity() { userId }: Identity,
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
  ): Promise<void> {
    return this.customers.syncSubscription(userId, tenantId);
  }
}
