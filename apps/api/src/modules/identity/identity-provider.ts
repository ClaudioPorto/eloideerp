import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';

export interface Identity {
  sessionId: string;
  userId: string;
  name: string;
  email: string;
  /** Tenant escolhido na sessão. É só uma preferência: o vínculo precisa ser conferido. */
  activeTenantId: string | null;
}

/** O que a identidade guarda sobre uma pessoa, sem o que serve para entrar na conta. */
export interface PersonalData {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  createdAt: Date;
  updatedAt: Date;
  accounts: { providerId: string; createdAt: Date; updatedAt: Date }[];
  passkeys: { name: string | null; createdAt: Date | null }[];
  sessions: {
    ipAddress: string | null;
    userAgent: string | null;
    createdAt: Date;
    expiresAt: Date;
  }[];
}

/** Contrato de identidade. O restante do código não conhece a biblioteca usada (ADR-0005). */
export abstract class IdentityProvider {
  /** Lê a sessão no banco a cada chamada, para que a revogação valha imediatamente. */
  abstract authenticate(headers: IncomingHttpHeaders): Promise<Identity | null>;

  /** Quem chama deve ter conferido o vínculo do usuário com o tenant. */
  abstract setActiveTenant(sessionId: string, tenantId: string): Promise<void>;

  /** Dados da pessoa, para ela mesma. Senha, tokens e códigos nunca entram. */
  abstract personalData(userId: string): Promise<PersonalData>;

  /** Atende as rotas de cadastro, entrada, saída e recuperação de senha. */
  abstract handle(request: IncomingMessage, response: ServerResponse): Promise<void>;
}
