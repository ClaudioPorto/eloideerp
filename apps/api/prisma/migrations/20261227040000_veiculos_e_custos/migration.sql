ALTER TYPE "audit_action" ADD VALUE 'VEHICLE_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'VEHICLE_CHANGED';
ALTER TYPE "audit_action" ADD VALUE 'VEHICLE_ARCHIVED';
ALTER TYPE "audit_action" ADD VALUE 'VEHICLE_RESTORED';
ALTER TYPE "audit_action" ADD VALUE 'VEHICLE_PART_CHANGED';
ALTER TYPE "audit_action" ADD VALUE 'VEHICLE_LOG_RECORDED';
ALTER TYPE "audit_action" ADD VALUE 'VEHICLE_LOG_CANCELLED';

-- Quanto o item custa para a empresa. Sem custo informado, vale o preço do fornecedor principal.
ALTER TABLE "product" ADD COLUMN "cost" DECIMAL(15,2);
ALTER TABLE "product" ADD CONSTRAINT "product_cost" CHECK ("cost" >= 0);
-- Gasolina, por exemplo: tem custo, mas não saldo. Desligar não apaga os movimentos.
ALTER TABLE "product" ADD COLUMN "tracks_stock" BOOLEAN NOT NULL DEFAULT true;
GRANT UPDATE ("cost", "tracks_stock") ON "product" TO eloide_app;

CREATE TYPE "vehicle_fuel" AS ENUM ('FLEX', 'GASOLINE', 'ETHANOL', 'DIESEL', 'GAS', 'ELECTRIC');
CREATE TYPE "vehicle_log_kind" AS ENUM ('READING', 'REFUEL', 'REPLACEMENT');

