import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { APP_CONFIG, type AppConfig } from '../../../shared/config/config.ts';

const TIMEOUT_MS = 6_000;

/** O código vem como número, sem o zero à esquerda. Sem atividade secundária, vem 0. */
const code = z
  .union([z.number(), z.string()])
  .transform((value) => String(value).replace(/\D/g, '').padStart(7, '0'));

const answerSchema = z.object({
  cnae_fiscal: code,
  cnaes_secundarios: z.array(z.object({ codigo: code })).nullish(),
});

/** `codes`: a principal em primeiro. Pode ter código fora do catálogo. */
export type RegistryAnswer =
  { status: 'found'; codes: string[] } | { status: 'not-found' | 'unavailable' };

/**
 * O que é lido da resposta. A Vercel compila a API com outros tipos globais, em que `Response` vem
 * vazio, e recusa a publicação de quem depende deles.
 */
interface Reply {
  status: number;
  ok: boolean;
  json: () => Promise<unknown>;
}

/** Atividades de um CNPJ no cadastro da Receita Federal. */
export abstract class CnpjRegistry {
  abstract activitiesOf(cnpj: string): Promise<RegistryAnswer>;
}

/**
 * Consulta pública e gratuita (Minha Receita), que copia os dados abertos da Receita Federal. A
 * BrasilAPI usa a mesma fonte, mas recusa chamadas de servidores. A resposta traz
 * sócios, endereço e telefone: só os códigos das atividades são lidos, e o resto é descartado.
 */
@Injectable()
export class PublicCnpjRegistry extends CnpjRegistry {
  readonly #logger = new Logger('CnpjRegistry');

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    super();
  }

  async activitiesOf(cnpj: string): Promise<RegistryAnswer> {
    const url = this.config.CNPJ_LOOKUP_URL;
    if (url === 'off') return { status: 'unavailable' };
    try {
      const response = (await fetch(`${url}/${cnpj}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })) as unknown as Reply;
      // 400: o serviço não aceita este CNPJ. Para a pessoa, é o mesmo que não achar.
      if (response.status === 404 || response.status === 400) return { status: 'not-found' };
      if (!response.ok) return this.#unavailable(`HTTP ${response.status}`);
      const answer = answerSchema.safeParse(await response.json());
      if (!answer.success) return this.#unavailable('resposta fora do formato');
      const { cnae_fiscal: main, cnaes_secundarios: others } = answer.data;
      return {
        status: 'found',
        codes: [...new Set([main, ...(others ?? []).map(({ codigo }) => codigo)])],
      };
    } catch (error) {
      return this.#unavailable(error instanceof Error ? error.name : 'erro');
    }
  }

  /** O log não leva o CNPJ. */
  #unavailable(reason: string): RegistryAnswer {
    this.#logger.warn(`Consulta de CNPJ indisponível: ${reason}`);
    return { status: 'unavailable' };
  }
}
