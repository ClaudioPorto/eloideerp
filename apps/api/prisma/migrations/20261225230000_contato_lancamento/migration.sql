-- De quem se recebeu ou a quem se pagou. Opcional.
ALTER TABLE "financial_entry" ADD COLUMN "contact_id" UUID;

-- Na baixa de um título, quem vale é o do título: não há dois lugares para divergir.
ALTER TABLE "financial_entry" ADD CONSTRAINT "financial_entry_contact_source"
  CHECK ("title_id" IS NULL OR "contact_id" IS NULL);

CREATE INDEX "financial_entry_tenant_id_contact_id_idx" ON "financial_entry"("tenant_id", "contact_id");

ALTER TABLE "financial_entry" ADD CONSTRAINT "financial_entry_contact_fkey" FOREIGN KEY ("tenant_id", "company_id", "contact_id") REFERENCES "contact"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
