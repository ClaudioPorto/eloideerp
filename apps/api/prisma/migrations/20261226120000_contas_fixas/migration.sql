ALTER TYPE "audit_action" ADD VALUE 'RECURRING_TITLE_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'RECURRING_TITLE_CHANGED';
ALTER TYPE "audit_action" ADD VALUE 'RECURRING_TITLE_ENDED';
ALTER TYPE "audit_action" ADD VALUE 'FINANCIAL_TITLE_CHANGED';

-- Conta fixa: um valor que se repete todo mês. Cada mês vira um título.
CREATE TABLE "recurring_title" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "category_id" UUID NOT NULL,
  "kind" "financial_category_kind" NOT NULL,
  "amount" DECIMAL(15,2) NOT NULL,
  "description" TEXT NOT NULL,
  "start_date" DATE NOT NULL,
  "next_date" DATE NOT NULL,
  "contact_id" UUID,
  "card_id" UUID,
  "ended_at" TIMESTAMPTZ(3),
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "recurring_title_pkey" PRIMARY KEY ("tenant_id","id")
);

-- Alvo da referência do título, abaixo.
CREATE UNIQUE INDEX "recurring_title_tenant_id_company_id_id_key" ON "recurring_title"("tenant_id", "company_id", "id");
CREATE INDEX "recurring_title_tenant_id_company_id_next_date_idx" ON "recurring_title"("tenant_id", "company_id", "next_date");
CREATE INDEX "recurring_title_tenant_id_category_id_idx" ON "recurring_title"("tenant_id", "category_id");
CREATE INDEX "recurring_title_tenant_id_contact_id_idx" ON "recurring_title"("tenant_id", "contact_id");
CREATE INDEX "recurring_title_tenant_id_card_id_idx" ON "recurring_title"("tenant_id", "card_id");

ALTER TABLE "recurring_title" ADD CONSTRAINT "recurring_title_category_fkey" FOREIGN KEY ("tenant_id", "company_id", "category_id", "kind") REFERENCES "financial_category"("tenant_id", "company_id", "id", "kind") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_title" ADD CONSTRAINT "recurring_title_contact_fkey" FOREIGN KEY ("tenant_id", "company_id", "contact_id") REFERENCES "contact"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_title" ADD CONSTRAINT "recurring_title_card_fkey" FOREIGN KEY ("tenant_id", "company_id", "card_id") REFERENCES "credit_card"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_title" ADD CONSTRAINT "recurring_title_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "recurring_title" ADD CONSTRAINT "recurring_title_amount" CHECK ("amount" > 0);
ALTER TABLE "recurring_title" ADD CONSTRAINT "recurring_title_description" CHECK (btrim("description") <> '');
ALTER TABLE "recurring_title" ADD CONSTRAINT "recurring_title_dates" CHECK ("next_date" >= "start_date");
ALTER TABLE "recurring_title" ADD CONSTRAINT "recurring_title_card_expense" CHECK ("card_id" IS NULL OR "kind" = 'EXPENSE');

ALTER TABLE "recurring_title" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recurring_title" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "recurring_title"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Sem DELETE: encerrar não apaga o que ela já criou.
GRANT SELECT, INSERT, UPDATE ("amount", "next_date", "ended_at") ON "recurring_title" TO eloide_app;

ALTER TABLE "financial_title" ADD COLUMN "recurring_title_id" UUID;
ALTER TABLE "financial_title" ADD CONSTRAINT "financial_title_recurring_fkey" FOREIGN KEY ("tenant_id", "company_id", "recurring_title_id") REFERENCES "recurring_title"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "financial_title_tenant_id_recurring_title_id_idx" ON "financial_title"("tenant_id", "recurring_title_id");
