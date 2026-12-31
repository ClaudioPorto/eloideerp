ALTER TYPE "audit_action" ADD VALUE 'BANK_STATEMENT_IMPORTED';
ALTER TYPE "audit_action" ADD VALUE 'BANK_STATEMENT_DELETED';
ALTER TYPE "audit_action" ADD VALUE 'BANK_LINES_RECONCILED';
ALTER TYPE "audit_action" ADD VALUE 'BANK_LINE_IGNORED';
ALTER TYPE "audit_action" ADD VALUE 'BANK_LINE_REOPENED';

-- Extrato importado para uma conta. O arquivo não é guardado.
CREATE TABLE "bank_statement" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "start_date" DATE NOT NULL,
  "end_date" DATE NOT NULL,
  "balance" DECIMAL(15,2),
  "balance_date" DATE,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "bank_statement_pkey" PRIMARY KEY ("tenant_id","id")
);

-- O que a linha é no financeiro fica em uma das três referências, ou em nenhuma.
CREATE TABLE "bank_statement_line" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "statement_id" UUID NOT NULL,
  "date" DATE NOT NULL,
  "amount" DECIMAL(15,2) NOT NULL,
  "description" TEXT NOT NULL,
  "occurrence" INTEGER NOT NULL,
  "entry_id" UUID,
  "transfer_id" UUID,
  "invoice_payment_id" UUID,
  "ignored_at" TIMESTAMPTZ(3),

  CONSTRAINT "bank_statement_line_pkey" PRIMARY KEY ("tenant_id","id")
);
CREATE UNIQUE INDEX "bank_statement_tenant_id_company_id_account_id_id_key" ON "bank_statement"("tenant_id", "company_id", "account_id", "id");
CREATE INDEX "bank_statement_line_tenant_id_statement_id_idx" ON "bank_statement_line"("tenant_id", "statement_id");
-- A mesma linha não entra de novo quando dois extratos têm dias em comum.
CREATE UNIQUE INDEX "bank_statement_line_once_key" ON "bank_statement_line"("tenant_id", "account_id", "date", "amount", "description", "occurrence");
CREATE UNIQUE INDEX "bank_statement_line_tenant_id_account_id_entry_id_key" ON "bank_statement_line"("tenant_id", "account_id", "entry_id");
CREATE UNIQUE INDEX "bank_statement_line_tenant_id_account_id_transfer_id_key" ON "bank_statement_line"("tenant_id", "account_id", "transfer_id");
CREATE UNIQUE INDEX "bank_statement_line_tenant_id_account_id_invoice_payment_id_key" ON "bank_statement_line"("tenant_id", "account_id", "invoice_payment_id");
ALTER TABLE "bank_statement" ADD CONSTRAINT "bank_statement_account_fkey" FOREIGN KEY ("tenant_id", "company_id", "account_id") REFERENCES "financial_account"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bank_statement" ADD CONSTRAINT "bank_statement_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bank_statement_line" ADD CONSTRAINT "bank_statement_line_statement_fkey" FOREIGN KEY ("tenant_id", "company_id", "account_id", "statement_id") REFERENCES "bank_statement"("tenant_id", "company_id", "account_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bank_statement_line" ADD CONSTRAINT "bank_statement_line_tenant_id_entry_id_fkey" FOREIGN KEY ("tenant_id", "entry_id") REFERENCES "financial_entry"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bank_statement_line" ADD CONSTRAINT "bank_statement_line_tenant_id_transfer_id_fkey" FOREIGN KEY ("tenant_id", "transfer_id") REFERENCES "financial_transfer"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bank_statement_line" ADD CONSTRAINT "bank_statement_line_tenant_id_invoice_payment_id_fkey" FOREIGN KEY ("tenant_id", "invoice_payment_id") REFERENCES "card_invoice_payment"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "bank_statement" ADD CONSTRAINT "bank_statement_period" CHECK ("start_date" <= "end_date");
ALTER TABLE "bank_statement" ADD CONSTRAINT "bank_statement_balance" CHECK (
  num_nonnulls("balance", "balance_date") <> 1
);
ALTER TABLE "bank_statement_line" ADD CONSTRAINT "bank_statement_line_values" CHECK (
  "amount" <> 0 AND "occurrence" > 0 AND btrim("description") <> ''
);
ALTER TABLE "bank_statement_line" ADD CONSTRAINT "bank_statement_line_one_answer" CHECK (
  num_nonnulls("entry_id", "transfer_id", "invoice_payment_id", "ignored_at") <= 1
);

ALTER TABLE "bank_statement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bank_statement" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "bank_statement"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "bank_statement_line" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bank_statement_line" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "bank_statement_line"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- O extrato é uma cópia do que o banco diz, e não um registro financeiro: importado na conta errada,
-- pode ser apagado. O que ele diz não muda, só a resposta de cada linha.
GRANT SELECT, INSERT, DELETE ON "bank_statement", "bank_statement_line" TO eloide_app;
GRANT UPDATE ("entry_id", "transfer_id", "invoice_payment_id", "ignored_at")
  ON "bank_statement_line" TO eloide_app;
