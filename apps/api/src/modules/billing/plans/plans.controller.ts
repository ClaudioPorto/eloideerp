import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBody,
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
import { CurrentIdentity } from '../../platform/index.ts';
import {
  newPlanSchema,
  NewPlanRequest,
  PlanChangeRequest,
  planChangeSchema,
  PlanResponse,
  toPlanResponse,
  TrialOfferBody,
  trialOfferSchema,
} from './plan.dto.ts';
import { type NewPlan, type PlanChange, PlansService } from './plans.service.ts';

@ApiTags('administração')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({ description: 'Não administra o EloideERP' })
@Access('platform-admin')
@Controller('admin/plans')
export class PlansController {
  constructor(@Inject(PlansService) private readonly plans: PlansService) {}

  @Get()
  @ApiOkResponse({ type: [PlanResponse] })
  async list(@CurrentIdentity() { userId }: Identity): Promise<PlanResponse[]> {
    return (await this.plans.list(userId)).map(toPlanResponse);
  }

  /** Teste grátis de quem cadastra uma empresa. */
  @Get('trial')
  @ApiOkResponse({ type: TrialOfferBody })
  async trial(@CurrentIdentity() { userId }: Identity): Promise<TrialOfferBody> {
    return { days: await this.plans.trialDays(userId) };
  }

  /** Vale para os próximos cadastros. Quem já está testando não muda. */
  @Put('trial')
  @HttpCode(204)
  @ApiBody({ type: TrialOfferBody })
  @ApiNoContentResponse()
  changeTrial(
    @CurrentIdentity() { userId }: Identity,
    @Body(new ZodBodyPipe(trialOfferSchema)) { days }: TrialOfferBody,
  ): Promise<void> {
    return this.plans.changeTrialDays(userId, days);
  }

  /** Cria o plano aqui e no Stripe. */
  @Post()
  @ApiBody({ type: NewPlanRequest })
  @ApiCreatedResponse({ type: PlanResponse })
  async create(
    @CurrentIdentity() { userId }: Identity,
    @Body(new ZodBodyPipe(newPlanSchema)) plan: NewPlan,
  ): Promise<PlanResponse> {
    return toPlanResponse(await this.plans.create(userId, plan));
  }

  /** Muda o nome ou o preço, ou tira de venda. */
  @Patch(':planId')
  @ApiBody({ type: PlanChangeRequest })
  @ApiOkResponse({ type: PlanResponse })
  @ApiNotFoundResponse()
  async change(
    @CurrentIdentity() { userId }: Identity,
    @Param('planId', ParseUUIDPipe) planId: string,
    @Body(new ZodBodyPipe(planChangeSchema)) change: PlanChange,
  ): Promise<PlanResponse> {
    return toPlanResponse(await this.plans.change(userId, planId, change));
  }
}
