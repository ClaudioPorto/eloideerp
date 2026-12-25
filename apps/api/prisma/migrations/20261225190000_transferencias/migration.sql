ALTER TYPE "audit_action" ADD VALUE 'FINANCIAL_TRANSFER_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'FINANCIAL_TRANSFER_REVERSED';

CREATE TABLE "financial_transfer" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "from_account_id" UUID NOT NULL,
  "to_account_id" UUID NOT NULL,
  "amount" DECIMAL(15,2) NOT NULL,
  "transfer_date" DATE NOT NULL,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "financial_transfer_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE TABLE "financial_transfer_reversal" (
  "tenant_id" UUID NOT NULL,
  "transfer_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  -- Uma linha por transferência: não há como estornar duas vezes.
  CONSTRAINT "financial_transfer_reversal_pkey" PRIMARY KEY ("tenant_id","transfer_id")
);

CREATE INDEX "financial_transfer_tenant_id_company_id_transfer_date_idx" ON "financial_transfer"("tenant_id", "company_id", "transfer_date");

CREATE INDEX "financial_transfer_tenant_id_from_account_id_idx" ON "financial_transfer"("tenant_id", "from_account_id");

CREATE INDEX "financial_transfer_tenant_id_to_account_id_idx" ON "financial_transfer"("tenant_id", "to_account_id");

-- As duas contas precisam ser da mesma empresa da transferência.
ALTER TABLE "financial_transfer" ADD CONSTRAINT "financial_transfer_from_fkey" FOREIGN KEY ("tenant_id", "company_id", "from_account_id") REFERENCES "financial_account"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_transfer" ADD CONSTRAINT "financial_transfer_to_fkey" FOREIGN KEY ("tenant_id", "company_id", "to_account_id") REFERENCES "financial_account"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_transfer" ADD CONSTRAINT "financial_transfer_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_transfer_reversal" ADD CONSTRAINT "financial_transfer_reversal_tenant_id_transfer_id_fkey" FOREIGN KEY ("tenant_id", "transfer_id") REFERENCES "financial_transfer"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_transfer_reversal" ADD CONSTRAINT "financial_transfer_reversal_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_transfer" ADD CONSTRAINT "financial_transfer_amount" CHECK ("amount" > 0);
ALTER TABLE "financial_transfer" ADD CONSTRAINT "financial_transfer_accounts" CHECK ("from_account_id" <> "to_account_id");
ALTER TABLE "financial_transfer_reversal" ADD CONSTRAINT "financial_transfer_reversal_reason" CHECK (btrim("reason") <> '');

ALTER TABLE "financial_transfer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "financial_transfer" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "financial_transfer"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "financial_transfer_reversal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "financial_transfer_reversal" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "financial_transfer_reversal"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Sem UPDATE nem DELETE: uma transferência errada é estornada, nunca reescrita nem apagada.
GRANT SELECT, INSERT ON "financial_transfer", "financial_transfer_reversal" TO eloide_app;
