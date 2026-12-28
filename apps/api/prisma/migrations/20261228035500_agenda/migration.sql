ALTER TYPE "audit_action" ADD VALUE 'APPOINTMENT_CREATED';
ALTER TYPE "audit_action" ADD VALUE 'APPOINTMENT_CHANGED';

CREATE TYPE "appointment_status" AS ENUM ('PENDING', 'CONFIRMED', 'DONE', 'MISSED', 'CANCELLED');

-- Compromisso da agenda. O horário é o do relógio de quem marcou, em minutos desde a meia-noite.
CREATE TABLE "appointment" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "contact_id" UUID,
  "title" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "start_minute" INTEGER NOT NULL,
  "end_minute" INTEGER NOT NULL,
  "assignee" TEXT,
  "place" TEXT,
  "notes" TEXT,
  "status" "appointment_status" NOT NULL DEFAULT 'PENDING',
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "appointment_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE INDEX "appointment_tenant_id_company_id_date_idx" ON "appointment"("tenant_id", "company_id", "date");
CREATE INDEX "appointment_tenant_id_contact_id_idx" ON "appointment"("tenant_id", "contact_id");

ALTER TABLE "appointment" ADD CONSTRAINT "appointment_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_contact_fkey" FOREIGN KEY ("tenant_id", "company_id", "contact_id") REFERENCES "contact"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "appointment" ADD CONSTRAINT "appointment_title" CHECK (btrim("title") <> '');
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_time" CHECK (
  "start_minute" >= 0 AND "end_minute" > "start_minute" AND "end_minute" < 1440
);

ALTER TABLE "appointment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "appointment" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "appointment"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Sem DELETE: um compromisso é cancelado, não apagado.
GRANT SELECT, INSERT, UPDATE ("contact_id", "title", "date", "start_minute", "end_minute", "assignee", "place", "notes", "status") ON "appointment" TO eloide_app;
