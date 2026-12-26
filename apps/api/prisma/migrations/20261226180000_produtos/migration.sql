ALTER TYPE "audit_action" ADD VALUE 'PRODUCT_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'PRODUCT_CHANGED';
ALTER TYPE "audit_action" ADD VALUE 'PRODUCT_ARCHIVED';
ALTER TYPE "audit_action" ADD VALUE 'PRODUCT_RESTORED';

CREATE TYPE "product_kind" AS ENUM ('PRODUCT', 'SERVICE');

-- O que a empresa vende. O orçamento copia o nome e o preço, sem apontar para cá.
CREATE TABLE "product" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "kind" "product_kind" NOT NULL,
  "name" TEXT NOT NULL,
  "price" DECIMAL(15,2),
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "product_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE INDEX "product_tenant_id_company_id_idx" ON "product"("tenant_id", "company_id");

ALTER TABLE "product" ADD CONSTRAINT "product_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "product" ADD CONSTRAINT "product_name" CHECK ("name" <> '' AND "name" = btrim("name"));
ALTER TABLE "product" ADD CONSTRAINT "product_price" CHECK ("price" >= 0);

-- O nome não se repete entre os ativos. Arquivar libera.
CREATE UNIQUE INDEX "product_active_name" ON "product"("tenant_id", "company_id", lower("name"))
  WHERE "archived_at" IS NULL;

ALTER TABLE "product" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "product" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "product"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

GRANT SELECT, INSERT, UPDATE ("kind", "name", "price", "archived_at") ON "product" TO eloide_app;
