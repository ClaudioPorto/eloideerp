ALTER TYPE "audit_action" ADD VALUE 'FINANCIAL_ENTRY_EDITED';
ALTER TYPE "audit_action" ADD VALUE 'FINANCIAL_TITLE_EDITED';
ALTER TYPE "audit_action" ADD VALUE 'CARD_INVOICE_PAYMENT_EDITED';

-- O que o registro tinha antes de cada edição. Nada se perde, e ninguém pode reescrever.
CREATE TABLE "financial_edit" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "entry_id" UUID,
  "title_id" UUID,
  "invoice_payment_id" UUID,
  "account_id" UUID,
  "category_id" UUID,
  "contact_id" UUID,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "financial_edit_pkey" PRIMARY KEY ("tenant_id","id"),
  CONSTRAINT "financial_edit_subject" CHECK (num_nonnulls("entry_id", "title_id", "invoice_payment_id") = 1)
);

CREATE INDEX "financial_edit_tenant_id_entry_id_idx" ON "financial_edit"("tenant_id", "entry_id");
CREATE INDEX "financial_edit_tenant_id_title_id_idx" ON "financial_edit"("tenant_id", "title_id");
CREATE INDEX "financial_edit_tenant_id_invoice_payment_id_idx" ON "financial_edit"("tenant_id", "invoice_payment_id");

ALTER TABLE "financial_edit" ADD CONSTRAINT "financial_edit_entry_fkey" FOREIGN KEY ("tenant_id", "entry_id") REFERENCES "financial_entry"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_edit" ADD CONSTRAINT "financial_edit_title_fkey" FOREIGN KEY ("tenant_id", "title_id") REFERENCES "financial_title"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_edit" ADD CONSTRAINT "financial_edit_invoice_payment_fkey" FOREIGN KEY ("tenant_id", "invoice_payment_id") REFERENCES "card_invoice_payment"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_edit" ADD CONSTRAINT "financial_edit_account_fkey" FOREIGN KEY ("tenant_id", "account_id") REFERENCES "financial_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_edit" ADD CONSTRAINT "financial_edit_category_fkey" FOREIGN KEY ("tenant_id", "category_id") REFERENCES "financial_category"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_edit" ADD CONSTRAINT "financial_edit_contact_fkey" FOREIGN KEY ("tenant_id", "contact_id") REFERENCES "contact"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_edit" ADD CONSTRAINT "financial_edit_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_edit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "financial_edit" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "financial_edit"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

GRANT SELECT, INSERT ON "financial_edit" TO eloide_app;

-- Valor, datas e tipo continuam imutáveis. As baixas acompanham a categoria do título, e as
-- compras acompanham a conta do pagamento da fatura, pelas chaves estrangeiras em cascata.
GRANT UPDATE ("account_id", "category_id", "contact_id") ON "financial_entry" TO eloide_app;
GRANT UPDATE ("category_id", "contact_id") ON "financial_title" TO eloide_app;
GRANT UPDATE ("account_id") ON "card_invoice_payment" TO eloide_app;
