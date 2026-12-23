CREATE TYPE "capability" AS ENUM ('COMPANY');

CREATE TYPE "audit_action" AS ENUM ('COMPANY_REGISTERED', 'COMPANY_PROFILE_CHANGED');

CREATE TABLE "tenant_capability" (
  "tenant_id" UUID NOT NULL,
  "capability" "capability" NOT NULL,
  "enabled_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "tenant_capability_pkey" PRIMARY KEY ("tenant_id","capability")
);

CREATE TABLE "tenant_entitlement" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "capability" "capability" NOT NULL,
  "valid_from" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "valid_to" TIMESTAMPTZ(3),

  CONSTRAINT "tenant_entitlement_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE TABLE "audit_event" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "action" "audit_action" NOT NULL,
  "user_id" UUID NOT NULL,
  "subject_id" UUID NOT NULL,
  "request_id" UUID NOT NULL,
  "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "audit_event_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE INDEX "tenant_entitlement_tenant_id_capability_idx" ON "tenant_entitlement"("tenant_id", "capability");

CREATE INDEX "audit_event_tenant_id_occurred_at_idx" ON "audit_event"("tenant_id", "occurred_at");

ALTER TABLE "tenant_capability" ADD CONSTRAINT "tenant_capability_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tenant_entitlement" ADD CONSTRAINT "tenant_entitlement_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tenant_entitlement" ADD CONSTRAINT "tenant_entitlement_period"
  CHECK ("valid_to" > "valid_from");

-- Tenants que já existem recebem os recursos básicos. A RLS também vale para o dono da tabela;
-- ela é suspensa só para ele, só nesta leitura e dentro desta transação.
ALTER TABLE "tenant" NO FORCE ROW LEVEL SECURITY;
INSERT INTO "tenant_capability" ("tenant_id", "capability") SELECT "id", 'COMPANY' FROM "tenant";
INSERT INTO "tenant_entitlement" ("tenant_id", "id", "capability")
  SELECT "id", gen_random_uuid(), 'COMPANY' FROM "tenant";
ALTER TABLE "tenant" FORCE ROW LEVEL SECURITY;

ALTER TABLE "tenant_capability" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_capability" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "tenant_capability"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "tenant_entitlement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_entitlement" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "tenant_entitlement"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "audit_event" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_event" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "audit_event"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Sem UPDATE nem DELETE: a aplicação não altera nem apaga estes registros.
GRANT SELECT, INSERT ON "tenant_capability", "tenant_entitlement", "audit_event" TO eloide_app;
