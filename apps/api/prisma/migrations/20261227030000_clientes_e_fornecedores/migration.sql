-- Cada cadastro diz se é cliente, fornecedor ou os dois, para as listas ficarem separadas.
ALTER TABLE "contact"
  ADD COLUMN "is_customer" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "is_supplier" BOOLEAN NOT NULL DEFAULT true;

GRANT UPDATE ("is_customer", "is_supplier") ON "contact" TO eloide_app;

-- Quem já foi usado de um jeito só fica só com ele. Quem não tem uso continua nos dois.
-- A leitura alcança as linhas de todos os tenants.
ALTER TABLE "contact" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "financial_entry" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "financial_title" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "recurring_title" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "quote" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "purchase_order" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "product" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "product_supplier" NO FORCE ROW LEVEL SECURITY;

WITH "used" AS (
  SELECT "tenant_id", "contact_id", bool_or("customer") AS "customer", bool_or("supplier") AS "supplier"
  FROM (
    SELECT "tenant_id", "contact_id", "kind"::text = 'INCOME' AS "customer", "kind"::text = 'EXPENSE' AS "supplier" FROM "financial_entry"
    UNION ALL
    SELECT "tenant_id", "contact_id", "kind"::text = 'INCOME', "kind"::text = 'EXPENSE' FROM "financial_title"
    UNION ALL
    SELECT "tenant_id", "contact_id", "kind"::text = 'INCOME', "kind"::text = 'EXPENSE' FROM "recurring_title"
    UNION ALL
    SELECT "tenant_id", "contact_id", true, false FROM "quote"
    UNION ALL
    SELECT "tenant_id", "contact_id", false, true FROM "purchase_order"
    UNION ALL
    SELECT "tenant_id", "supplier_id", false, true FROM "product"
    UNION ALL
    SELECT "tenant_id", "contact_id", false, true FROM "product_supplier"
    UNION ALL
    SELECT "tenant_id", "id", false, true FROM "contact" WHERE "min_order" IS NOT NULL OR "freight" IS NOT NULL
  ) AS "uses"
  WHERE "contact_id" IS NOT NULL
  GROUP BY "tenant_id", "contact_id"
)
UPDATE "contact"
SET "is_customer" = "used"."customer", "is_supplier" = "used"."supplier"
FROM "used"
WHERE "contact"."tenant_id" = "used"."tenant_id" AND "contact"."id" = "used"."contact_id";

ALTER TABLE "contact" FORCE ROW LEVEL SECURITY;
ALTER TABLE "financial_entry" FORCE ROW LEVEL SECURITY;
ALTER TABLE "financial_title" FORCE ROW LEVEL SECURITY;
ALTER TABLE "recurring_title" FORCE ROW LEVEL SECURITY;
ALTER TABLE "quote" FORCE ROW LEVEL SECURITY;
ALTER TABLE "purchase_order" FORCE ROW LEVEL SECURITY;
ALTER TABLE "product" FORCE ROW LEVEL SECURITY;
ALTER TABLE "product_supplier" FORCE ROW LEVEL SECURITY;

ALTER TABLE "contact" ADD CONSTRAINT "contact_role" CHECK ("is_customer" OR "is_supplier");
