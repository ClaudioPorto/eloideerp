ALTER TYPE "audit_action" ADD VALUE 'CREDIT_CARD_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'CREDIT_CARD_CHANGED';
ALTER TYPE "audit_action" ADD VALUE 'CREDIT_CARD_ARCHIVED';
ALTER TYPE "audit_action" ADD VALUE 'CREDIT_CARD_RESTORED';
ALTER TYPE "audit_action" ADD VALUE 'CARD_INVOICE_PAID';
ALTER TYPE "audit_action" ADD VALUE 'CARD_INVOICE_PAYMENT_REVERSED';

CREATE TABLE "credit_card" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "closing_day" SMALLINT NOT NULL,
  "due_day" SMALLINT NOT NULL,
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "credit_card_pkey" PRIMARY KEY ("tenant_id","id")
);

-- Alvo das referências abaixo. Também atende às consultas por empresa.
CREATE UNIQUE INDEX "credit_card_tenant_id_company_id_id_key" ON "credit_card"("tenant_id", "company_id", "id");
ALTER TABLE "credit_card" ADD CONSTRAINT "credit_card_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "credit_card" ADD CONSTRAINT "credit_card_name" CHECK ("name" <> '' AND "name" = btrim("name"));
ALTER TABLE "credit_card" ADD CONSTRAINT "credit_card_days" CHECK ("closing_day" BETWEEN 1 AND 31 AND "due_day" BETWEEN 1 AND 31);

-- O nome não se repete entre os ativos. Arquivar libera o nome.
CREATE UNIQUE INDEX "credit_card_active_name" ON "credit_card"("tenant_id", "company_id", lower("name"))
  WHERE "archived_at" IS NULL;

ALTER TABLE "credit_card" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "credit_card" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "credit_card"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());
GRANT SELECT, INSERT, UPDATE ("name", "closing_day", "due_day", "archived_at") ON "credit_card" TO eloide_app;

-- Compra no cartão: um valor a pagar que vence junto com a fatura.
ALTER TABLE "financial_title" ADD COLUMN "card_id" UUID;
ALTER TABLE "financial_title" ADD CONSTRAINT "financial_title_card_expense" CHECK ("card_id" IS NULL OR "kind" = 'EXPENSE');
CREATE INDEX "financial_title_tenant_id_card_id_due_date_idx" ON "financial_title"("tenant_id", "card_id", "due_date");
ALTER TABLE "financial_title" ADD CONSTRAINT "financial_title_card_fkey" FOREIGN KEY ("tenant_id", "company_id", "card_id") REFERENCES "credit_card"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Pagamento de uma fatura: reúne as baixas das compras dela. A correção é por estorno delas.
CREATE TABLE "card_invoice_payment" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "card_id" UUID NOT NULL,
  "due_date" DATE NOT NULL,
  "account_id" UUID NOT NULL,
  "amount" DECIMAL(15,2) NOT NULL,
  "payment_date" DATE NOT NULL,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "card_invoice_payment_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE UNIQUE INDEX "card_invoice_payment_entry_key" ON "card_invoice_payment"("tenant_id", "company_id", "id", "account_id", "payment_date");
CREATE INDEX "card_invoice_payment_tenant_id_card_id_idx" ON "card_invoice_payment"("tenant_id", "card_id");
ALTER TABLE "card_invoice_payment" ADD CONSTRAINT "card_invoice_payment_card_fkey" FOREIGN KEY ("tenant_id", "company_id", "card_id") REFERENCES "credit_card"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "card_invoice_payment" ADD CONSTRAINT "card_invoice_payment_account_fkey" FOREIGN KEY ("tenant_id", "company_id", "account_id") REFERENCES "financial_account"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "card_invoice_payment" ADD CONSTRAINT "card_invoice_payment_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "card_invoice_payment" ADD CONSTRAINT "card_invoice_payment_amount" CHECK ("amount" > 0);

ALTER TABLE "card_invoice_payment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "card_invoice_payment" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "card_invoice_payment"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());
GRANT SELECT, INSERT ON "card_invoice_payment" TO eloide_app;

-- A chave garante que a conta e a data da baixa sejam as do pagamento da fatura.
ALTER TABLE "financial_entry" ADD COLUMN "invoice_payment_id" UUID;
ALTER TABLE "financial_entry" ADD CONSTRAINT "financial_entry_invoice_title" CHECK ("invoice_payment_id" IS NULL OR "title_id" IS NOT NULL);
CREATE INDEX "financial_entry_tenant_id_invoice_payment_id_idx" ON "financial_entry"("tenant_id", "invoice_payment_id");
ALTER TABLE "financial_entry" ADD CONSTRAINT "financial_entry_invoice_payment_fkey" FOREIGN KEY ("tenant_id", "company_id", "invoice_payment_id", "account_id", "payment_date") REFERENCES "card_invoice_payment"("tenant_id", "company_id", "id", "account_id", "payment_date") ON DELETE RESTRICT ON UPDATE CASCADE;
