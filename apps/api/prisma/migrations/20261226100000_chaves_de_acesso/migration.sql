CREATE TABLE "identity"."passkey" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "name" TEXT,
  "credential_id" TEXT NOT NULL,
  "public_key" TEXT NOT NULL,
  "counter" INTEGER NOT NULL,
  "device_type" TEXT NOT NULL,
  "backed_up" BOOLEAN NOT NULL,
  "transports" TEXT,
  "aaguid" TEXT,
  "created_at" TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "passkey_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "passkey_credential_id_key" ON "identity"."passkey"("credential_id");

CREATE INDEX "passkey_user_id_idx" ON "identity"."passkey"("user_id");

ALTER TABLE "identity"."passkey" ADD CONSTRAINT "passkey_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Como as outras tabelas de identidade, não pertence a um tenant e não tem RLS.
GRANT SELECT, INSERT, UPDATE, DELETE ON "identity"."passkey" TO eloide_app;
