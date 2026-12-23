import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CompanyProfileUncheckedCreateInput } from '../src/generated/prisma/models.ts';
import { AuditService } from '../src/modules/platform/index.ts';
import { Person } from './person.ts';
import { startTestApp, type TestApp } from './test-app.ts';

const ME = {
  validFrom: '2025-01-01',
  legalNature: '213-5',
  framework: 'ME',
  size: 'ME',
  taxRegime: 'SIMPLES_NACIONAL',
};

let test: TestApp;

beforeAll(async () => {
  test = await startTestApp();
});
afterAll(() => test.app.close());

interface Owner {
  person: Person;
  companyId: string;
  tenantId: string;
}

async function owner(): Promise<Owner> {
  const person = await new Person(test).join();
  return { person, ...(await person.registerCompany()) };
}

const change = ({ person, companyId }: Owner, body: object = ME) =>
  person.http.post(`/v1/companies/${companyId}/profiles`).send(body);

const history = async ({ person, companyId }: Owner) =>
  (await person.http.get(`/v1/companies/${companyId}/profiles`).expect(200)).body as {
    framework: string;
    validFrom: string;
    validTo: string | null;
  }[];

const periods = async (target: Owner) =>
  (await history(target)).map((row) => [row.framework, row.validFrom, row.validTo]);

describe('mudança de perfil', () => {
  it('de MEI para ME preserva o histórico, a empresa e o tenant', async () => {
    const target = await owner();
    const [before] = await history(target);
    const { body } = await change(target).expect(201);
    expect(body).toEqual([
      expect.objectContaining({ framework: 'ME', taxMethod: null, validTo: null }),
      { ...before, validTo: '2025-01-01' },
    ]);
    const companies = await target.person.http.get('/v1/companies').expect(200);
    expect(companies.body).toHaveLength(1);
    expect(companies.body[0]).toMatchObject({
      id: target.companyId,
      currentProfile: { framework: 'ME', validFrom: '2025-01-01' },
    });
  });

  it('uma mudança futura não altera o perfil de hoje', async () => {
    const target = await owner();
    await change(target, { ...ME, validFrom: '2999-01-01' }).expect(201);
    const { body } = await target.person.http.get('/v1/companies').expect(200);
    expect(body[0].currentProfile).toMatchObject({ framework: 'MEI', validTo: '2999-01-01' });
  });

  it('campos são independentes: muda o regime sem mudar enquadramento, porte ou natureza', async () => {
    const target = await owner();
    await change(target).expect(201);
    await change(target, { ...ME, validFrom: '2026-01-01', taxRegime: 'LUCRO_PRESUMIDO' }).expect(
      201,
    );
    const [current] = await history(target);
    expect(current).toMatchObject({
      framework: 'ME',
      size: 'ME',
      legalNature: { code: '2135' },
      taxRegime: 'LUCRO_PRESUMIDO',
    });
  });

  it.each(['2024-03-15', '2024-01-01'])(
    'recusa início em %s, antes ou no dia do atual',
    async (validFrom) => {
      const target = await owner();
      const { body } = await change(target, { ...ME, validFrom }).expect(409);
      expect(body.message).toContain('15/03/2024');
      expect(await periods(target)).toEqual([['MEI', '2024-03-15', null]]);
    },
  );

  it('mudanças simultâneas não duplicam nem deixam o histórico incoerente', async () => {
    const target = await owner();
    const responses = await Promise.all(Array.from({ length: 4 }, () => change(target)));
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409, 409, 409]);
    expect(await periods(target)).toEqual([
      ['ME', '2025-01-01', null],
      ['MEI', '2024-03-15', '2025-01-01'],
    ]);
  });

  it.each([
    ['MEI com regime incompatível', { framework: 'MEI', taxRegime: 'LUCRO_REAL' }],
    ['MEI como sociedade limitada', { framework: 'MEI', legalNature: '206-2' }],
    ['natureza fora do catálogo', { legalNature: '999-9' }],
    ['enquadramento desconhecido', { framework: 'GRANDE' }],
    ['data inválida', { validFrom: '01/01/2025' }],
  ])('recusa %s', async (_name, data) => {
    const target = await owner();
    await change(target, { ...ME, ...data }).expect(400);
    expect(await history(target)).toHaveLength(1);
  });
});

