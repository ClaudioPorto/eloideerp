import { describe, expect, it } from 'vitest';
import { parseConfig } from './config.ts';

const valid = {
  WEB_ORIGIN: 'http://localhost:3000/',
  DATABASE_URL: 'postgresql://user:segredo@localhost:5432/eloide',
};

describe('parseConfig', () => {
  it('aplica os padrões e normaliza a origem', () => {
    expect(parseConfig(valid)).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3001,
      WEB_ORIGIN: 'http://localhost:3000',
    });
  });

  it('informa todas as variáveis inválidas sem revelar valores', () => {
    const act = () => parseConfig({ DATABASE_URL: 'mysql://user:segredo@host/db' });
    expect(act).toThrow(/WEB_ORIGIN.*DATABASE_URL/);
    expect(act).not.toThrow(/segredo/);
  });
});
