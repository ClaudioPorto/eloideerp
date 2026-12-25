ALTER TYPE "audit_action" ADD VALUE 'FINANCIAL_INSTALLMENTS_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'FINANCIAL_INSTALLMENTS_CANCELLED';

-- Cada parcela é um título. O parcelamento é identificado pela primeira delas, que aponta para si
-- mesma. Fica vazio no título que não foi parcelado.
ALTER TABLE "financial_title" ADD COLUMN "installment_plan_id" UUID;

CREATE INDEX "financial_title_tenant_id_installment_plan_id_idx" ON "financial_title"("tenant_id", "installment_plan_id");

ALTER TABLE "financial_title" ADD CONSTRAINT "financial_title_tenant_id_installment_plan_id_fkey" FOREIGN KEY ("tenant_id", "installment_plan_id") REFERENCES "financial_title"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
