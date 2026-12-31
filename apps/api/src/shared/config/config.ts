import { z } from 'zod';

/** Valor publicado no .env.example. Serve só para desenvolvimento. */
const EXAMPLE_AUTH_SECRET = 'somente-desenvolvimento-local-nao-use-em-producao';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(0).max(65535).default(3001),
    WEB_ORIGIN: z.url({ protocol: /^https?$/ }).transform((value) => new URL(value).origin),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    /** Conexões simultâneas de cada processo. Na Vercel há vários; use um valor baixo. */
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    /** Assina cookies e links de confirmação. Trocar o valor encerra todas as sessões. */
    AUTH_SECRET: z.string().min(32),
    /** Sem valor, as mensagens aparecem no log. Obrigatória em produção. */
    SMTP_URL: z.url({ protocol: /^smtps?$/ }).optional(),
    MAIL_FROM: z.string().min(3).default('EloideERP <nao-responda@localhost>'),
    /**
     * Serviço público que diz as atividades de um CNPJ. `off` desliga: a pessoa escolhe na lista.
     */
    CNPJ_LOOKUP_URL: z
      .union([z.literal('off'), z.url({ protocol: /^https?$/ })])
      .default('https://minhareceita.org'),
    /**
     * Chave secreta e segredo dos avisos do Stripe. Só com as duas a cobrança fica ligada; sem elas,
     * o resto do sistema funciona.
     */
    STRIPE_SECRET_KEY: z.string().startsWith('sk_').or(z.string().startsWith('rk_')).optional(),
    STRIPE_WEBHOOK_SECRET: z.string().startsWith('whsec_').optional(),
    /** Um Stripe de mentira, só para testes. */
    STRIPE_API_URL: z.url({ protocol: /^http$/, hostname: /^localhost$/ }).optional(),
    /**
     * Proxies que podem informar o IP do cliente, no formato do Express. Um número é a quantidade
     * de proxies na frente da API; na Vercel, 1.
     */
    TRUST_PROXY: z
      .string()
      .min(1)
      .default('loopback')
      .transform((value) => (/^\d+$/.test(value) ? Number(value) : value)),
  })
  .superRefine((config, context) => {
    if (config.NODE_ENV !== 'production') return;
    const reject = (name: string) =>
      context.addIssue({ code: 'custom', path: [name], message: 'Inválida em produção' });
    if (!config.WEB_ORIGIN.startsWith('https:')) reject('WEB_ORIGIN');
    if (config.AUTH_SECRET === EXAMPLE_AUTH_SECRET) reject('AUTH_SECRET');
    if (!config.SMTP_URL) reject('SMTP_URL');
    if (config.STRIPE_API_URL) reject('STRIPE_API_URL');
  });

export type AppConfig = z.infer<typeof schema>;

/** Token de injeção da configuração validada. */
export const APP_CONFIG = Symbol('APP_CONFIG');

/** Valida o ambiente. O erro cita só o nome das variáveis, nunca os valores. */
export function parseConfig(env: Record<string, string | undefined>): AppConfig {
  // No .env, `NOME=` significa "sem valor".
  const filled = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const result = schema.safeParse(filled);
  if (result.success) return result.data;
  const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
  throw new Error(`Variáveis de ambiente ausentes ou inválidas: ${names.join(', ')}`);
}
