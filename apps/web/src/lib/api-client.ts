export type ActionResult = { ok: true } | { ok: false; message: string };

export interface ApiError {
  code?: string;
  message?: unknown;
}

/**
 * Chama a API pelo navegador. `toMessage` traduz o erro para o usuário, e `onOk` usa a resposta
 * quando ela traz algo.
 */
export async function callApi(
  path: string,
  init: RequestInit,
  toMessage: (status: number, error: ApiError) => string,
  onOk?: (response: Response) => Promise<void>,
): Promise<ActionResult> {
  try {
    const response = await fetch(`/api/v1/${path}`, init);
    if (response.ok) {
      await onOk?.(response);
      return { ok: true };
    }
    const error = (await response.json().catch(() => null)) as ApiError | null;
    return { ok: false, message: toMessage(response.status, error ?? {}) };
  } catch {
    return { ok: false, message: 'Sem conexão com o servidor. Verifique a internet.' };
  }
}

/** Usa a mensagem da API, que nestes casos já vem em português, pronta para o usuário. */
export function apiErrorMessage(status: number, { message }: ApiError): string {
  if (status === 401) return 'Sua sessão terminou. Entre de novo para continuar.';
  if ([400, 403, 404, 409].includes(status) && typeof message === 'string') return message;
  return 'Não foi possível concluir. Tente de novo em instantes.';
}

export const jsonPost = (data: object) => json('POST', data);
export const jsonPut = (data: object) => json('PUT', data);
export const jsonPatch = (data: object) => json('PATCH', data);

function json(method: string, data: object): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  };
}
