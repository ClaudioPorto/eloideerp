-- Lucro desejado sobre o custo, da empresa e, se for outro, de cada produto ou serviço.
-- Só acrescenta: a versão anterior da API continua funcionando.
ALTER TYPE "audit_action" ADD VALUE 'PROFIT_GOAL_CHANGED';

CREATE TABLE "profit_goal" (
  "tenant_id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "profit_percent" DECIMAL(6,2) NOT NULL,
  "hours_per_day" DECIMAL(4,2),

  CONSTRAINT "profit_goal_pkey" PRIMARY KEY ("tenant_id", "company_id")
);

ALTER TABLE "profit_goal" ADD CONSTRAINT "profit_goal_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "profit_goal" ADD CONSTRAINT "profit_goal_percent" CHECK ("profit_percent" BETWEEN 0 AND 1000);
ALTER TABLE "profit_goal" ADD CONSTRAINT "profit_goal_hours" CHECK ("hours_per_day" > 0 AND "hours_per_day" <= 24);

ALTER TABLE "profit_goal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "profit_goal" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "profit_goal"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

GRANT SELECT, INSERT, UPDATE ("profit_percent", "hours_per_day") ON "profit_goal" TO eloide_app;

ALTER TABLE "product" ADD COLUMN "profit_percent" DECIMAL(6,2);
ALTER TABLE "product" ADD CONSTRAINT "product_profit_percent" CHECK ("profit_percent" BETWEEN 0 AND 1000);
GRANT UPDATE ("profit_percent") ON "product" TO eloide_app;
