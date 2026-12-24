import { X509Certificate } from 'node:crypto';
import { expect, it } from 'vitest';
import { databaseConnection } from './connection.ts';
import { SUPABASE_CA } from './supabase-ca.ts';

it('não cifra a conexão com o banco da própria máquina', () => {
  expect(databaseConnection('postgresql://u:s@localhost:5432/eloide').ssl).toBe(false);
});

it('fora da máquina confere o servidor, mesmo que o endereço peça o contrário', () => {
  const { connectionString, ssl } = databaseConnection(
    'postgresql://u:s@banco.exemplo.com/eloide?sslmode=no-verify&application_name=api',
  );
  expect(ssl).toEqual({ rejectUnauthorized: true });
  expect(connectionString).toBe('postgresql://u:s@banco.exemplo.com/eloide?application_name=api');
});

it('usa o certificado do Supabase só nos endereços dele', () => {
  const host = 'aws-0-sa-east-1.pooler.supabase.com';
  expect(databaseConnection(`postgresql://u:s@${host}:6543/postgres`).ssl).toEqual({
    rejectUnauthorized: true,
    ca: SUPABASE_CA,
  });
  expect(databaseConnection('postgresql://u:s@supabase.com.exemplo.net/x').ssl).toEqual({
    rejectUnauthorized: true,
  });
  expect(new X509Certificate(SUPABASE_CA).subject).toContain('CN=Supabase Root 2021 CA');
});
