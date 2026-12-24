import { Module } from '@nestjs/common';
import { PlatformModule } from '../platform/index.ts';
import { ContractController } from './contract/contract.controller.ts';
import { ContractService } from './contract/contract.service.ts';

@Module({
  imports: [PlatformModule],
  controllers: [ContractController],
  providers: [ContractService],
})
export class BillingModule {}
