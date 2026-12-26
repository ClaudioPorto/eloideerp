ALTER TYPE "audit_action" ADD VALUE 'QUOTE_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'QUOTE_CHANGED';
ALTER TYPE "audit_action" ADD VALUE 'QUOTE_APPROVED';
ALTER TYPE "audit_action" ADD VALUE 'QUOTE_DECLINED';
ALTER TYPE "audit_action" ADD VALUE 'QUOTE_REOPENED';

-- Orçamento. Aprovado, aponta para a venda que criou no Financeiro.
CREATE TABLE "quote" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "number" INTEGER NOT NULL,
  "contact_id" UUID NOT NULL,
  "issue_date" DATE NOT NULL,
  "valid_until" DATE,
  "discount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "notes" TEXT,
  "approved_at" TIMESTAMPTZ(3),
  "declined_at" TIMESTAMPTZ(3),
  "sale_date" DATE,
  "sale_entry_id" UUID,
  "sale_title_id" UUID,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "quote_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE UNIQUE INDEX "quote_tenant_id_company_id_number_key" ON "quote"("tenant_id", "company_id", "number");
CREATE UNIQUE INDEX "quote_tenant_id_sale_entry_id_key" ON "quote"("tenant_id", "sale_entry_id");
CREATE UNIQUE INDEX "quote_tenant_id_sale_title_id_key" ON "quote"("tenant_id", "sale_title_id");
CREATE INDEX "quote_tenant_id_contact_id_idx" ON "quote"("tenant_id", "contact_id");

ALTER TABLE "quote" ADD CONSTRAINT "quote_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "quote" ADD CONSTRAINT "quote_contact_fkey" FOREIGN KEY ("tenant_id", "company_id", "contact_id") REFERENCES "contact"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "quote" ADD CONSTRAINT "quote_tenant_id_sale_entry_id_fkey" FOREIGN KEY ("tenant_id", "sale_entry_id") REFERENCES "financial_entry"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "quote" ADD CONSTRAINT "quote_tenant_id_sale_title_id_fkey" FOREIGN KEY ("tenant_id", "sale_title_id") REFERENCES "financial_title"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "quote" ADD CONSTRAINT "quote_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "quote" ADD CONSTRAINT "quote_number" CHECK ("number" > 0);
ALTER TABLE "quote" ADD CONSTRAINT "quote_discount" CHECK ("discount" >= 0);
ALTER TABLE "quote" ADD CONSTRAINT "quote_validity" CHECK ("valid_until" >= "issue_date");
ALTER TABLE "quote" ADD CONSTRAINT "quote_one_answer" CHECK ("approved_at" IS NULL OR "declined_at" IS NULL);
-- Aprovado tem exatamente uma venda, e os outros não têm nenhuma.
ALTER TABLE "quote" ADD CONSTRAINT "quote_sale" CHECK (
  num_nonnulls("sale_entry_id", "sale_title_id") = num_nonnulls("approved_at")
  AND num_nonnulls("sale_date") = num_nonnulls("approved_at")
);

CREATE TABLE "quote_item" (
  "tenant_id" UUID NOT NULL,
  "quote_id" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "description" TEXT NOT NULL,
  "quantity" DECIMAL(9,3) NOT NULL,
  "unit_price" DECIMAL(15,2) NOT NULL,

  CONSTRAINT "quote_item_pkey" PRIMARY KEY ("tenant_id","quote_id","position")
);

ALTER TABLE "quote_item" ADD CONSTRAINT "quote_item_tenant_id_quote_id_fkey" FOREIGN KEY ("tenant_id", "quote_id") REFERENCES "quote"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "quote_item" ADD CONSTRAINT "quote_item_description" CHECK (btrim("description") <> '');
ALTER TABLE "quote_item" ADD CONSTRAINT "quote_item_quantity" CHECK ("quantity" > 0);
ALTER TABLE "quote_item" ADD CONSTRAINT "quote_item_unit_price" CHECK ("unit_price" >= 0);

ALTER TABLE "quote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quote" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "quote"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "quote_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quote_item" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "quote_item"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

GRANT SELECT, INSERT, UPDATE ("contact_id", "issue_date", "valid_until", "discount", "notes", "approved_at", "declined_at", "sale_date", "sale_entry_id", "sale_title_id") ON "quote" TO eloide_app;
-- Editar um orçamento aberto troca os itens dele.
GRANT SELECT, INSERT, DELETE ON "quote_item" TO eloide_app;
