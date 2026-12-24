import { createHmac, randomUUID } from 'node:crypto';
import type { IdentityClient } from '../../shared/database/database.service.ts';

/** Senhas erradas aceitas por conta, somando todos os IPs. O `window` é em segundos. */
export const ACCOUNT_RULE = { window: 15 * 60, max: 20 };

/**
 * Freia quem tenta adivinhar a senha de uma conta trocando de IP. Vale igual para e-mail sem
 * cadastro, para que o bloqueio não revele quais existem. Entrar ou redefinir a senha zera a conta.
 */
export class SignInLimit {
  constructor(
    private readonly rateLimit: IdentityClient['rateLimit'],
    private readonly secret: string,
  ) {}

  /** Conta a tentativa antes de conferir a senha: tentativas simultâneas não passam do limite. */
  async allow(email: string): Promise<boolean> {
    const key = this.#key(email);
    const now = Date.now();
    const restarted = await this.rateLimit.updateMany({
      where: { key, lastRequest: { lte: now - ACCOUNT_RULE.window * 1000 } },
      data: { count: 1, lastRequest: now },
    });
    if (restarted.count) return true;
    if (await this.#increment(key)) return true;
    const created = await this.rateLimit.createMany({
      data: { id: randomUUID(), key, count: 1, lastRequest: now },
      skipDuplicates: true,
    });
    // Se outra tentativa criou o registro neste meio-tempo, soma nele.
    return created.count > 0 || this.#increment(key);
  }

  async reset(email: string): Promise<void> {
    await this.rateLimit.deleteMany({ where: { key: this.#key(email) } });
  }

  async #increment(key: string): Promise<boolean> {
    const { count } = await this.rateLimit.updateMany({
      where: { key, count: { lt: ACCOUNT_RULE.max } },
      data: { count: { increment: 1 } },
    });
    return count > 0;
  }

  /** O e-mail não fica legível na tabela. */
  #key(email: string): string {
    return `conta|${createHmac('sha256', this.secret).update(email.toLowerCase()).digest('hex')}`;
  }
}
