-- Só acrescenta: a versão anterior da API continua funcionando.
ALTER TYPE "audit_action" ADD VALUE 'COMMISSION_PAID';
ALTER TYPE "audit_action" ADD VALUE 'COMMISSION_PAYMENT_CANCELLED';

-- Como o colaborador trabalha com a empresa: CLT, comissão ou aluguel do espaço.
CREATE TYPE "collaborator_bond" AS ENUM ('EMPLOYEE', 'COMMISSION', 'SPACE_RENTAL');

ALTER TABLE "collaborator"
  ADD COLUMN "bond" "collaborator_bond",
  ADD COLUMN "commission_rate" DECIMAL(5,2),
  ADD COLUMN "rented_space" TEXT;

ALTER TABLE "collaborator" ADD CONSTRAINT "collaborator_commission_rate" CHECK ("commission_rate" > 0 AND "commission_rate" <= 100);
ALTER TABLE "collaborator" ADD CONSTRAINT "collaborator_commission" CHECK (
  CASE "bond"
    WHEN 'COMMISSION' THEN "commission_rate" IS NOT NULL
    WHEN 'EMPLOYEE' THEN TRUE
    ELSE "commission_rate" IS NULL
  END
);
ALTER TABLE "collaborator" ADD CONSTRAINT "collaborator_rented_space" CHECK (
  "rented_space" IS NULL OR ("bond" IS NOT DISTINCT FROM 'SPACE_RENTAL' AND btrim("rented_space") <> '')
);

GRANT UPDATE ("bond", "commission_rate", "rented_space") ON "collaborator" TO eloide_app;

-- Pagamento das comissões de um colaborador.
CREATE TABLE "commission_payment" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "collaborator_id" UUID NOT NULL,
  "services" INTEGER NOT NULL,
  "amount" DECIMAL(15,2) NOT NULL,
  "expense_entry_id" UUID,
  "expense_title_id" UUID,
  "cancelled_at" TIMESTAMPTZ(3),
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "commission_payment_pkey" PRIMARY KEY ("tenant_id","id")
);

-- Alvo da referência do agendamento, abaixo.
CREATE UNIQUE INDEX "commission_payment_tenant_id_company_id_id_key" ON "commission_payment"("tenant_id", "company_id", "id");
CREATE UNIQUE INDEX "commission_payment_tenant_id_expense_entry_id_key" ON "commission_payment"("tenant_id", "expense_entry_id");
CREATE UNIQUE INDEX "commission_payment_tenant_id_expense_title_id_key" ON "commission_payment"("tenant_id", "expense_title_id");
CREATE INDEX "commission_payment_tenant_id_collaborator_id_idx" ON "commission_payment"("tenant_id", "collaborator_id");

ALTER TABLE "commission_payment" ADD CONSTRAINT "commission_payment_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "commission_payment" ADD CONSTRAINT "commission_payment_collaborator_fkey" FOREIGN KEY ("tenant_id", "company_id", "collaborator_id") REFERENCES "person"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "commission_payment" ADD CONSTRAINT "commission_payment_tenant_id_expense_entry_id_fkey" FOREIGN KEY ("tenant_id", "expense_entry_id") REFERENCES "financial_entry"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "commission_payment" ADD CONSTRAINT "commission_payment_tenant_id_expense_title_id_fkey" FOREIGN KEY ("tenant_id", "expense_title_id") REFERENCES "financial_title"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "commission_payment" ADD CONSTRAINT "commission_payment_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "commission_payment" ADD CONSTRAINT "commission_payment_services" CHECK ("services" > 0);
ALTER TABLE "commission_payment" ADD CONSTRAINT "commission_payment_amount" CHECK ("amount" > 0);
ALTER TABLE "commission_payment" ADD CONSTRAINT "commission_payment_expense" CHECK (num_nonnulls("expense_entry_id", "expense_title_id") <= 1);

ALTER TABLE "commission_payment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "commission_payment" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "commission_payment"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- O pagamento não muda: desfaz-se e paga-se de novo.
GRANT SELECT, INSERT, UPDATE ("cancelled_at") ON "commission_payment" TO eloide_app;

-- Valor do serviço, percentual de quando foi concluído e o pagamento que o incluiu.
ALTER TABLE "appointment"
  ADD COLUMN "amount" DECIMAL(15,2),
  ADD COLUMN "commission_rate" DECIMAL(5,2),
  ADD COLUMN "commission_payment_id" UUID;
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_amount" CHECK ("amount" > 0);
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_commission_rate" CHECK ("commission_rate" > 0 AND "commission_rate" <= 100);
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_commission_payment_fkey" FOREIGN KEY ("tenant_id", "company_id", "commission_payment_id") REFERENCES "commission_payment"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "appointment_tenant_id_commission_payment_id_idx" ON "appointment"("tenant_id", "commission_payment_id");

GRANT UPDATE ("amount", "commission_rate", "commission_payment_id") ON "appointment" TO eloide_app;
