ALTER TYPE "audit_action" ADD VALUE 'CONTACT_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'CONTACT_CHANGED';
ALTER TYPE "audit_action" ADD VALUE 'CONTACT_ARCHIVED';
ALTER TYPE "audit_action" ADD VALUE 'CONTACT_RESTORED';

CREATE TABLE "contact" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "document" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "contact_pkey" PRIMARY KEY ("tenant_id","id")
);

-- Alvo da referência do título, abaixo. Também atende às consultas por empresa.
CREATE UNIQUE INDEX "contact_tenant_id_company_id_id_key" ON "contact"("tenant_id", "company_id", "id");

ALTER TABLE "contact" ADD CONSTRAINT "contact_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contact" ADD CONSTRAINT "contact_name" CHECK ("name" <> '' AND "name" = btrim("name"));
ALTER TABLE "contact" ADD CONSTRAINT "contact_document" CHECK ("document" ~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$');
ALTER TABLE "contact" ADD CONSTRAINT "contact_phone" CHECK ("phone" ~ '^[0-9]{10,11}$');
ALTER TABLE "contact" ADD CONSTRAINT "contact_email" CHECK ("email" <> '');

-- Nome e documento não se repetem entre os ativos. Arquivar libera os dois.
CREATE UNIQUE INDEX "contact_active_name" ON "contact"("tenant_id", "company_id", lower("name"))
  WHERE "archived_at" IS NULL;
CREATE UNIQUE INDEX "contact_active_document" ON "contact"("tenant_id", "company_id", "document")
  WHERE "archived_at" IS NULL;

ALTER TABLE "contact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contact" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "contact"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Sem DELETE: um cadastro usado em um título não pode sumir.
GRANT SELECT, INSERT, UPDATE ("name", "document", "email", "phone", "archived_at") ON "contact" TO eloide_app;

-- De quem se recebe ou a quem se paga. Opcional.
ALTER TABLE "financial_title" ADD COLUMN "contact_id" UUID;

CREATE INDEX "financial_title_tenant_id_contact_id_idx" ON "financial_title"("tenant_id", "contact_id");

ALTER TABLE "financial_title" ADD CONSTRAINT "financial_title_contact_fkey" FOREIGN KEY ("tenant_id", "company_id", "contact_id") REFERENCES "contact"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
