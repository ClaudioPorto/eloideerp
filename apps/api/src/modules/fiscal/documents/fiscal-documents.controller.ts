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
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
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
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import {
  CancellationRequest,
  cancellationSchema,
  DocumentChangeRequest,
  documentChangeSchema,
  DocumentResponse,
  IssueRequest,
  issueSchema,
  NewDocumentRequest,
  newDocumentSchema,
} from './fiscal-document.dto.ts';
import {
  type DocumentChange,
  FiscalDocumentsService,
  type Issue,
  type NewDocument,
} from './fiscal-documents.service.ts';

/** Prepara e guarda notas fiscais. Nenhuma rota emite nem cancela no governo. */
@ApiTags('fiscal')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({
  description: 'A empresa, a nota, o cliente, o orçamento ou o produto não existe neste tenant',
})
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@Controller('companies/:companyId/fiscal-documents')
export class FiscalDocumentsController {
  constructor(@Inject(FiscalDocumentsService) private readonly documents: FiscalDocumentsService) {}

  /** Rascunhos, emitidas e canceladas, da mais nova para a mais antiga. */
  @Get()
  @Access({ permission: 'fiscal.read', capability: 'FISCAL' })
  @ApiOkResponse({ type: [DocumentResponse] })
  list(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<DocumentResponse[]> {
    return this.documents.list(tenantId, companyId);
  }

  @Get(':documentId')
  @Access({ permission: 'fiscal.read', capability: 'FISCAL' })
  @ApiOkResponse({ type: DocumentResponse })
  get(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('documentId', ParseUUIDPipe) id: string,
  ): Promise<DocumentResponse> {
    return this.documents.get(tenantId, companyId, id);
  }

  @Post()
  @Access({ permission: 'fiscal.manage', capability: 'FISCAL' })
  @ApiBody({ type: NewDocumentRequest })
  @ApiCreatedResponse({ type: DocumentResponse })
  @ApiConflictResponse({
    description: 'Cliente arquivado, orçamento não aprovado ou `id` já usado com outros dados',
  })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newDocumentSchema)) data: NewDocument,
  ): Promise<DocumentResponse> {
    return this.documents.create({ tenantId, companyId, userId }, data);
  }

  /** Substitui o rascunho inteiro, com os itens. */
  @Put(':documentId')
  @Access({ permission: 'fiscal.manage', capability: 'FISCAL' })
  @ApiBody({ type: DocumentChangeRequest })
  @ApiOkResponse({ type: DocumentResponse })
  @ApiConflictResponse({ description: 'Já emitida, ou cliente arquivado' })
  change(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('documentId', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(documentChangeSchema)) data: DocumentChange,
  ): Promise<DocumentResponse> {
    return this.documents.change({ tenantId, companyId, userId }, id, data);
  }

  /** Descarta um rascunho. */
  @Delete(':documentId')
  @HttpCode(204)
  @Access({ permission: 'fiscal.manage', capability: 'FISCAL' })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'Já emitida' })
  discard(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('documentId', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.documents.discard({ tenantId, companyId, userId }, id);
  }

  /** Guarda a chave da nota emitida no portal do governo, ou corrige a que está guardada. */
  @Put(':documentId/issue')
  @Access({ permission: 'fiscal.manage', capability: 'FISCAL' })
  @ApiBody({ type: IssueRequest })
  @ApiOkResponse({ type: DocumentResponse })
  @ApiConflictResponse({ description: 'Cancelada, ou chave já registrada em outra nota' })
  issue(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('documentId', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(issueSchema)) data: Issue,
  ): Promise<DocumentResponse> {
    return this.documents.issue({ tenantId, companyId, userId }, id, data);
  }

  /** Registra que a nota foi cancelada no portal do governo, ou desfaz o registro. */
  @Put(':documentId/cancellation')
  @Access({ permission: 'fiscal.manage', capability: 'FISCAL' })
  @ApiBody({ type: CancellationRequest })
  @ApiOkResponse({ type: DocumentResponse })
  @ApiConflictResponse({ description: 'Ainda não emitida' })
  cancel(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('documentId', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(cancellationSchema)) { cancelledOn }: { cancelledOn: string | null },
  ): Promise<DocumentResponse> {
    return this.documents.cancel({ tenantId, companyId, userId }, id, cancelledOn);
  }
}
