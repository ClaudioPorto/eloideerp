ALTER TYPE "audit_action" ADD VALUE 'FISCAL_DOCUMENT_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'FISCAL_DOCUMENT_CHANGED';
ALTER TYPE "audit_action" ADD VALUE 'FISCAL_DOCUMENT_DISCARDED';
ALTER TYPE "audit_action" ADD VALUE 'FISCAL_DOCUMENT_ISSUED';
ALTER TYPE "audit_action" ADD VALUE 'FISCAL_DOCUMENT_CANCELLED';
ALTER TYPE "audit_action" ADD VALUE 'FISCAL_DOCUMENT_CANCELLATION_UNDONE';

CREATE TYPE "fiscal_document_kind" AS ENUM ('NFSE', 'NFE', 'NFCE');

-- Nota fiscal preparada no sistema. Quem a autoriza é o governo: aqui só se guarda a chave dela.
CREATE TABLE "fiscal_document" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "kind" "fiscal_document_kind" NOT NULL,
  "contact_id" UUID,
  "quote_id" UUID,
  "competence_date" DATE NOT NULL,
  "service_code" CHAR(6),
  "discount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "notes" TEXT,
  "access_key" TEXT,
  "issued_on" DATE,
  "cancelled_on" DATE,
  "discarded_at" TIMESTAMPTZ(3),
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "fiscal_document_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE UNIQUE INDEX "fiscal_document_tenant_id_access_key_key" ON "fiscal_document"("tenant_id", "access_key");
CREATE INDEX "fiscal_document_tenant_id_company_id_created_at_idx" ON "fiscal_document"("tenant_id", "company_id", "created_at");
CREATE INDEX "fiscal_document_tenant_id_contact_id_idx" ON "fiscal_document"("tenant_id", "contact_id");
CREATE INDEX "fiscal_document_tenant_id_quote_id_idx" ON "fiscal_document"("tenant_id", "quote_id");

ALTER TABLE "fiscal_document" ADD CONSTRAINT "fiscal_document_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fiscal_document" ADD CONSTRAINT "fiscal_document_contact_fkey" FOREIGN KEY ("tenant_id", "company_id", "contact_id") REFERENCES "contact"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fiscal_document" ADD CONSTRAINT "fiscal_document_tenant_id_quote_id_fkey" FOREIGN KEY ("tenant_id", "quote_id") REFERENCES "quote"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fiscal_document" ADD CONSTRAINT "fiscal_document_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "fiscal_document" ADD CONSTRAINT "fiscal_document_discount" CHECK ("discount" >= 0);
ALTER TABLE "fiscal_document" ADD CONSTRAINT "fiscal_document_service_code" CHECK (
  "service_code" IS NULL OR ("kind" = 'NFSE' AND "service_code" ~ '^[0-9]{6}$')
);
-- Os 14 caracteres do CNPJ e, na NFS-e, o código no fim podem ter letras.
ALTER TABLE "fiscal_document" ADD CONSTRAINT "fiscal_document_access_key" CHECK (
  CASE WHEN "kind" = 'NFSE' THEN "access_key" ~ '^[0-9]{9}[0-9A-Z]{14}[0-9]{17}[0-9A-Z]{9}[0-9]$'
  ELSE "access_key" ~ '^[0-9]{6}[0-9A-Z]{14}[0-9]{24}$' END
);
-- Emitida tem chave e data; só a emitida é cancelada, e só o rascunho é descartado.
ALTER TABLE "fiscal_document" ADD CONSTRAINT "fiscal_document_issue" CHECK (
  num_nonnulls("access_key", "issued_on") IN (0, 2)
  AND ("cancelled_on" IS NULL OR ("issued_on" IS NOT NULL AND "cancelled_on" >= "issued_on"))
  AND ("discarded_at" IS NULL OR "issued_on" IS NULL)
);

CREATE TABLE "fiscal_document_item" (
  "tenant_id" UUID NOT NULL,
  "document_id" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "description" TEXT NOT NULL,
  "product_id" UUID,
  "quantity" DECIMAL(9,3) NOT NULL,
  "unit_price" DECIMAL(15,2) NOT NULL,

  CONSTRAINT "fiscal_document_item_pkey" PRIMARY KEY ("tenant_id","document_id","position")
);

CREATE INDEX "fiscal_document_item_tenant_id_product_id_idx" ON "fiscal_document_item"("tenant_id", "product_id");
ALTER TABLE "fiscal_document_item" ADD CONSTRAINT "fiscal_document_item_tenant_id_document_id_fkey" FOREIGN KEY ("tenant_id", "document_id") REFERENCES "fiscal_document"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fiscal_document_item" ADD CONSTRAINT "fiscal_document_item_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "product"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fiscal_document_item" ADD CONSTRAINT "fiscal_document_item_description" CHECK (btrim("description") <> '');
ALTER TABLE "fiscal_document_item" ADD CONSTRAINT "fiscal_document_item_values" CHECK ("quantity" > 0 AND "unit_price" >= 0);

ALTER TABLE "fiscal_document" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fiscal_document" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "fiscal_document"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "fiscal_document_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fiscal_document_item" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "fiscal_document_item"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

GRANT SELECT, INSERT, UPDATE ("kind", "contact_id", "competence_date", "service_code", "discount", "notes", "access_key", "issued_on", "cancelled_on", "discarded_at") ON "fiscal_document" TO eloide_app;
-- Editar um rascunho troca os itens dele.
GRANT SELECT, INSERT, DELETE ON "fiscal_document_item" TO eloide_app;
