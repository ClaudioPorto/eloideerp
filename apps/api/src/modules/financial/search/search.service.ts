import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.ts';
import type { FinancialCategoryKind } from '../../../generated/prisma/enums.ts';
import { DatabaseService } from '../../../shared/database/database.service.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { searchWords } from './search-words.ts';

/** Quantos a busca devolve, dos mais novos para os mais antigos. */
const LIMIT = 50;

interface Found {
  id: string;
  type: 'ENTRY' | 'TITLE';
  kind: FinancialCategoryKind;
  description: string;
  amount: Prisma.Decimal;
  date: Date;
  contact: string | null;
  cancelled: boolean;
}

/** Acha entradas, saídas e valores a pagar e a receber de qualquer mês. */
@Injectable()
export class SearchService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
  ) {}

  /**
   * Todas as palavras de `text`, em qualquer ordem, na descrição, no cliente ou fornecedor, na
   * categoria ou no valor. O pagamento de um título não entra, porque o título já aparece.
   */
  search(tenantId: string, companyId: string, text: string) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const scope = (table: string) => {
        const alias = Prisma.raw(table);
        return Prisma.sql`${alias}.tenant_id = ${tenantId}::uuid AND ${alias}.company_id = ${companyId}::uuid`;
      };
      const matches = Prisma.join(
        searchWords(text).map((word) => Prisma.sql`strpos(found.haystack, ${word}) > 0`),
        ' AND ',
      );
      const rows = await tx.$queryRaw<Found[]>`
        SELECT id, type, kind, description, amount, date, contact, cancelled FROM (
          SELECT movement.*, contact.name AS contact,
            translate(
              lower(concat_ws(' ', movement.description, contact.name, category.name,
                replace(movement.amount::text, '.', ','))),
              'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn') AS haystack
          FROM (
            SELECT e.id, 'ENTRY' AS type, e.kind::text, e.description, e.amount,
              e.payment_date AS date, e.contact_id, e.category_id, e.tenant_id, e.created_at,
              EXISTS (
                SELECT 1 FROM financial_entry_reversal r
                WHERE r.tenant_id = e.tenant_id AND r.entry_id = e.id) AS cancelled
            FROM financial_entry e
            WHERE ${scope('e')} AND e.title_id IS NULL
            UNION ALL
            SELECT t.id, 'TITLE', t.kind::text, t.description, t.amount,
              t.due_date, t.contact_id, t.category_id, t.tenant_id, t.created_at,
              EXISTS (
                SELECT 1 FROM financial_title_cancellation c
                WHERE c.tenant_id = t.tenant_id AND c.title_id = t.id)
            FROM financial_title t
            WHERE ${scope('t')}
          ) AS movement
          JOIN financial_category category
            ON category.tenant_id = movement.tenant_id AND category.id = movement.category_id
          LEFT JOIN person AS contact
            ON contact.tenant_id = movement.tenant_id AND contact.id = movement.contact_id
        ) AS found
        WHERE ${matches}
        ORDER BY date DESC, created_at DESC, id
        LIMIT ${LIMIT}`;
      return rows.map(({ amount, date, ...row }) => ({
        ...row,
        amount: moneyToJson(amount),
        date: fromDbDate(date),
      }));
    });
  }
}
