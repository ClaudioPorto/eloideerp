ALTER TYPE "audit_action" ADD VALUE 'AGREEMENT_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'AGREEMENT_CHANGED';
ALTER TYPE "audit_action" ADD VALUE 'AGREEMENT_ENDED';
ALTER TYPE "audit_action" ADD VALUE 'AGREEMENT_REOPENED';

CREATE TYPE "agreement_party" AS ENUM ('CUSTOMER', 'SUPPLIER');
CREATE TYPE "agreement_kind" AS ENUM ('SERVICE', 'MAINTENANCE', 'SUPPLY', 'RENTAL', 'LICENSE', 'WARRANTY', 'OTHER');
CREATE TYPE "agreement_billing" AS ENUM ('TOTAL', 'MONTHLY');

-- Contrato ou garantia com um cliente ou fornecedor. A tabela "contract" é outra coisa: o contrato
-- do cliente com o EloideERP.
CREATE TABLE "agreement" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "number" INTEGER NOT NULL,
  "party" "agreement_party" NOT NULL,
  "contact_id" UUID NOT NULL,
  "kind" "agreement_kind" NOT NULL,
  "description" TEXT NOT NULL,
  "start_date" DATE NOT NULL,
  "end_date" DATE,
  "warranty_until" DATE,
  "amount" DECIMAL(15,2),
  "billing" "agreement_billing",
  "notes" TEXT,
  "ended_at" TIMESTAMPTZ(3),
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "agreement_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE UNIQUE INDEX "agreement_tenant_id_company_id_number_key" ON "agreement"("tenant_id", "company_id", "number");
CREATE INDEX "agreement_tenant_id_contact_id_idx" ON "agreement"("tenant_id", "contact_id");

ALTER TABLE "agreement" ADD CONSTRAINT "agreement_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "agreement" ADD CONSTRAINT "agreement_contact_fkey" FOREIGN KEY ("tenant_id", "company_id", "contact_id") REFERENCES "contact"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "agreement" ADD CONSTRAINT "agreement_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "agreement" ADD CONSTRAINT "agreement_number" CHECK ("number" > 0);
ALTER TABLE "agreement" ADD CONSTRAINT "agreement_description" CHECK (btrim("description") <> '');
ALTER TABLE "agreement" ADD CONSTRAINT "agreement_dates" CHECK (
  "end_date" >= "start_date" AND "warranty_until" >= "start_date"
);
ALTER TABLE "agreement" ADD CONSTRAINT "agreement_amount" CHECK (
  "amount" >= 0 AND ("amount" IS NULL) = ("billing" IS NULL)
);
-- A garantia sozinha termina no último dia dela, e não tem outro término.
ALTER TABLE "agreement" ADD CONSTRAINT "agreement_warranty" CHECK (
  "kind" <> 'WARRANTY' OR ("warranty_until" IS NOT NULL AND "end_date" IS NULL)
);

ALTER TABLE "agreement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agreement" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "agreement"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Sem DELETE: um contrato é encerrado, não apagado.
GRANT SELECT, INSERT, UPDATE ("party", "contact_id", "kind", "description", "start_date", "end_date", "warranty_until", "amount", "billing", "notes", "ended_at") ON "agreement" TO eloide_app;
