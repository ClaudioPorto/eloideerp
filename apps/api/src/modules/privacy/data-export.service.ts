import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.ts';
import { DatabaseService, type TenantTransaction } from '../../shared/database/database.service.ts';
import { IdentityProvider } from '../identity/index.ts';
import { AuditService, MembershipsService } from '../platform/index.ts';
import { EXPORTED_TABLES } from './exported-tables.ts';

@Injectable()
export class DataExportService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(IdentityProvider) private readonly identity: IdentityProvider,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /**
   * Documento JSON com os dados da pessoa e de cada cliente de que ela é dona. O texto vem pronto
   * do banco: convertido para `number` no caminho, um valor em dinheiro poderia mudar.
   */
  async export(userId: string): Promise<string> {
    const person = await this.identity.personalData(userId);
    const memberships = await this.memberships.listForUser(userId);
    const customers: string[] = [];
    for (const { tenantId, role } of memberships) {
      // Quem só participa recebe o que é dele: os dados da empresa são do dono.
      if (role !== 'OWNER') continue;
      const content = await this.database.withTenant(tenantId, async (tx) => {
        // Antes da leitura, para que a cópia inclua o registro dela mesma.
        await this.audit.record(tx, {
          tenantId,
          userId,
          action: 'DATA_EXPORTED',
          subjectId: tenantId,
        });
        return readTenant(tx, tenantId);
      });
      customers.push(content);
    }
    return (
      `{"generatedAt":${JSON.stringify(new Date())},` +
      `"account":${JSON.stringify({ ...person, memberships })},` +
      `"customers":[${customers.join(',')}]}`
    );
  }
}

/** Uma consulta só: todas as tabelas são lidas no mesmo instante. */
async function readTenant(tx: TenantTransaction, tenantId: string): Promise<string> {
  const tables = Object.entries(EXPORTED_TABLES).map(([table, description]) => {
    const key = Prisma.raw(table === 'tenant' ? 'id' : 'tenant_id');
    return Prisma.sql`(${table}::text, json_build_object(
      'description', ${description}::text,
      'rows', (SELECT coalesce(json_agg(t), '[]') FROM ${Prisma.raw(`"${table}"`)} t WHERE t.${key} = ${tenantId}::uuid)
    ))`;
  });
  const [result] = await tx.$queryRaw<{ content: string }[]>(
    // Uma linha por tabela: uma função do PostgreSQL recebe no máximo 100 argumentos.
    Prisma.sql`SELECT json_object_agg(name, content)::text AS content
      FROM (VALUES ${Prisma.join(tables)}) AS exported (name, content)`,
  );
  return result!.content;
}
