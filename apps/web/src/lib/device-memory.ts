import { useSyncExternalStore } from 'react';

/**
 * O que o site lembra neste navegador. `email`: o da última entrada, se a pessoa quis.
 * `biometria`: `ativa` ou `recusada`, se ela já respondeu à oferta. A senha nunca é guardada aqui:
 * quem faz isso é o próprio navegador.
 */
type Key = 'email' | 'biometria';

const listeners = new Set<() => void>();

function recall(key: Key): string | null {
  try {
    return localStorage.getItem(`eloide.${key}`);
  } catch {
    // O navegador pode bloquear o armazenamento. O site funciona sem lembrar.
    return null;
  }
}

export function remember(key: Key, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(`eloide.${key}`);
    else localStorage.setItem(`eloide.${key}`, value);
  } catch {
    return;
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** `null` se nada foi lembrado e enquanto a página é montada no servidor. */
export const useRemembered = (key: Key) =>
  useSyncExternalStore(
    subscribe,
    () => recall(key),
    () => null,
  );
