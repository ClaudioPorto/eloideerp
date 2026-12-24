import { describe, expect, it } from 'vitest';
import { parseConfig } from './config.ts';

const valid = {
  WEB_ORIGIN: 'http://localhost:3000/',
  DATABASE_URL: 'postgresql://user:segredo@localhost:5432/eloide',
  AUTH_SECRET: 'x'.repeat(32),
};

describe('parseConfig', () => {
  it('aplica os padrões e normaliza a origem', () => {
    expect(parseConfig({ ...valid, SMTP_URL: '' })).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3001,
      WEB_ORIGIN: 'http://localhost:3000',
      TRUST_PROXY: 'loopback',
    });
  });

  it('aceita a quantidade de proxies como número', () => {
    expect(parseConfig({ ...valid, TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1);
  });

  it('informa todas as variáveis inválidas sem revelar valores', () => {
    const act = () => parseConfig({ DATABASE_URL: 'mysql://user:segredo@host/db' });
    expect(act).toThrow(/WEB_ORIGIN.*DATABASE_URL.*AUTH_SECRET/);
    expect(act).not.toThrow(/segredo/);
  });

  it('em produção exige HTTPS, segredo próprio e envio de e-mail', () => {
    const production = {
      ...valid,
      NODE_ENV: 'production',
      AUTH_SECRET: 'somente-desenvolvimento-local-nao-use-em-producao',
    };
    expect(() => parseConfig(production)).toThrow(/WEB_ORIGIN, AUTH_SECRET, SMTP_URL/);
    expect(() =>
      parseConfig({
        ...production,
        WEB_ORIGIN: 'https://app.example',
        AUTH_SECRET: valid.AUTH_SECRET,
        SMTP_URL: 'smtps://smtp.example',
      }),
    ).not.toThrow();
  });
});
