import { afterEach, expect, it, vi } from 'vitest';
import { apkUrl, formatMegabytes, latestAppRelease } from './app-release';

const answer = (status: number, body?: unknown) =>
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json(body ?? {}, { status })));

const release = (asset: string) => ({
  name: 'App 0.1.0 (72)',
  published_at: '2026-12-25T20:00:00Z',
  assets: [{ name: asset, size: 55_400_000 }],
});

afterEach(() => vi.unstubAllGlobals());

it('lê a versão, a data e o tamanho do APK', async () => {
  answer(200, release('eloideerp.apk'));
  expect(await latestAppRelease('eloideerp.apk')).toEqual({
    name: 'App 0.1.0 (72)',
    publishedAt: new Date('2026-12-25T20:00:00Z'),
    bytes: 55_400_000,
  });
});

it('diz que não há versão quando falta a release ou o APK', async () => {
  answer(404);
  expect(await latestAppRelease('eloideerp.apk')).toBe('none');
  answer(200, release('omotora.apk'));
  expect(await latestAppRelease('eloideerp.apk')).toBe('none');
});

it('cada app tem o seu arquivo', async () => {
  answer(200, release('omotora.apk'));
  expect(await latestAppRelease('omotora.apk')).toMatchObject({ bytes: 55_400_000 });
  expect(apkUrl('omotora.apk')).toMatch(/\/latest\/download\/omotora\.apk$/);
});

it('não confunde falha do GitHub com falta de versão', async () => {
  answer(403);
  expect(await latestAppRelease('eloideerp.apk')).toBe('unknown');
  vi.stubGlobal('fetch', () => Promise.reject(new Error('sem rede')));
  expect(await latestAppRelease('eloideerp.apk')).toBe('unknown');
});

it('mostra o tamanho em megabytes', () => {
  expect(formatMegabytes(55_400_000)).toBe('55 MB');
});
