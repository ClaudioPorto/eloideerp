import { Body, Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import {
  ApiBody,
  ApiConflictResponse,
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
import { toOffer } from '../plans/plan.dto.ts';
import {
  CheckoutRequest,
  checkoutSchema,
  RedirectResponse,
  SubscriptionPageResponse,
  toSubscriptionResponse,
} from './subscription.dto.ts';
import { SubscriptionsService } from './subscriptions.service.ts';

/** Não depende do contrato: quem ficou sem licença precisa conseguir assinar. */
@ApiTags('assinatura')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({ description: 'Sem vínculo ou sem permissão' })
@Access({ permission: 'subscription.manage', capability: null })
@Controller('subscription')
export class SubscriptionsController {
  constructor(@Inject(SubscriptionsService) private readonly subscriptions: SubscriptionsService) {}

  @Get()
  @ApiOkResponse({ type: SubscriptionPageResponse })
  async current(
    @CurrentScope() { tenantId }: MembershipSummary,
  ): Promise<SubscriptionPageResponse> {
    const { subscription, plans } = await this.subscriptions.current(tenantId);
    return {
      subscription: subscription && toSubscriptionResponse(subscription),
      plans: plans.map(toOffer),
    };
  }

  /** Abre a página de pagamento de um plano. */
  @Post('checkout')
  @HttpCode(200)
  @ApiBody({ type: CheckoutRequest })
  @ApiOkResponse({ type: RedirectResponse })
  @ApiNotFoundResponse({ description: 'Plano fora de venda' })
  @ApiConflictResponse({ description: 'Já existe uma assinatura' })
  async checkout(
    @CurrentScope() { tenantId }: MembershipSummary,
    @CurrentIdentity() identity: Identity,
    @Body(new ZodBodyPipe(checkoutSchema)) { planId }: { planId: string },
  ): Promise<RedirectResponse> {
    return { url: await this.subscriptions.checkout(tenantId, identity, planId) };
  }

  /** Abre a página em que o cliente troca o cartão, vê os recibos e cancela. */
  @Post('portal')
  @HttpCode(200)
  @ApiOkResponse({ type: RedirectResponse })
  @ApiNotFoundResponse({ description: 'Nunca assinou' })
  async portal(@CurrentScope() { tenantId }: MembershipSummary): Promise<RedirectResponse> {
    return { url: await this.subscriptions.portal(tenantId) };
  }
}
