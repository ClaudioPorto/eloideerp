ALTER TYPE "audit_action" ADD VALUE 'DATA_EXPORTED';
ALTER TYPE "audit_action" ADD VALUE 'DELETION_REQUESTED';
ALTER TYPE "audit_action" ADD VALUE 'DELETION_REQUEST_CANCELLED';

CREATE TABLE "deletion_request" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "requested_by" UUID NOT NULL,
  "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cancelled_by" UUID,
  "cancelled_at" TIMESTAMPTZ(3),

  CONSTRAINT "deletion_request_pkey" PRIMARY KEY ("tenant_id","id")
);

ALTER TABLE "deletion_request" ADD CONSTRAINT "deletion_request_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "deletion_request" ADD CONSTRAINT "deletion_request_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "deletion_request" ADD CONSTRAINT "deletion_request_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "deletion_request"
  ADD CONSTRAINT "deletion_request_cancelled" CHECK (("cancelled_by" IS NULL) = ("cancelled_at" IS NULL));

-- Um pedido aberto por cliente, mesmo com dois envios ao mesmo tempo.
CREATE UNIQUE INDEX "deletion_request_open" ON "deletion_request" ("tenant_id") WHERE "cancelled_at" IS NULL;

ALTER TABLE "deletion_request" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "deletion_request" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "deletion_request"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Desistir preenche o fim; a linha e a autoria do pedido ficam.
GRANT SELECT, INSERT, UPDATE ("cancelled_by", "cancelled_at") ON "deletion_request" TO eloide_app;