describe('atomicidade', () => {
  it('sem o registro de auditoria, o perfil em aberto não é encerrado', async () => {
    const target = await owner();
    const before = await periods(target);
    const audit = test.app.get(AuditService, { strict: false });
    const record = vi.spyOn(audit, 'record').mockRejectedValueOnce(new Error('falha simulada'));
    await change(target).expect(500);
    expect(record).toHaveBeenCalledOnce();
    record.mockRestore();
    expect(await periods(target)).toEqual(before);
    await change(target).expect(201);
  });
});

describe('acesso', () => {
  it('só o dono muda o perfil', async () => {
    const target = await owner();
    const member = await new Person(test).join();
    await member.ownTenant('MEMBER', target.tenantId);
    const guest = { ...target, person: member };
    expect(await history(guest)).toHaveLength(1);
    await change(guest).expect(403);
  });

  it('empresa de outro tenant responde como inexistente', async () => {
    const [victim, attacker] = [await owner(), await owner()];
    const attack = { ...victim, person: attacker.person };
    await change(attack).expect(404);
    await attacker.person.http.get(`/v1/companies/${victim.companyId}/profiles`).expect(404);
    await attacker.person.http.get(`/v1/companies/${randomUUID()}/profiles`).expect(404);
    expect(await history(victim)).toHaveLength(1);
  });
});

describe('garantias do banco', () => {
  async function insert(target: Owner, data: Partial<CompanyProfileUncheckedCreateInput>) {
    const createdBy = await target.person.userId();
    return test.database.withTenant(target.tenantId, (tx) =>
      tx.companyProfile.create({
        data: {
          tenantId: target.tenantId,
          id: randomUUID(),
          companyId: target.companyId,
          validFrom: new Date('2020-01-01'),
          validTo: new Date('2021-01-01'),
          legalNatureCode: '2135',
          framework: 'ME',
          size: 'ME',
          taxRegime: 'SIMPLES_NACIONAL',
          createdBy,
          ...data,
        },
      }),
    );
  }

  it('recusa vigências sobrepostas e aceita períodos vizinhos', async () => {
    const target = await owner();
    await expect(insert(target, { validTo: new Date('2024-03-16') })).rejects.toThrow(/no_overlap/);
    await expect(insert(target, { validTo: null })).rejects.toThrow(/no_overlap/);
    await insert(target, { validTo: new Date('2024-03-15') });
  });

  it('recusa período invertido', async () => {
    const target = await owner();
    await expect(insert(target, { validTo: new Date('2019-01-01') })).rejects.toThrow();
  });

  it('recusa MEI incoerente e SIMEI sem MEI', async () => {
    const target = await owner();
    await expect(
      insert(target, { framework: 'MEI', taxMethod: 'SIMEI', taxRegime: 'LUCRO_REAL' }),
    ).rejects.toThrow(/company_profile_mei/);
    await expect(insert(target, { framework: 'MEI' })).rejects.toThrow(/company_profile_mei/);
    await expect(insert(target, { taxMethod: 'SIMEI' })).rejects.toThrow(/company_profile_mei/);
  });

  it('não permite reescrever nem apagar o histórico', async () => {
    const target = await owner();
    await change(target).expect(201);
    const { tenantId } = target;
    const run = (sql: string) =>
      test.database.withTenant(tenantId, (tx) => tx.$executeRawUnsafe(sql));
    await expect(run(`UPDATE company_profile SET framework = 'EPP'`)).rejects.toThrow(/permission/);
    await expect(run('DELETE FROM company_profile')).rejects.toThrow(/permission/);
    // Períodos encerrados ficam fora do alcance da política de alteração.
    expect(
      await run(`UPDATE company_profile SET valid_to = '2024-06-01' WHERE valid_to IS NOT NULL`),
    ).toBe(0);
  });
});
