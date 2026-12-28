CREATE TYPE "purchase_invoice_source" AS ENUM ('XML', 'PDF', 'PHOTO', 'MANUAL');
ALTER TYPE "audit_action" ADD VALUE 'PURCHASE_INVOICE_IMPORTED';
ALTER TYPE "audit_action" ADD VALUE 'PURCHASE_INVOICE_CANCELLED';
ALTER TABLE "stock_movement" ADD COLUMN "purchase_invoice_id" UUID;

-- Nota recebida de um fornecedor, já conferida pela pessoa. O arquivo não é guardado.
CREATE TABLE "purchase_invoice" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "source" "purchase_invoice_source" NOT NULL,
  "access_key" TEXT,
  "number" TEXT,
  "series" TEXT,
  "issue_date" DATE NOT NULL,
  "contact_id" UUID NOT NULL,
  "total" DECIMAL(15,2) NOT NULL,
  "purchase_order_id" UUID,
  "expense_entry_id" UUID,
  "expense_title_id" UUID,
  "cancelled_at" TIMESTAMPTZ(3),
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "purchase_invoice_pkey" PRIMARY KEY ("tenant_id","id")
);


CREATE TABLE "purchase_invoice_item" (
  "tenant_id" UUID NOT NULL,
  "invoice_id" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "company_id" UUID NOT NULL,
  "product_id" UUID,
  "code" TEXT,
  "description" TEXT NOT NULL,
  "unit" TEXT,
  "quantity" DECIMAL(15,4) NOT NULL,
  "units_each" DECIMAL(9,3) NOT NULL,
  "total" DECIMAL(15,2) NOT NULL,
  CONSTRAINT "purchase_invoice_item_pkey" PRIMARY KEY ("tenant_id","invoice_id","position")
);

CREATE INDEX "purchase_invoice_tenant_id_contact_id_idx" ON "purchase_invoice"("tenant_id", "contact_id");
CREATE INDEX "purchase_invoice_tenant_id_purchase_order_id_idx" ON "purchase_invoice"("tenant_id", "purchase_order_id");
CREATE UNIQUE INDEX "purchase_invoice_tenant_id_company_id_id_key" ON "purchase_invoice"("tenant_id", "company_id", "id");
CREATE UNIQUE INDEX "purchase_invoice_tenant_id_expense_entry_id_key" ON "purchase_invoice"("tenant_id", "expense_entry_id");
CREATE UNIQUE INDEX "purchase_invoice_tenant_id_expense_title_id_key" ON "purchase_invoice"("tenant_id", "expense_title_id");
CREATE INDEX "purchase_invoice_item_tenant_id_product_id_idx" ON "purchase_invoice_item"("tenant_id", "product_id");
CREATE INDEX "stock_movement_tenant_id_purchase_invoice_id_idx" ON "stock_movement"("tenant_id", "purchase_invoice_id");
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_tenant_id_purchase_invoice_id_fkey" FOREIGN KEY ("tenant_id", "purchase_invoice_id") REFERENCES "purchase_invoice"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_contact_fkey" FOREIGN KEY ("tenant_id", "company_id", "contact_id") REFERENCES "contact"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_order_fkey" FOREIGN KEY ("tenant_id", "company_id", "purchase_order_id") REFERENCES "purchase_order"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_tenant_id_expense_entry_id_fkey" FOREIGN KEY ("tenant_id", "expense_entry_id") REFERENCES "financial_entry"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_tenant_id_expense_title_id_fkey" FOREIGN KEY ("tenant_id", "expense_title_id") REFERENCES "financial_title"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_invoice_item" ADD CONSTRAINT "purchase_invoice_item_invoice_fkey" FOREIGN KEY ("tenant_id", "company_id", "invoice_id") REFERENCES "purchase_invoice"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_invoice_item" ADD CONSTRAINT "purchase_invoice_item_product_fkey" FOREIGN KEY ("tenant_id", "company_id", "product_id") REFERENCES "product"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A mesma nota não entra duas vezes. Desfeita, pode ser importada de novo.
CREATE UNIQUE INDEX "purchase_invoice_active_access_key" ON "purchase_invoice"("tenant_id", "company_id", "access_key")
  WHERE "cancelled_at" IS NULL;

ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_total" CHECK ("total" > 0);
ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_one_expense" CHECK (
  num_nonnulls("expense_entry_id", "expense_title_id") <= 1
);
ALTER TABLE "purchase_invoice_item" ADD CONSTRAINT "purchase_invoice_item_values" CHECK (
  "position" > 0 AND "quantity" > 0 AND "units_each" > 0 AND "total" >= 0 AND btrim("description") <> ''
);
-- Desfazer a nota tira do estoque o que ela pôs.
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_invoice" CHECK (
  "purchase_invoice_id" IS NULL
  OR "kind" IN ('ENTRY', 'LOSS') AND num_nonnulls("purchase_order_id", "vehicle_log_id") = 0
);

ALTER TABLE "purchase_invoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "purchase_invoice" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "purchase_invoice"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "purchase_invoice_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "purchase_invoice_item" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "purchase_invoice_item"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- A nota não muda: desfaz-se e importa-se de novo.
GRANT SELECT, INSERT, UPDATE ("cancelled_at") ON "purchase_invoice" TO eloide_app;
GRANT SELECT, INSERT ON "purchase_invoice_item" TO eloide_app;
