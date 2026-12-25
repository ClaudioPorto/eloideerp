export interface HealthCheckOptions {
  /** Tentativas antes de considerar que falhou, para uma oscilação não virar alerta. */
  attempts?: number;
  delayMs?: number;
}

interface ServerErrors {
  count: number;
  latest: { occurredAt: string; method: string; route: string | null; requestId: string }[];
}

/** Devolve o problema encontrado, ou `undefined` se está tudo certo. */
type Check = (origin: string) => Promise<string | undefined>;

/** A primeira resposta depois de um tempo parado demora mais. */
const get = (url: string) => fetch(url, { signal: AbortSignal.timeout(20_000) });

const page =
  (path: string): Check =>
  async (origin) => {
    const response = await get(origin + path);
    if (!response.ok) return `respondeu ${response.status}`;
    return (await response.text()).includes('EloideERP') ? undefined : 'mostrou outra página';
  };

/** Pelo endereço do site, como faz quem usa: confere também a ligação entre a web e a API. */
const CHECKS: Record<string, Check> = {
  'Página inicial': page('/'),
  'Página de entrada': page('/entrar'),
  'API e banco': async (origin) => {
    const response = await get(`${origin}/api/v1/health/ready`);
    if (response.ok) return undefined;
    const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
    const reason = typeof body?.message === 'string' ? `: ${body.message}` : '';
    return `respondeu ${response.status}${reason}`;
  },
  'Erros na última hora': async (origin) => {
    const response = await get(`${origin}/api/v1/health/errors`);
    if (!response.ok) return `a consulta respondeu ${response.status}`;
    const { count, latest } = (await response.json()) as ServerErrors;
    if (!count) return undefined;
    const lines = latest.map(
      ({ occurredAt, method, route, requestId }) =>
        `  - ${occurredAt} ${method} ${route ?? 'rota desconhecida'} (${requestId})`,
    );
    return [`${count}. Os mais recentes:`, ...lines].join('\n');
  },
};

async function run(check: Check, origin: string, options: HealthCheckOptions) {
  const { attempts = 3, delayMs = 10_000 } = options;
  for (let attempt = 1; ; attempt += 1) {
    const problem = await check(origin).catch((error: Error) => `não respondeu (${error.name})`);
    if (!problem || attempt >= attempts) return problem;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}

/** Confere o ambiente hospedado sem entrar em nenhuma conta. Uma linha por problema. */
export async function findProblems(
  origin: string,
  options: HealthCheckOptions = {},
): Promise<string[]> {
  const results = await Promise.all(
    Object.entries(CHECKS).map(async ([name, check]) => {
      const problem = await run(check, origin, options);
      return problem && `- **${name}:** ${problem}`;
    }),
  );
  return results.filter((line) => line !== undefined);
}
