import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { APP_CONFIG, type AppConfig } from '../../../shared/config/config.ts';
import { type RegisteredCompany, registeredCompany } from './registered-company.ts';

const TIMEOUT_MS = 6_000;

/** O código vem como número, sem o zero à esquerda. Sem atividade secundária, vem 0. */
const code = z
  .union([z.number(), z.string()])
  .transform((value) => String(value).replace(/\D/g, '').padStart(7, '0'));

const answerSchema = z.object({
  cnae_fiscal: code,
  cnaes_secundarios: z.array(z.object({ codigo: code })).nullish(),
  // Só ajudam a preencher o cadastro: se mudarem de formato, as atividades continuam valendo.
  razao_social: z.string().nullish().catch(null),
  nome_fantasia: z.string().nullish().catch(null),
  opcao_pelo_mei: z.boolean().nullish().catch(null),
  data_opcao_pelo_mei: z.string().nullish().catch(null),
});

/** `codes`: a principal em primeiro. Pode ter código fora do catálogo. */
export type RegistryAnswer =
  | { status: 'found'; codes: string[]; company: RegisteredCompany }
  | { status: 'not-found' | 'unavailable' };

/**
 * O que é lido da resposta. A Vercel compila a API com outros tipos globais, em que `Response` vem
 * vazio, e recusa a publicação de quem depende deles.
 */
interface Reply {
  status: number;
  ok: boolean;
  json: () => Promise<unknown>;
}

/** O que o cadastro da Receita Federal diz de um CNPJ. */
export abstract class CnpjRegistry {
  abstract find(cnpj: string): Promise<RegistryAnswer>;
}

/**
 * Consulta pública e gratuita (Minha Receita), que copia os dados abertos da Receita Federal. A
 * BrasilAPI usa a mesma fonte, mas recusa chamadas de servidores. A resposta traz
 * sócios, endereço e telefone: só as atividades, os nomes da empresa e a opção pelo MEI são lidos, e
 * o resto é descartado.
 */
@Injectable()
export class PublicCnpjRegistry extends CnpjRegistry {
  readonly #logger = new Logger('CnpjRegistry');

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    super();
  }

  async find(cnpj: string): Promise<RegistryAnswer> {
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
      const { cnae_fiscal: main, cnaes_secundarios: others, ...company } = answer.data;
      return {
        status: 'found',
        codes: [...new Set([main, ...(others ?? []).map(({ codigo }) => codigo)])],
        company: registeredCompany(company),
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
