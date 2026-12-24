CREATE TYPE "revenue_activity" AS ENUM ('COMMERCE', 'INDUSTRY', 'SERVICE', 'NOT_GROSS_REVENUE');

CREATE TABLE "revenue_classification" (
  "tenant_id" UUID NOT NULL,
  "category_id" UUID NOT NULL,
  "from_year" SMALLINT NOT NULL,
  "company_id" UUID NOT NULL,
  "kind" "financial_category_kind" NOT NULL DEFAULT 'INCOME',
  "activity" "revenue_activity" NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "revenue_classification_pkey" PRIMARY KEY ("tenant_id","category_id","from_year")
);

CREATE INDEX "revenue_classification_tenant_id_company_id_idx" ON "revenue_classification"("tenant_id", "company_id");

-- O tipo faz parte da referência: só uma categoria de receita pode ser classificada.
ALTER TABLE "revenue_classification" ADD CONSTRAINT "revenue_classification_category_fkey" FOREIGN KEY ("tenant_id", "company_id", "category_id", "kind") REFERENCES "financial_category"("tenant_id", "company_id", "id", "kind") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "revenue_classification" ADD CONSTRAINT "revenue_classification_income" CHECK ("kind" = 'INCOME');
ALTER TABLE "revenue_classification" ADD CONSTRAINT "revenue_classification_from_year" CHECK ("from_year" BETWEEN 2000 AND 2099);

ALTER TABLE "revenue_classification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "revenue_classification" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "revenue_classification"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Corrigir a classificação de um ano muda só a atividade.
GRANT SELECT, INSERT, UPDATE ("activity") ON "revenue_classification" TO eloide_app;

-- Tenants que já existem recebem o recurso, como os novos. A RLS também vale para o dono da tabela;
-- ela é suspensa só para ele, só nestas linhas e dentro desta transação.
ALTER TABLE "tenant" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "tenant_capability" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "tenant_entitlement" NO FORCE ROW LEVEL SECURITY;
INSERT INTO "tenant_capability" ("tenant_id", "capability") SELECT "id", 'FISCAL' FROM "tenant";
INSERT INTO "tenant_entitlement" ("tenant_id", "id", "capability")
  SELECT "id", gen_random_uuid(), 'FISCAL' FROM "tenant";
ALTER TABLE "tenant" FORCE ROW LEVEL SECURITY;
ALTER TABLE "tenant_capability" FORCE ROW LEVEL SECURITY;
ALTER TABLE "tenant_entitlement" FORCE ROW LEVEL SECURITY;
