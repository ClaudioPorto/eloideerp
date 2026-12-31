-- O dono do MEI como colaborador, com o dia do salário e o dinheiro reservado para os encargos.
-- Só acrescenta: a versão anterior da API continua funcionando.
ALTER TYPE "collaborator_bond" ADD VALUE 'OWNER';
ALTER TYPE "audit_action" ADD VALUE 'OWNER_PAY_CHANGED';
ALTER TYPE "audit_action" ADD VALUE 'RESERVE_USED';
ALTER TYPE "audit_action" ADD VALUE 'RESERVE_RELEASED';

CREATE TYPE "reserve_kind" AS ENUM ('THIRTEENTH', 'VACATION', 'DAS');

-- Quem é o dono e quando recebe. O salário e os dias de trabalho continuam em driver_goal.
CREATE TABLE "owner_pay" (
  "tenant_id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "person_id" UUID NOT NULL,
  "pay_day" SMALLINT NOT NULL,
  "recurring_title_id" UUID,
  "salary_from" DATE NOT NULL,
  "next_reserve_on" DATE NOT NULL,

  CONSTRAINT "owner_pay_pkey" PRIMARY KEY ("tenant_id", "company_id")
);

CREATE UNIQUE INDEX "owner_pay_tenant_id_company_id_person_id_key" ON "owner_pay"("tenant_id", "company_id", "person_id");
CREATE UNIQUE INDEX "owner_pay_tenant_id_company_id_recurring_title_id_key" ON "owner_pay"("tenant_id", "company_id", "recurring_title_id");

ALTER TABLE "owner_pay" ADD CONSTRAINT "owner_pay_goal_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "driver_goal"("tenant_id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "owner_pay" ADD CONSTRAINT "owner_pay_person_fkey" FOREIGN KEY ("tenant_id", "company_id", "person_id") REFERENCES "person"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "owner_pay" ADD CONSTRAINT "owner_pay_recurring_title_fkey" FOREIGN KEY ("tenant_id", "company_id", "recurring_title_id") REFERENCES "recurring_title"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Até 28, para o dia existir em todos os meses.
ALTER TABLE "owner_pay" ADD CONSTRAINT "owner_pay_day" CHECK ("pay_day" BETWEEN 1 AND 28);

ALTER TABLE "owner_pay" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "owner_pay" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "owner_pay"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

GRANT SELECT, INSERT, UPDATE ("person_id", "pay_day", "recurring_title_id", "salary_from", "next_reserve_on") ON "owner_pay" TO eloide_app;

-- O que foi guardado (positivo) e o que saiu da reserva (negativo).
CREATE TABLE "reserve_movement" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "kind" "reserve_kind" NOT NULL,
  "amount" DECIMAL(15,2) NOT NULL,
  "moved_on" DATE NOT NULL,
  "expense_entry_id" UUID,
  "created_by" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "reserve_movement_pkey" PRIMARY KEY ("tenant_id", "id")
);

CREATE UNIQUE INDEX "reserve_movement_tenant_id_expense_entry_id_key" ON "reserve_movement"("tenant_id", "expense_entry_id");
CREATE INDEX "reserve_movement_tenant_id_company_id_moved_on_idx" ON "reserve_movement"("tenant_id", "company_id", "moved_on");

ALTER TABLE "reserve_movement" ADD CONSTRAINT "reserve_movement_owner_pay_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "owner_pay"("tenant_id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reserve_movement" ADD CONSTRAINT "reserve_movement_expense_entry_fkey" FOREIGN KEY ("tenant_id", "expense_entry_id") REFERENCES "financial_entry"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reserve_movement" ADD CONSTRAINT "reserve_movement_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- O sistema guarda; só uma pessoa tira. A despesa é sempre de uma saída.
ALTER TABLE "reserve_movement" ADD CONSTRAINT "reserve_movement_amount" CHECK (
  ("amount" > 0 AND "created_by" IS NULL AND "expense_entry_id" IS NULL)
  OR ("amount" < 0 AND "created_by" IS NOT NULL)
);

ALTER TABLE "reserve_movement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reserve_movement" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "reserve_movement"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- O que foi gravado não muda. Estornar a despesa devolve o valor à reserva.
GRANT SELECT, INSERT ON "reserve_movement" TO eloide_app;
