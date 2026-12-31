-- Contas do veículo como contas fixas, com ou sem número de parcelas.
-- Só acrescenta: a versão anterior da API continua funcionando.

-- Uma conta em parcelas acaba sozinha na última. Sem número, repete até alguém parar.
ALTER TABLE "recurring_title" ADD COLUMN "installments" SMALLINT;
ALTER TABLE "recurring_title" ADD COLUMN "last_date" DATE;
ALTER TABLE "recurring_title" ADD CONSTRAINT "recurring_title_installments" CHECK (
  num_nonnulls("installments", "last_date") IN (0, 2)
  AND "installments" > 0
  AND "last_date" >= "start_date"
);

-- A conta fixa que paga esta conta do veículo, e quanto foi financiado, para separar os juros.
ALTER TABLE "vehicle_extra_cost" ADD COLUMN "recurring_title_id" UUID;
ALTER TABLE "vehicle_extra_cost" ADD COLUMN "financed_amount" DECIMAL(15,2);
ALTER TABLE "vehicle_extra_cost" ADD CONSTRAINT "vehicle_extra_cost_bill" CHECK (
  ("recurring_title_id" IS NULL OR "period" = 'MONTH')
  AND ("financed_amount" IS NULL OR ("financed_amount" > 0 AND "recurring_title_id" IS NOT NULL))
);
CREATE UNIQUE INDEX "vehicle_extra_cost_tenant_id_company_id_recurring_title_id_key" ON "vehicle_extra_cost"("tenant_id", "company_id", "recurring_title_id");
ALTER TABLE "vehicle_extra_cost" ADD CONSTRAINT "vehicle_extra_cost_recurring_title_fkey" FOREIGN KEY ("tenant_id", "company_id", "recurring_title_id") REFERENCES "recurring_title"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