-- Veículo que roda para a empresa. Cada um tem o seu consumo e os seus itens de desgaste.
CREATE TABLE "vehicle" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "plate" TEXT,
  "fuel" "vehicle_fuel" NOT NULL,
  "consumption" DECIMAL(9,3),
  "fuel_price" DECIMAL(9,3),
  "is_main" BOOLEAN NOT NULL,
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "vehicle_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE UNIQUE INDEX "vehicle_tenant_id_company_id_id_key" ON "vehicle"("tenant_id", "company_id", "id");
-- Só um principal em cada empresa, e nunca um arquivado.
CREATE UNIQUE INDEX "vehicle_one_main" ON "vehicle"("tenant_id", "company_id") WHERE "is_main";
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_main_is_active" CHECK (NOT "is_main" OR "archived_at" IS NULL);
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_name" CHECK (btrim("name") <> '');
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_plate" CHECK ("plate" ~ '^[A-Z]{3}[0-9][0-9A-Z][0-9]{2}$');
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_fuel_use" CHECK ("consumption" > 0 AND "fuel_price" > 0);
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- O que se gasta com os quilômetros: pneu, óleo, correia. Custo por km = quantidade × valor ÷ duração.
CREATE TABLE "vehicle_part" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "vehicle_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "product_id" UUID,
  "quantity" DECIMAL(9,3) NOT NULL,
  "unit_cost" DECIMAL(15,2) NOT NULL,
  "lifespan_km" INTEGER NOT NULL,
  "installed_at_km" INTEGER NOT NULL,
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "vehicle_part_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE UNIQUE INDEX "vehicle_part_tenant_id_vehicle_id_id_key" ON "vehicle_part"("tenant_id", "vehicle_id", "id");
CREATE INDEX "vehicle_part_tenant_id_product_id_idx" ON "vehicle_part"("tenant_id", "product_id");
ALTER TABLE "vehicle_part" ADD CONSTRAINT "vehicle_part_name" CHECK (btrim("name") <> '');
ALTER TABLE "vehicle_part" ADD CONSTRAINT "vehicle_part_values" CHECK (
  "quantity" > 0 AND "unit_cost" >= 0 AND "lifespan_km" > 0 AND "installed_at_km" >= 0
);
ALTER TABLE "vehicle_part" ADD CONSTRAINT "vehicle_part_vehicle_fkey" FOREIGN KEY ("tenant_id", "company_id", "vehicle_id") REFERENCES "vehicle"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "vehicle_part" ADD CONSTRAINT "vehicle_part_product_fkey" FOREIGN KEY ("tenant_id", "company_id", "product_id") REFERENCES "product"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- O que aconteceu com o veículo, sempre com o km do painel: só anotado, abastecido ou item trocado.
CREATE TABLE "vehicle_log" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "vehicle_id" UUID NOT NULL,
  "kind" "vehicle_log_kind" NOT NULL,
  "log_date" DATE NOT NULL,
  "odometer" INTEGER NOT NULL,
  "liters" DECIMAL(9,3),
  "amount" DECIMAL(15,2),
  "part_id" UUID,
  "expense_entry_id" UUID,
  "expense_title_id" UUID,
  "cancelled_at" TIMESTAMPTZ(3),
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "vehicle_log_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE UNIQUE INDEX "vehicle_log_tenant_id_expense_entry_id_key" ON "vehicle_log"("tenant_id", "expense_entry_id");
CREATE UNIQUE INDEX "vehicle_log_tenant_id_expense_title_id_key" ON "vehicle_log"("tenant_id", "expense_title_id");
CREATE INDEX "vehicle_log_tenant_id_vehicle_id_log_date_idx" ON "vehicle_log"("tenant_id", "vehicle_id", "log_date");
CREATE INDEX "vehicle_log_tenant_id_vehicle_id_part_id_idx" ON "vehicle_log"("tenant_id", "vehicle_id", "part_id");
ALTER TABLE "vehicle_log" ADD CONSTRAINT "vehicle_log_odometer" CHECK ("odometer" >= 0);
ALTER TABLE "vehicle_log" ADD CONSTRAINT "vehicle_log_refuel" CHECK (
  CASE WHEN "kind" = 'REFUEL' THEN "liters" > 0 AND "amount" > 0 AND num_nonnulls("liters", "amount") = 2
  ELSE num_nonnulls("liters", "amount") = 0 END
);
ALTER TABLE "vehicle_log" ADD CONSTRAINT "vehicle_log_replacement" CHECK (("kind" = 'REPLACEMENT') = ("part_id" IS NOT NULL));
ALTER TABLE "vehicle_log" ADD CONSTRAINT "vehicle_log_expense" CHECK (
  num_nonnulls("expense_entry_id", "expense_title_id") <= CASE WHEN "kind" = 'READING' THEN 0 ELSE 1 END
);
ALTER TABLE "vehicle_log" ADD CONSTRAINT "vehicle_log_vehicle_fkey" FOREIGN KEY ("tenant_id", "company_id", "vehicle_id") REFERENCES "vehicle"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "vehicle_log" ADD CONSTRAINT "vehicle_log_part_fkey" FOREIGN KEY ("tenant_id", "vehicle_id", "part_id") REFERENCES "vehicle_part"("tenant_id", "vehicle_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "vehicle_log" ADD CONSTRAINT "vehicle_log_tenant_id_expense_entry_id_fkey" FOREIGN KEY ("tenant_id", "expense_entry_id") REFERENCES "financial_entry"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "vehicle_log" ADD CONSTRAINT "vehicle_log_tenant_id_expense_title_id_fkey" FOREIGN KEY ("tenant_id", "expense_title_id") REFERENCES "financial_title"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "vehicle_log" ADD CONSTRAINT "vehicle_log_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Veículo das viagens do orçamento: o custo de cada km é o dele.
ALTER TABLE "quote" ADD COLUMN "vehicle_id" UUID;
CREATE INDEX "quote_tenant_id_vehicle_id_idx" ON "quote"("tenant_id", "vehicle_id");
ALTER TABLE "quote" ADD CONSTRAINT "quote_vehicle_fkey" FOREIGN KEY ("tenant_id", "company_id", "vehicle_id") REFERENCES "vehicle"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
GRANT UPDATE ("vehicle_id") ON "quote" TO eloide_app;

-- Custo de cada unidade no dia da venda. Mudar o custo depois não muda o lucro do que já foi vendido.
ALTER TABLE "quote_item" ADD COLUMN "unit_cost" DECIMAL(15,6);
ALTER TABLE "quote_item" ADD CONSTRAINT "quote_item_unit_cost" CHECK ("unit_cost" >= 0);
GRANT UPDATE ("unit_cost") ON "quote_item" TO eloide_app;

-- A troca de um item do veículo tira o produto do estoque, e desfazer a troca o devolve.
ALTER TABLE "stock_movement" ADD COLUMN "vehicle_log_id" UUID;
CREATE INDEX "stock_movement_tenant_id_vehicle_log_id_idx" ON "stock_movement"("tenant_id", "vehicle_log_id");
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_tenant_id_vehicle_log_id_fkey" FOREIGN KEY ("tenant_id", "vehicle_log_id") REFERENCES "vehicle_log"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_vehicle" CHECK (
  "vehicle_log_id" IS NULL OR "kind" IN ('ENTRY', 'LOSS') AND "purchase_order_id" IS NULL
);

ALTER TABLE "vehicle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vehicle" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "vehicle"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "vehicle_part" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vehicle_part" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "vehicle_part"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "vehicle_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vehicle_log" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "vehicle_log"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

GRANT SELECT, INSERT, UPDATE ("name", "plate", "fuel", "consumption", "fuel_price", "is_main", "archived_at") ON "vehicle" TO eloide_app;
GRANT SELECT, INSERT, UPDATE ("name", "product_id", "quantity", "unit_cost", "lifespan_km", "installed_at_km", "archived_at") ON "vehicle_part" TO eloide_app;
-- O registro não muda: desfaz-se e registra-se de novo.
GRANT SELECT, INSERT, UPDATE ("cancelled_at") ON "vehicle_log" TO eloide_app;
