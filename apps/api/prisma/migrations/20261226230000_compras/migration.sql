ALTER TYPE "audit_action" ADD VALUE 'PURCHASE_ORDER_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'PURCHASE_ORDER_RECEIVED';
ALTER TYPE "audit_action" ADD VALUE 'PURCHASE_ORDER_CANCELLED';

-- De quem o produto costuma ser comprado.
ALTER TABLE "product" ADD COLUMN "supplier_id" UUID;
CREATE INDEX "product_tenant_id_supplier_id_idx" ON "product"("tenant_id", "supplier_id");
ALTER TABLE "product" ADD CONSTRAINT "product_supplier_fkey" FOREIGN KEY ("tenant_id", "company_id", "supplier_id") REFERENCES "contact"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
GRANT UPDATE ("supplier_id") ON "product" TO eloide_app;

-- Pedido a um fornecedor. Só mexe no estoque quando a compra chega.
CREATE TABLE "purchase_order" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "number" INTEGER NOT NULL,
  "contact_id" UUID,
  "notes" TEXT,
  "received_at" TIMESTAMPTZ(3),
  "cancelled_at" TIMESTAMPTZ(3),
  "expense_entry_id" UUID,
  "expense_title_id" UUID,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "purchase_order_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE UNIQUE INDEX "purchase_order_tenant_id_company_id_number_key" ON "purchase_order"("tenant_id", "company_id", "number");
CREATE UNIQUE INDEX "purchase_order_tenant_id_company_id_id_key" ON "purchase_order"("tenant_id", "company_id", "id");
CREATE UNIQUE INDEX "purchase_order_tenant_id_expense_entry_id_key" ON "purchase_order"("tenant_id", "expense_entry_id");
CREATE UNIQUE INDEX "purchase_order_tenant_id_expense_title_id_key" ON "purchase_order"("tenant_id", "expense_title_id");
CREATE INDEX "purchase_order_tenant_id_contact_id_idx" ON "purchase_order"("tenant_id", "contact_id");

ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_contact_fkey" FOREIGN KEY ("tenant_id", "company_id", "contact_id") REFERENCES "contact"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_tenant_id_expense_entry_id_fkey" FOREIGN KEY ("tenant_id", "expense_entry_id") REFERENCES "financial_entry"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_tenant_id_expense_title_id_fkey" FOREIGN KEY ("tenant_id", "expense_title_id") REFERENCES "financial_title"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_number" CHECK ("number" > 0);
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_one_end" CHECK ("received_at" IS NULL OR "cancelled_at" IS NULL);
-- A despesa é opcional, e só existe depois que a compra chega.
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_expense" CHECK (
  num_nonnulls("expense_entry_id", "expense_title_id") <= num_nonnulls("received_at")
);

CREATE TABLE "purchase_order_item" (
  "tenant_id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "quantity" DECIMAL(9,3) NOT NULL,
  "received_quantity" DECIMAL(9,3),

  CONSTRAINT "purchase_order_item_pkey" PRIMARY KEY ("tenant_id","order_id","product_id")
);

CREATE INDEX "purchase_order_item_tenant_id_product_id_idx" ON "purchase_order_item"("tenant_id", "product_id");
ALTER TABLE "purchase_order_item" ADD CONSTRAINT "purchase_order_item_order_fkey" FOREIGN KEY ("tenant_id", "company_id", "order_id") REFERENCES "purchase_order"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_order_item" ADD CONSTRAINT "purchase_order_item_product_fkey" FOREIGN KEY ("tenant_id", "company_id", "product_id") REFERENCES "product"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_order_item" ADD CONSTRAINT "purchase_order_item_quantity" CHECK ("quantity" > 0 AND "received_quantity" >= 0);

-- A entrada de uma compra aponta para o pedido.
ALTER TABLE "stock_movement" ADD COLUMN "purchase_order_id" UUID;
CREATE INDEX "stock_movement_tenant_id_purchase_order_id_idx" ON "stock_movement"("tenant_id", "purchase_order_id");
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_tenant_id_purchase_order_id_fkey" FOREIGN KEY ("tenant_id", "purchase_order_id") REFERENCES "purchase_order"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_purchase" CHECK ("purchase_order_id" IS NULL OR "kind" = 'ENTRY');

ALTER TABLE "purchase_order" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "purchase_order" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "purchase_order"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "purchase_order_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "purchase_order_item" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "purchase_order_item"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- O que foi pedido não muda: cancela-se e pede-se de novo.
GRANT SELECT, INSERT, UPDATE ("received_at", "cancelled_at", "expense_entry_id", "expense_title_id") ON "purchase_order" TO eloide_app;
GRANT SELECT, INSERT, UPDATE ("received_quantity") ON "purchase_order_item" TO eloide_app;
