import { Controller, Get, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Access } from '../../shared/http/access.ts';
import { CLIENT_IP_HEADER } from './better-auth.provider.ts';
import { IdentityProvider } from './identity-provider.ts';

/**
 * Rotas de identidade publicadas. A lista é fechada: o que a biblioteca oferece além disso,
 * inclusive em versões futuras, só fica acessível se for incluído aqui.
 */
@Access('public')
@ApiExcludeController()
@Controller('auth')
export class IdentityController {
  constructor(@Inject(IdentityProvider) private readonly identity: IdentityProvider) {}

  @Get([
    'verify-email',
    'passkey/generate-register-options',
    'passkey/generate-authenticate-options',
    'passkey/list-user-passkeys',
  ])
  get(@Req() request: Request, @Res() response: Response): Promise<void> {
    return this.#forward(request, response);
  }

  @Post([
    'sign-up/email',
    'sign-in/email',
    'sign-out',
    'send-verification-email',
    'request-password-reset',
    'reset-password',
    'revoke-sessions',
    'passkey/verify-registration',
    'passkey/verify-authentication',
    'passkey/delete-passkey',
  ])
  post(@Req() request: Request, @Res() response: Response): Promise<void> {
    return this.#forward(request, response);
  }

  #forward(request: Request, response: Response): Promise<void> {
    // `request.ip` só considera X-Forwarded-For vindo de TRUST_PROXY.
    request.headers[CLIENT_IP_HEADER] = request.ip ?? '';
    return this.identity.handle(request, response);
  }
}
