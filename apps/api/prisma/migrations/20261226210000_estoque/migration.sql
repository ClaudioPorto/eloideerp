ALTER TYPE "audit_action" ADD VALUE 'PRODUCT_RECIPE_CHANGED';
ALTER TYPE "audit_action" ADD VALUE 'PRODUCT_RECIPE_REMOVED';
ALTER TYPE "audit_action" ADD VALUE 'STOCK_MOVED';
ALTER TYPE "audit_action" ADD VALUE 'PRODUCTION_RECORDED';
ALTER TYPE "audit_action" ADD VALUE 'PRODUCTION_REVERSED';

ALTER TYPE "product_kind" ADD VALUE 'INGREDIENT';

CREATE TYPE "product_unit" AS ENUM ('UNIT', 'KILOGRAM', 'LITER', 'METER');
CREATE TYPE "stock_movement_kind" AS ENUM ('ENTRY', 'LOSS', 'COUNT', 'PRODUCTION', 'SALE');

ALTER TABLE "product" ADD COLUMN "unit" "product_unit" NOT NULL DEFAULT 'UNIT';
ALTER TABLE "product" ADD COLUMN "recipe_yield" DECIMAL(9,3);
ALTER TABLE "product" ADD COLUMN "min_stock" DECIMAL(9,3);
ALTER TABLE "product" ADD CONSTRAINT "product_min_stock" CHECK ("min_stock" >= 0);
ALTER TABLE "product" ADD CONSTRAINT "product_recipe_yield" CHECK (
  "recipe_yield" IS NULL OR ("recipe_yield" > 0 AND "kind" <> 'SERVICE')
);

-- Alvo das referências abaixo. Também atende às consultas por empresa.
CREATE UNIQUE INDEX "product_tenant_id_company_id_id_key" ON "product"("tenant_id", "company_id", "id");
DROP INDEX "product_tenant_id_company_id_idx";

GRANT UPDATE ("unit", "recipe_yield", "min_stock") ON "product" TO eloide_app;

-- Ficha técnica: quanto de outro produto uma receita usa.
CREATE TABLE "recipe_item" (
  "tenant_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "component_id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "quantity" DECIMAL(9,3) NOT NULL,

  CONSTRAINT "recipe_item_pkey" PRIMARY KEY ("tenant_id","product_id","component_id")
);

CREATE INDEX "recipe_item_tenant_id_component_id_idx" ON "recipe_item"("tenant_id", "component_id");

ALTER TABLE "recipe_item" ADD CONSTRAINT "recipe_item_product_fkey" FOREIGN KEY ("tenant_id", "company_id", "product_id") REFERENCES "product"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recipe_item" ADD CONSTRAINT "recipe_item_component_fkey" FOREIGN KEY ("tenant_id", "company_id", "component_id") REFERENCES "product"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recipe_item" ADD CONSTRAINT "recipe_item_quantity" CHECK ("quantity" > 0);
-- Ciclos mais longos são recusados pela API.
ALTER TABLE "recipe_item" ADD CONSTRAINT "recipe_item_not_itself" CHECK ("product_id" <> "component_id");

-- Gastou o que a receita pede e somou o produto pronto.
CREATE TABLE "production" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "quantity" DECIMAL(9,3) NOT NULL,
  "reversed_at" TIMESTAMPTZ(3),
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "production_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE INDEX "production_tenant_id_company_id_product_id_idx" ON "production"("tenant_id", "company_id", "product_id");

ALTER TABLE "production" ADD CONSTRAINT "production_product_fkey" FOREIGN KEY ("tenant_id", "company_id", "product_id") REFERENCES "product"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "production" ADD CONSTRAINT "production_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "production" ADD CONSTRAINT "production_quantity" CHECK ("quantity" > 0);

-- Produto escolhido da lista. Os itens que já existem foram só copiados e continuam sem ele.
ALTER TABLE "quote_item" ADD COLUMN "product_id" UUID;
CREATE INDEX "quote_item_tenant_id_product_id_idx" ON "quote_item"("tenant_id", "product_id");
ALTER TABLE "quote_item" ADD CONSTRAINT "quote_item_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "product"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- O que entrou ou saiu do estoque. O saldo é a soma.
CREATE TABLE "stock_movement" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "kind" "stock_movement_kind" NOT NULL,
  "quantity" DECIMAL(15,6) NOT NULL,
  "counted" DECIMAL(9,3),
  "note" TEXT,
  "production_id" UUID,
  "quote_id" UUID,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "stock_movement_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE INDEX "stock_movement_tenant_id_product_id_created_at_idx" ON "stock_movement"("tenant_id", "product_id", "created_at");

ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_product_fkey" FOREIGN KEY ("tenant_id", "company_id", "product_id") REFERENCES "product"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "stock_movement_tenant_id_production_id_idx" ON "stock_movement"("tenant_id", "production_id");
CREATE INDEX "stock_movement_tenant_id_quote_id_idx" ON "stock_movement"("tenant_id", "quote_id");
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_tenant_id_production_id_fkey" FOREIGN KEY ("tenant_id", "production_id") REFERENCES "production"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_tenant_id_quote_id_fkey" FOREIGN KEY ("tenant_id", "quote_id") REFERENCES "quote"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_direction" CHECK (
  CASE "kind" WHEN 'ENTRY' THEN "quantity" > 0 WHEN 'COUNT' THEN true WHEN 'PRODUCTION' THEN "quantity" <> 0 ELSE "quantity" < 0 END
);
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_origin" CHECK (
  ("kind" = 'PRODUCTION') = ("production_id" IS NOT NULL) AND ("kind" = 'SALE') = ("quote_id" IS NOT NULL)
);
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_counted" CHECK (
  ("kind" = 'COUNT') = ("counted" IS NOT NULL) AND ("counted" IS NULL OR "counted" >= 0)
);

ALTER TABLE "recipe_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recipe_item" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "recipe_item"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "production" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "production" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "production"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "stock_movement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_movement" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "stock_movement"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Mudar a receita troca os itens dela.
GRANT SELECT, INSERT, DELETE ON "recipe_item" TO eloide_app;
-- Sem UPDATE nem DELETE: um engano se corrige com uma contagem.
GRANT SELECT, INSERT ON "stock_movement" TO eloide_app;
GRANT SELECT, INSERT, UPDATE ("reversed_at") ON "production" TO eloide_app;
