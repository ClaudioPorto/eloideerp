import { useSyncExternalStore } from 'react';

/**
 * O que o site lembra neste navegador. `email`: o da última entrada, se a pessoa quis.
 * `biometria`: `ativa` ou `recusada`, se ela já respondeu à oferta. A senha nunca é guardada aqui:
 * quem faz isso é o próprio navegador. `cadastro`: o que a pessoa já preencheu de uma empresa que ainda
 * não foi salva.
 */
type Key = 'email' | 'biometria' | 'cadastro';

/** O navegador pode bloquear o armazenamento. Aí, vale só enquanto a página está aberta. */
const memory = new Map<Key, string>();

const listeners = new Set<() => void>();

function recall(key: Key): string | null {
  try {
    return localStorage.getItem(`eloide.${key}`) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

export function remember(key: Key, value: string | null): void {
  memory.delete(key);
  try {
    if (value === null) localStorage.removeItem(`eloide.${key}`);
    else localStorage.setItem(`eloide.${key}`, value);
  } catch {
    if (value !== null) memory.set(key, value);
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
