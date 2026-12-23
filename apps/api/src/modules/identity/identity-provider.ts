import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';

export interface Identity {
  sessionId: string;
  userId: string;
  name: string;
  email: string;
  /** Tenant escolhido na sessão. É só uma preferência: o vínculo precisa ser conferido. */
  activeTenantId: string | null;
}

/** Contrato de identidade. O restante do código não conhece a biblioteca usada (ADR-0005). */
export abstract class IdentityProvider {
  /** Lê a sessão no banco a cada chamada, para que a revogação valha imediatamente. */
  abstract authenticate(headers: IncomingHttpHeaders): Promise<Identity | null>;

  /** Quem chama deve ter conferido o vínculo do usuário com o tenant. */
  abstract setActiveTenant(sessionId: string, tenantId: string): Promise<void>;

  /** Atende as rotas de cadastro, entrada, saída e recuperação de senha. */
  abstract handle(request: IncomingMessage, response: ServerResponse): Promise<void>;
}
