import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Access } from '../../../shared/http/access.ts';
import { OffersResponse, toOffer } from './plan.dto.ts';
import { PlansService } from './plans.service.ts';

/** Pública porque quem lê a página de planos do site ainda não tem conta. */
@ApiTags('planos')
@Access('public')
@Controller('offers')
export class OffersController {
  constructor(@Inject(PlansService) private readonly plans: PlansService) {}

  @Get()
  @ApiOkResponse({ type: OffersResponse })
  async current(): Promise<OffersResponse> {
    const { plans, trialDays } = await this.plans.offers();
    return { plans: plans.map(toOffer), trialDays };
  }
}
