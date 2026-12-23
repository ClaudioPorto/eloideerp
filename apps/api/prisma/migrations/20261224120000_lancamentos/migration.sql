ALTER TYPE "audit_action" ADD VALUE 'FINANCIAL_ENTRY_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'FINANCIAL_ENTRY_REVERSED';

CREATE TABLE "financial_entry" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "category_id" UUID NOT NULL,
  "kind" "financial_category_kind" NOT NULL,
  "amount" DECIMAL(15,2) NOT NULL,
  "description" TEXT NOT NULL,
  "competence_date" DATE NOT NULL,
  "payment_date" DATE NOT NULL,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "financial_entry_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE TABLE "financial_entry_reversal" (
  "tenant_id" UUID NOT NULL,
  "entry_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  -- Uma linha por lançamento: não há como estornar duas vezes.
  CONSTRAINT "financial_entry_reversal_pkey" PRIMARY KEY ("tenant_id","entry_id")
);

CREATE INDEX "financial_entry_tenant_id_company_id_payment_date_idx" ON "financial_entry"("tenant_id", "company_id", "payment_date");

CREATE INDEX "financial_entry_tenant_id_account_id_idx" ON "financial_entry"("tenant_id", "account_id");

CREATE INDEX "financial_entry_tenant_id_category_id_idx" ON "financial_entry"("tenant_id", "category_id");

-- Alvos das referências abaixo: a conta e a categoria precisam ser da mesma empresa do
-- lançamento, e a categoria, do mesmo tipo.
CREATE UNIQUE INDEX "financial_account_tenant_id_company_id_id_key" ON "financial_account"("tenant_id", "company_id", "id");

CREATE UNIQUE INDEX "financial_category_tenant_id_company_id_id_kind_key" ON "financial_category"("tenant_id", "company_id", "id", "kind");

ALTER TABLE "financial_entry" ADD CONSTRAINT "financial_entry_account_fkey" FOREIGN KEY ("tenant_id", "company_id", "account_id") REFERENCES "financial_account"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_entry" ADD CONSTRAINT "financial_entry_category_fkey" FOREIGN KEY ("tenant_id", "company_id", "category_id", "kind") REFERENCES "financial_category"("tenant_id", "company_id", "id", "kind") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_entry" ADD CONSTRAINT "financial_entry_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_entry_reversal" ADD CONSTRAINT "financial_entry_reversal_tenant_id_entry_id_fkey" FOREIGN KEY ("tenant_id", "entry_id") REFERENCES "financial_entry"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_entry_reversal" ADD CONSTRAINT "financial_entry_reversal_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_entry" ADD CONSTRAINT "financial_entry_amount" CHECK ("amount" > 0);
ALTER TABLE "financial_entry" ADD CONSTRAINT "financial_entry_description" CHECK (btrim("description") <> '');
ALTER TABLE "financial_entry_reversal" ADD CONSTRAINT "financial_entry_reversal_reason" CHECK (btrim("reason") <> '');

ALTER TABLE "financial_entry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "financial_entry" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "financial_entry"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "financial_entry_reversal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "financial_entry_reversal" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "financial_entry_reversal"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Sem UPDATE nem DELETE: um lançamento errado é estornado, nunca reescrito nem apagado.
GRANT SELECT, INSERT ON "financial_entry", "financial_entry_reversal" TO eloide_app;
