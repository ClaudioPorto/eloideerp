ALTER TYPE "audit_action" ADD VALUE 'FINANCIAL_TITLE_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'FINANCIAL_TITLE_CANCELLED';

CREATE TABLE "financial_title" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "category_id" UUID NOT NULL,
  "kind" "financial_category_kind" NOT NULL,
  "amount" DECIMAL(15,2) NOT NULL,
  "description" TEXT NOT NULL,
  "competence_date" DATE NOT NULL,
  "due_date" DATE NOT NULL,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "financial_title_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE TABLE "financial_title_cancellation" (
  "tenant_id" UUID NOT NULL,
  "title_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "financial_title_cancellation_pkey" PRIMARY KEY ("tenant_id","title_id")
);

CREATE INDEX "financial_title_tenant_id_company_id_due_date_idx" ON "financial_title"("tenant_id", "company_id", "due_date");

CREATE INDEX "financial_title_tenant_id_category_id_idx" ON "financial_title"("tenant_id", "category_id");

-- Alvo da referência da baixa, abaixo.
CREATE UNIQUE INDEX "financial_title_settlement_key" ON "financial_title"("tenant_id", "company_id", "id", "category_id", "kind", "competence_date");

ALTER TABLE "financial_title" ADD CONSTRAINT "financial_title_category_fkey" FOREIGN KEY ("tenant_id", "company_id", "category_id", "kind") REFERENCES "financial_category"("tenant_id", "company_id", "id", "kind") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_title" ADD CONSTRAINT "financial_title_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_title_cancellation" ADD CONSTRAINT "financial_title_cancellation_tenant_id_title_id_fkey" FOREIGN KEY ("tenant_id", "title_id") REFERENCES "financial_title"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_title_cancellation" ADD CONSTRAINT "financial_title_cancellation_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_title" ADD CONSTRAINT "financial_title_amount" CHECK ("amount" > 0);
ALTER TABLE "financial_title" ADD CONSTRAINT "financial_title_description" CHECK (btrim("description") <> '');
ALTER TABLE "financial_title_cancellation" ADD CONSTRAINT "financial_title_cancellation_reason" CHECK (btrim("reason") <> '');

-- A baixa é um lançamento ligado ao título, com a mesma categoria, o mesmo tipo e a mesma
-- competência. Assim, o resultado pode contar o título e ignorar as baixas, sem somar em dobro.
ALTER TABLE "financial_entry" ADD COLUMN "title_id" UUID;

CREATE INDEX "financial_entry_tenant_id_title_id_idx" ON "financial_entry"("tenant_id", "title_id");

ALTER TABLE "financial_entry" ADD CONSTRAINT "financial_entry_title_fkey" FOREIGN KEY ("tenant_id", "company_id", "title_id", "category_id", "kind", "competence_date") REFERENCES "financial_title"("tenant_id", "company_id", "id", "category_id", "kind", "competence_date") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_title" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "financial_title" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "financial_title"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "financial_title_cancellation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "financial_title_cancellation" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "financial_title_cancellation"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Sem UPDATE nem DELETE: um título errado é cancelado, nunca reescrito nem apagado.
GRANT SELECT, INSERT ON "financial_title", "financial_title_cancellation" TO eloide_app;
