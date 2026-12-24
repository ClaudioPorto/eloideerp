import { afterEach, expect, it, vi } from 'vitest';
import { keepAliveUntil } from './keep-alive.ts';

const VERCEL_CONTEXT = Symbol.for('@vercel/request-context');

afterEach(() => {
  Reflect.deleteProperty(globalThis, VERCEL_CONTEXT);
});

it('na Vercel, pede para esperar a tarefa', () => {
  const waitUntil = vi.fn();
  Object.assign(globalThis, { [VERCEL_CONTEXT]: { get: () => ({ waitUntil }) } });
  const task = Promise.resolve();
  keepAliveUntil(task);
  expect(waitUntil).toHaveBeenCalledExactlyOnceWith(task);
});

it('fora da Vercel, não faz nada', () => {
  expect(() => keepAliveUntil(Promise.resolve())).not.toThrow();
});
