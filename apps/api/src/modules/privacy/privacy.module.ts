import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.ts';
import { PlatformModule } from '../platform/index.ts';
import { DataExportController } from './data-export.controller.ts';
import { DataExportService } from './data-export.service.ts';
import { DeletionRequestController } from './deletion-request.controller.ts';
import { DeletionRequestService } from './deletion-request.service.ts';

@Module({
  imports: [IdentityModule, PlatformModule],
  controllers: [DataExportController, DeletionRequestController],
  providers: [DataExportService, DeletionRequestService],
})
export class PrivacyModule {}
