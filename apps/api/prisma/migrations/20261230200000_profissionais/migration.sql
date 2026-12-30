ALTER TYPE "audit_action" ADD VALUE 'PROFESSIONAL_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'PROFESSIONAL_CHANGED';
ALTER TYPE "audit_action" ADD VALUE 'PROFESSIONAL_ARCHIVED';
ALTER TYPE "audit_action" ADD VALUE 'PROFESSIONAL_RESTORED';

-- Quem atende na empresa. Não é quem usa o sistema: não tem senha nem acesso.
CREATE TABLE "professional" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "specialty" TEXT,
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "professional_pkey" PRIMARY KEY ("tenant_id","id")
);

-- Alvo da referência do compromisso, abaixo. Também atende às consultas por empresa.
CREATE UNIQUE INDEX "professional_tenant_id_company_id_id_key" ON "professional"("tenant_id", "company_id", "id");

ALTER TABLE "professional" ADD CONSTRAINT "professional_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "professional" ADD CONSTRAINT "professional_name" CHECK ("name" <> '' AND "name" = btrim("name"));
ALTER TABLE "professional" ADD CONSTRAINT "professional_specialty" CHECK ("specialty" <> '');

-- O nome não se repete entre os ativos. Arquivar o libera.
CREATE UNIQUE INDEX "professional_active_name" ON "professional"("tenant_id", "company_id", lower("name"))
  WHERE "archived_at" IS NULL;

ALTER TABLE "professional" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "professional" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "professional"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Sem DELETE: quem já atendeu alguém não pode sumir.
GRANT SELECT, INSERT, UPDATE ("name", "specialty", "archived_at") ON "professional" TO eloide_app;

-- De quem é o horário. Os antigos continuam com o nome escrito em "assignee".
ALTER TABLE "appointment" ADD COLUMN "professional_id" UUID;

CREATE INDEX "appointment_tenant_id_professional_id_idx" ON "appointment"("tenant_id", "professional_id");

ALTER TABLE "appointment" ADD CONSTRAINT "appointment_professional_fkey" FOREIGN KEY ("tenant_id", "company_id", "professional_id") REFERENCES "professional"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Quem atende está no cadastro ou escrito, nunca nos dois.
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_one_assignee" CHECK ("professional_id" IS NULL OR "assignee" IS NULL);

GRANT UPDATE ("professional_id") ON "appointment" TO eloide_app;
