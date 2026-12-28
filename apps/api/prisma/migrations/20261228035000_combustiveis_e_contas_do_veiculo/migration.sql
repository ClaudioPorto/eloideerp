-- O produto do cadastro que diz o preço do combustível mais usado, que continua em "vehicle".
ALTER TABLE "vehicle" ADD COLUMN "fuel_product_id" UUID;
CREATE INDEX "vehicle_tenant_id_fuel_product_id_idx" ON "vehicle"("tenant_id", "fuel_product_id");
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_fuel_product_fkey" FOREIGN KEY ("tenant_id", "company_id", "fuel_product_id") REFERENCES "product"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
GRANT UPDATE ("fuel_product_id") ON "vehicle" TO eloide_app;

-- Os outros combustíveis do veículo. Cada um tem o seu consumo e o seu preço.
CREATE TABLE "vehicle_other_fuel" (
  "tenant_id" UUID NOT NULL,
  "vehicle_id" UUID NOT NULL,
  "fuel" "vehicle_fuel" NOT NULL,
  "company_id" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "consumption" DECIMAL(9,3),
  "fuel_price" DECIMAL(9,3),
  "product_id" UUID,

  CONSTRAINT "vehicle_other_fuel_pkey" PRIMARY KEY ("tenant_id","vehicle_id","fuel")
);

CREATE INDEX "vehicle_other_fuel_tenant_id_product_id_idx" ON "vehicle_other_fuel"("tenant_id", "product_id");
ALTER TABLE "vehicle_other_fuel" ADD CONSTRAINT "vehicle_other_fuel_use" CHECK ("consumption" > 0 AND "fuel_price" > 0);
ALTER TABLE "vehicle_other_fuel" ADD CONSTRAINT "vehicle_other_fuel_vehicle_fkey" FOREIGN KEY ("tenant_id", "company_id", "vehicle_id") REFERENCES "vehicle"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "vehicle_other_fuel" ADD CONSTRAINT "vehicle_other_fuel_product_fkey" FOREIGN KEY ("tenant_id", "company_id", "product_id") REFERENCES "product"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TYPE "vehicle_cost_period" AS ENUM ('MONTH', 'YEAR');

-- Contas que não têm campo próprio: financiamento, salário e encargos, garagem.
CREATE TABLE "vehicle_extra_cost" (
  "tenant_id" UUID NOT NULL,
  "vehicle_id" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "company_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "amount" DECIMAL(15,2) NOT NULL,
  "period" "vehicle_cost_period" NOT NULL,

  CONSTRAINT "vehicle_extra_cost_pkey" PRIMARY KEY ("tenant_id","vehicle_id","position")
);

ALTER TABLE "vehicle_extra_cost" ADD CONSTRAINT "vehicle_extra_cost_values" CHECK (btrim("name") <> '' AND "amount" > 0);
ALTER TABLE "vehicle_extra_cost" ADD CONSTRAINT "vehicle_extra_cost_vehicle_fkey" FOREIGN KEY ("tenant_id", "company_id", "vehicle_id") REFERENCES "vehicle"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Os km por ano também servem só para as contas extras, que ficam em outra tabela.
ALTER TABLE "vehicle" DROP CONSTRAINT "vehicle_yearly_km";
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_yearly_km" CHECK (
  "yearly_km" > 0
  AND (
    "yearly_km" IS NOT NULL
    OR num_nonnulls("insurance", "vehicle_tax", "licensing", "other_yearly", "purchase_price") = 0
  )
);

-- Com qual combustível foi cada abastecimento. Até aqui, o veículo só tinha um.
ALTER TABLE "vehicle_log" ADD COLUMN "fuel" "vehicle_fuel";
ALTER TABLE "vehicle_log" ADD CONSTRAINT "vehicle_log_fuel" CHECK ("fuel" IS NULL OR "kind" = 'REFUEL');
ALTER TABLE "vehicle" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "vehicle_log" NO FORCE ROW LEVEL SECURITY;
UPDATE "vehicle_log" l SET "fuel" = v."fuel" FROM "vehicle" v
  WHERE l."kind" = 'REFUEL' AND v."tenant_id" = l."tenant_id" AND v."id" = l."vehicle_id";
ALTER TABLE "vehicle_log" FORCE ROW LEVEL SECURITY;
ALTER TABLE "vehicle" FORCE ROW LEVEL SECURITY;

ALTER TABLE "vehicle_other_fuel" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vehicle_other_fuel" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "vehicle_other_fuel"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "vehicle_extra_cost" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vehicle_extra_cost" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "vehicle_extra_cost"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Salvar grava a lista inteira de novo.
GRANT SELECT, INSERT, DELETE ON "vehicle_other_fuel" TO eloide_app;
GRANT SELECT, INSERT, DELETE ON "vehicle_extra_cost" TO eloide_app;
