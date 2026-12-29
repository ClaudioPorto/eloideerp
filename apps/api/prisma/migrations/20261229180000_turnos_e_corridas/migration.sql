ALTER TYPE "audit_action" ADD VALUE 'DRIVER_SHIFT_OPENED';
ALTER TYPE "audit_action" ADD VALUE 'DRIVER_SHIFT_CLOSED';
ALTER TYPE "audit_action" ADD VALUE 'DRIVER_SHIFT_REOPENED';
ALTER TYPE "audit_action" ADD VALUE 'DRIVER_SHIFT_CANCELLED';
ALTER TYPE "audit_action" ADD VALUE 'DRIVER_TRIP_RECORDED';
ALTER TYPE "audit_action" ADD VALUE 'DRIVER_TRIP_CANCELLED';
ALTER TYPE "audit_action" ADD VALUE 'DRIVER_GOAL_CHANGED';

-- Turno de quem dirige: do km em que saiu ao km em que voltou. O km fica nos registros do veículo.
CREATE TABLE "driver_shift" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "vehicle_id" UUID NOT NULL,
  "started_at" TIMESTAMPTZ(3) NOT NULL,
  "start_log_id" UUID NOT NULL,
  "ended_at" TIMESTAMPTZ(3),
  "end_log_id" UUID,
  "cost_per_km" DECIMAL(15,6),
  "variable_cost_per_km" DECIMAL(15,6),
  "sale_entry_id" UUID,
  "sale_title_id" UUID,
  "cancelled_at" TIMESTAMPTZ(3),
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "driver_shift_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE UNIQUE INDEX "driver_shift_tenant_id_company_id_id_key" ON "driver_shift"("tenant_id", "company_id", "id");
CREATE UNIQUE INDEX "driver_shift_tenant_id_sale_entry_id_key" ON "driver_shift"("tenant_id", "sale_entry_id");
CREATE UNIQUE INDEX "driver_shift_tenant_id_sale_title_id_key" ON "driver_shift"("tenant_id", "sale_title_id");
-- Um veículo só faz um turno de cada vez.
CREATE UNIQUE INDEX "driver_shift_one_open" ON "driver_shift"("tenant_id", "vehicle_id") WHERE "ended_at" IS NULL AND "cancelled_at" IS NULL;
CREATE INDEX "driver_shift_tenant_id_vehicle_id_idx" ON "driver_shift"("tenant_id", "vehicle_id");
CREATE INDEX "driver_shift_tenant_id_company_id_started_at_idx" ON "driver_shift"("tenant_id", "company_id", "started_at");
CREATE INDEX "driver_shift_tenant_id_start_log_id_idx" ON "driver_shift"("tenant_id", "start_log_id");
CREATE INDEX "driver_shift_tenant_id_end_log_id_idx" ON "driver_shift"("tenant_id", "end_log_id");
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_period" CHECK ("ended_at" >= "started_at");
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_closing" CHECK (("ended_at" IS NULL) = ("end_log_id" IS NULL));
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_costs" CHECK ("cost_per_km" >= 0 AND "variable_cost_per_km" >= 0);
-- Aberto, o turno ainda não tem custo guardado nem receita. Fechado, tem no máximo uma receita.
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_open" CHECK (
  "ended_at" IS NOT NULL OR num_nonnulls("cost_per_km", "variable_cost_per_km", "sale_entry_id", "sale_title_id") = 0
);
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_sale" CHECK (num_nonnulls("sale_entry_id", "sale_title_id") <= 1);
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_vehicle_fkey" FOREIGN KEY ("tenant_id", "company_id", "vehicle_id") REFERENCES "vehicle"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_tenant_id_start_log_id_fkey" FOREIGN KEY ("tenant_id", "start_log_id") REFERENCES "vehicle_log"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_tenant_id_end_log_id_fkey" FOREIGN KEY ("tenant_id", "end_log_id") REFERENCES "vehicle_log"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_tenant_id_sale_entry_id_fkey" FOREIGN KEY ("tenant_id", "sale_entry_id") REFERENCES "financial_entry"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_tenant_id_sale_title_id_fkey" FOREIGN KEY ("tenant_id", "sale_title_id") REFERENCES "financial_title"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "driver_shift" ADD CONSTRAINT "driver_shift_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Corrida de um turno. Não guarda de onde nem para onde foi.
CREATE TABLE "driver_trip" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "shift_id" UUID NOT NULL,
  "occurred_at" TIMESTAMPTZ(3) NOT NULL,
  "amount" DECIMAL(15,2) NOT NULL,
  "kilometers" DECIMAL(9,3) NOT NULL,
  "cancelled_at" TIMESTAMPTZ(3),
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "driver_trip_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE INDEX "driver_trip_tenant_id_shift_id_idx" ON "driver_trip"("tenant_id", "shift_id");
ALTER TABLE "driver_trip" ADD CONSTRAINT "driver_trip_values" CHECK ("amount" > 0 AND "kilometers" > 0);
ALTER TABLE "driver_trip" ADD CONSTRAINT "driver_trip_shift_fkey" FOREIGN KEY ("tenant_id", "company_id", "shift_id") REFERENCES "driver_shift"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "driver_trip" ADD CONSTRAINT "driver_trip_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Quanto a pessoa quer ganhar por mês dirigindo, além das contas, e em quantos dias.
CREATE TABLE "driver_goal" (
  "tenant_id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "monthly_income" DECIMAL(15,2) NOT NULL,
  "days_per_month" INTEGER NOT NULL,

  CONSTRAINT "driver_goal_pkey" PRIMARY KEY ("tenant_id","company_id")
);

ALTER TABLE "driver_goal" ADD CONSTRAINT "driver_goal_values" CHECK ("monthly_income" >= 0 AND "days_per_month" BETWEEN 1 AND 31);
ALTER TABLE "driver_goal" ADD CONSTRAINT "driver_goal_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "driver_shift" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "driver_shift" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "driver_shift"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "driver_trip" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "driver_trip" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "driver_trip"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "driver_goal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "driver_goal" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "driver_goal"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- O km, o veículo e o início não mudam: cancela-se o turno e abre-se outro.
GRANT SELECT, INSERT, UPDATE ("ended_at", "end_log_id", "cost_per_km", "variable_cost_per_km", "sale_entry_id", "sale_title_id", "cancelled_at") ON "driver_shift" TO eloide_app;
-- A corrida não muda: desfaz-se e registra-se de novo.
GRANT SELECT, INSERT, UPDATE ("cancelled_at") ON "driver_trip" TO eloide_app;
GRANT SELECT, INSERT, UPDATE ("monthly_income", "days_per_month") ON "driver_goal" TO eloide_app;
