CREATE TYPE "financial_account_kind" AS ENUM ('CASH', 'CHECKING', 'SAVINGS', 'OTHER');

CREATE TYPE "financial_category_kind" AS ENUM ('INCOME', 'EXPENSE');

CREATE TABLE "financial_account" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "kind" "financial_account_kind" NOT NULL,
  "opening_balance" DECIMAL(15,2) NOT NULL,
  "opening_date" DATE NOT NULL,
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "financial_account_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE TABLE "financial_category" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "kind" "financial_category_kind" NOT NULL,
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "financial_category_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE INDEX "financial_account_tenant_id_company_id_idx" ON "financial_account"("tenant_id", "company_id");

ALTER TABLE "financial_account" ADD CONSTRAINT "financial_account_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_account" ADD CONSTRAINT "financial_account_name" CHECK ("name" <> '' AND "name" = btrim("name"));

-- O nome não se repete entre os ativos. Arquivar libera o nome.
CREATE UNIQUE INDEX "financial_account_active_name" ON "financial_account"("tenant_id", "company_id", lower("name"))
  WHERE "archived_at" IS NULL;

ALTER TABLE "financial_account" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "financial_account" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "financial_account"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

CREATE INDEX "financial_category_tenant_id_company_id_idx" ON "financial_category"("tenant_id", "company_id");

ALTER TABLE "financial_category" ADD CONSTRAINT "financial_category_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_category" ADD CONSTRAINT "financial_category_name" CHECK ("name" <> '' AND "name" = btrim("name"));

-- O nome não se repete entre os ativos. Arquivar libera o nome.
CREATE UNIQUE INDEX "financial_category_active_name" ON "financial_category"("tenant_id", "company_id", "kind", lower("name"))
  WHERE "archived_at" IS NULL;

ALTER TABLE "financial_category" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "financial_category" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "financial_category"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Só o nome e o arquivamento mudam. Sem DELETE: contas e categorias usadas não podem sumir.
GRANT SELECT, INSERT, UPDATE ("name", "archived_at")
  ON "financial_account", "financial_category" TO eloide_app;

-- Tenants que já existem recebem o recurso, como os novos. A RLS também vale para o dono da tabela;
-- ela é suspensa só para ele, só nestas linhas e dentro desta transação.
ALTER TABLE "tenant" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "tenant_capability" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "tenant_entitlement" NO FORCE ROW LEVEL SECURITY;
INSERT INTO "tenant_capability" ("tenant_id", "capability") SELECT "id", 'FINANCIAL' FROM "tenant";
INSERT INTO "tenant_entitlement" ("tenant_id", "id", "capability")
  SELECT "id", gen_random_uuid(), 'FINANCIAL' FROM "tenant";
ALTER TABLE "tenant" FORCE ROW LEVEL SECURITY;
ALTER TABLE "tenant_capability" FORCE ROW LEVEL SECURITY;
ALTER TABLE "tenant_entitlement" FORCE ROW LEVEL SECURITY;
