export type ActionResult = { ok: true } | { ok: false; message: string };

export interface ApiError {
  code?: string;
  message?: unknown;
}

/** Chama a API pelo navegador. `toMessage` traduz o erro para o usuário. */
export async function callApi(
  path: string,
  init: RequestInit,
  toMessage: (status: number, error: ApiError) => string,
): Promise<ActionResult> {
  try {
    const response = await fetch(`/api/v1/${path}`, init);
    if (response.ok) return { ok: true };
    const error = (await response.json().catch(() => null)) as ApiError | null;
    return { ok: false, message: toMessage(response.status, error ?? {}) };
  } catch {
    return { ok: false, message: 'Sem conexão com o servidor. Verifique a internet.' };
  }
}

export function jsonPost(data: object): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  };
}
