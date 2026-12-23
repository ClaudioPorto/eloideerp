import { Module } from '@nestjs/common';
import { BetterAuthProvider } from './better-auth.provider.ts';
import { IdentityController } from './identity.controller.ts';
import { IdentityProvider } from './identity-provider.ts';

@Module({
  controllers: [IdentityController],
  providers: [{ provide: IdentityProvider, useClass: BetterAuthProvider }],
  exports: [IdentityProvider],
})
export class IdentityModule {}
