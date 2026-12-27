-- O que o veículo custa por ano, rodando ou não. Serve só para o custo por km: o que se paga vai
-- para o Financeiro à parte, e a desvalorização não é um pagamento.
ALTER TABLE "vehicle"
  ADD COLUMN "insurance" DECIMAL(15,2),
  ADD COLUMN "vehicle_tax" DECIMAL(15,2),
  ADD COLUMN "licensing" DECIMAL(15,2),
  ADD COLUMN "other_yearly" DECIMAL(15,2),
  ADD COLUMN "purchase_price" DECIMAL(15,2),
  ADD COLUMN "resale_price" DECIMAL(15,2),
  ADD COLUMN "years_of_use" INTEGER,
  ADD COLUMN "yearly_km" INTEGER;

ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_yearly_costs" CHECK (
  "insurance" >= 0 AND "vehicle_tax" >= 0 AND "licensing" >= 0 AND "other_yearly" >= 0
);
-- Os três juntos, ou nenhum: sem um deles, não há desvalorização por ano.
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_depreciation" CHECK (
  num_nonnulls("purchase_price", "resale_price", "years_of_use") IN (0, 3)
  AND "resale_price" >= 0 AND "purchase_price" >= "resale_price" AND "years_of_use" > 0
);
-- Sem os km por ano, o custo do ano não vira custo por km.
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_yearly_km" CHECK (
  "yearly_km" > 0
  AND ("yearly_km" IS NOT NULL) = (
    num_nonnulls("insurance", "vehicle_tax", "licensing", "other_yearly", "purchase_price") > 0
  )
);

GRANT UPDATE (
  "insurance", "vehicle_tax", "licensing", "other_yearly",
  "purchase_price", "resale_price", "years_of_use", "yearly_km"
) ON "vehicle" TO eloide_app;
