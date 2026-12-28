ALTER TYPE "audit_action" ADD VALUE 'FINANCIAL_CATEGORY_MOVED';

ALTER TABLE "financial_category" ADD COLUMN "parent_id" UUID;

-- A categoria pai é da mesma empresa e do mesmo tipo. A API impede voltas com mais de uma categoria.
ALTER TABLE "financial_category" ADD CONSTRAINT "financial_category_parent_fkey" FOREIGN KEY ("tenant_id", "company_id", "parent_id", "kind") REFERENCES "financial_category"("tenant_id", "company_id", "id", "kind") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_category" ADD CONSTRAINT "financial_category_parent" CHECK ("parent_id" <> "id");

CREATE INDEX "financial_category_tenant_id_company_id_parent_id_idx" ON "financial_category"("tenant_id", "company_id", "parent_id");

GRANT UPDATE ("parent_id") ON "financial_category" TO eloide_app;
