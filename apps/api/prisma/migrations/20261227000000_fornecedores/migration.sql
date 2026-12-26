ALTER TYPE "audit_action" ADD VALUE 'PRODUCT_SUPPLIERS_CHANGED';

-- O que o fornecedor pede em cada compra.
ALTER TABLE "contact" ADD COLUMN "min_order" DECIMAL(15,2);
ALTER TABLE "contact" ADD COLUMN "freight" DECIMAL(15,2);
ALTER TABLE "contact" ADD CONSTRAINT "contact_supplier_terms" CHECK ("min_order" >= 0 AND "freight" >= 0);
GRANT UPDATE ("min_order", "freight") ON "contact" TO eloide_app;

-- O estoque conta em unidades ou quilos. O conteúdo diz quanto há em cada unidade, como 300 ml, para
-- a receita poder pedir em ml. A unidade aberta sai inteira do estoque.
ALTER TABLE "product" ADD COLUMN "content_quantity" DECIMAL(9,3);
ALTER TABLE "product" ADD COLUMN "content_unit" "product_unit";
ALTER TABLE "product" ADD CONSTRAINT "product_content" CHECK (
  num_nonnulls("content_quantity", "content_unit") = 0
  OR (
    num_nonnulls("content_quantity", "content_unit") = 2
    AND "content_quantity" > 0 AND "content_unit" <> 'UNIT' AND "unit" = 'UNIT'
  )
);
GRANT UPDATE ("content_quantity", "content_unit") ON "product" TO eloide_app;

-- No que é contado em quilos, quanto pesa um litro, para a receita e a compra poderem usar ml.
ALTER TABLE "product" ADD COLUMN "liter_weight" DECIMAL(9,3);
ALTER TABLE "product" ADD CONSTRAINT "product_liter_weight" CHECK (
  "liter_weight" IS NULL OR ("liter_weight" > 0 AND "unit" = 'KILOGRAM')
);
GRANT UPDATE ("liter_weight") ON "product" TO eloide_app;

-- Um terço de lata não cabe em três casas.
ALTER TABLE "recipe_item" ALTER COLUMN "quantity" TYPE DECIMAL(12,6);

-- Como cada fornecedor vende um produto.
CREATE TABLE "product_supplier" (
  "tenant_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "contact_id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "package_name" TEXT,
  "package_quantity" DECIMAL(9,3),
  "price" DECIMAL(15,2),
  "min_quantity" DECIMAL(9,3),
  "delivery_days" INTEGER,

  CONSTRAINT "product_supplier_pkey" PRIMARY KEY ("tenant_id","product_id","contact_id")
);

CREATE INDEX "product_supplier_tenant_id_contact_id_idx" ON "product_supplier"("tenant_id", "contact_id");
ALTER TABLE "product_supplier" ADD CONSTRAINT "product_supplier_product_fkey" FOREIGN KEY ("tenant_id", "company_id", "product_id") REFERENCES "product"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "product_supplier" ADD CONSTRAINT "product_supplier_contact_fkey" FOREIGN KEY ("tenant_id", "company_id", "contact_id") REFERENCES "contact"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "product_supplier" ADD CONSTRAINT "product_supplier_package" CHECK (
  num_nonnulls("package_name", "package_quantity") <> 1 AND "package_quantity" > 0
);
ALTER TABLE "product_supplier" ADD CONSTRAINT "product_supplier_terms" CHECK (
  "price" >= 0 AND "min_quantity" > 0 AND "delivery_days" >= 0
);

ALTER TABLE "product_supplier" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "product_supplier" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "product_supplier"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());
GRANT SELECT, INSERT, DELETE ON "product_supplier" TO eloide_app;
GRANT UPDATE ("package_name", "package_quantity", "price", "min_quantity", "delivery_days") ON "product_supplier" TO eloide_app;

-- O fornecedor principal já escolhido entra na lista.
ALTER TABLE "product" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "product_supplier" NO FORCE ROW LEVEL SECURITY;
INSERT INTO "product_supplier" ("tenant_id", "product_id", "contact_id", "company_id")
  SELECT "tenant_id", "id", "supplier_id", "company_id" FROM "product" WHERE "supplier_id" IS NOT NULL;
ALTER TABLE "product_supplier" FORCE ROW LEVEL SECURITY;
ALTER TABLE "product" FORCE ROW LEVEL SECURITY;

-- O pedido guarda a embalagem, o preço e o frete do dia. A quantidade continua na unidade do estoque.
ALTER TABLE "purchase_order" ADD COLUMN "freight" DECIMAL(15,2);
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_freight" CHECK ("freight" >= 0);
ALTER TABLE "purchase_order_item" ADD COLUMN "package_name" TEXT;
ALTER TABLE "purchase_order_item" ADD COLUMN "package_quantity" DECIMAL(9,3);
ALTER TABLE "purchase_order_item" ADD COLUMN "price" DECIMAL(15,2);
ALTER TABLE "purchase_order_item" ADD CONSTRAINT "purchase_order_item_package" CHECK (
  num_nonnulls("package_name", "package_quantity") <> 1 AND "package_quantity" > 0
);
ALTER TABLE "purchase_order_item" ADD CONSTRAINT "purchase_order_item_price" CHECK ("price" >= 0);
