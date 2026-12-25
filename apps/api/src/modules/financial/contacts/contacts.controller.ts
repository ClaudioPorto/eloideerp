import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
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
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import {
  ContactChangeRequest,
  contactChangeSchema,
  ContactResponse,
  NewContactRequest,
  newContactSchema,
} from './contact.dto.ts';
import { type ContactChange, type ContactCreation, ContactsService } from './contacts.service.ts';

@ApiTags('financeiro')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa ou o cadastro não existe neste tenant' })
@Controller('companies/:companyId/contacts')
export class ContactsController {
  constructor(@Inject(ContactsService) private readonly contacts: ContactsService) {}

  /** Clientes e fornecedores, em ordem alfabética, com os arquivados. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: [ContactResponse] })
  list(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<ContactResponse[]> {
    return this.contacts.list(scope.tenantId, companyId);
  }

  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewContactRequest })
  @ApiCreatedResponse({ type: ContactResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Já existe um ativo com este nome ou documento' })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newContactSchema)) data: ContactCreation,
  ): Promise<ContactResponse> {
    return this.contacts.create({ tenantId, companyId, userId }, data);
  }

  /** Muda os dados, arquiva ou reativa. */
  @Patch(':contactId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: ContactChangeRequest })
  @ApiOkResponse({ type: ContactResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Já existe um ativo com este nome ou documento' })
  change(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
    @Body(new ZodBodyPipe(contactChangeSchema)) data: ContactChange,
  ): Promise<ContactResponse> {
    return this.contacts.change({ tenantId, companyId, userId }, contactId, data);
  }
}
