import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  Inject,
  Post,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { Access } from '../../../shared/http/access.ts';
import { PaymentGateway } from '../payments/payment-gateway.ts';
import { SubscriptionsService } from './subscriptions.service.ts';

@ApiExcludeController()
@Controller('stripe-notices')
export class StripeNoticesController {
  constructor(
    @Inject(PaymentGateway) private readonly payments: PaymentGateway,
    @Inject(SubscriptionsService) private readonly subscriptions: SubscriptionsService,
  ) {}

  /**
   * Avisos do Stripe. A rota é pública porque ele não tem sessão: quem prova a origem é a assinatura
   * do aviso. Se algo falha, a resposta de erro faz o Stripe avisar de novo.
   */
  @Post()
  @Access('public')
  @HttpCode(204)
  async receive(
    @Req() { rawBody }: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ): Promise<void> {
    if (!rawBody || !signature) throw new BadRequestException('Aviso sem assinatura válida.');
    const subscriptionId = this.payments.readNotice(rawBody, signature);
    if (subscriptionId) await this.subscriptions.sync(subscriptionId);
  }
}
