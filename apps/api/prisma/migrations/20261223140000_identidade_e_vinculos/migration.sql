-- Usuário da transação atual. Sem valor definido, retorna NULL e a RLS não mostra nenhuma linha.
CREATE FUNCTION current_user_id() RETURNS uuid
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

CREATE SCHEMA "identity";

CREATE TYPE "membership_role" AS ENUM ('OWNER', 'MEMBER');

CREATE TABLE "membership" (
  "tenant_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "role" "membership_role" NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "membership_pkey" PRIMARY KEY ("tenant_id","user_id")
);

CREATE TABLE "identity"."user" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "email_verified" BOOLEAN NOT NULL DEFAULT false,
  "image" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "identity"."session" (
  "id" UUID NOT NULL,
  "token" TEXT NOT NULL,
  "user_id" UUID NOT NULL,
  "active_tenant_id" UUID,
  "ip_address" TEXT,
  "user_agent" TEXT,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "identity"."account" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "account_id" TEXT NOT NULL,
  "provider_id" TEXT NOT NULL,
  "password" TEXT,
  "access_token" TEXT,
  "refresh_token" TEXT,
  "id_token" TEXT,
  "access_token_expires_at" TIMESTAMPTZ(3),
  "refresh_token_expires_at" TIMESTAMPTZ(3),
  "scope" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "identity"."verification" (
  "id" UUID NOT NULL,
  "identifier" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "verification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "identity"."rate_limit" (
  "id" UUID NOT NULL,
  "key" TEXT NOT NULL,
  "count" INTEGER NOT NULL,
  "last_request" BIGINT NOT NULL,

  CONSTRAINT "rate_limit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "membership_user_id_idx" ON "membership"("user_id");

CREATE UNIQUE INDEX "user_email_key" ON "identity"."user"("email");

CREATE UNIQUE INDEX "session_token_key" ON "identity"."session"("token");

CREATE INDEX "session_user_id_idx" ON "identity"."session"("user_id");

CREATE INDEX "account_user_id_idx" ON "identity"."account"("user_id");

CREATE UNIQUE INDEX "account_provider_id_account_id_key" ON "identity"."account"("provider_id", "account_id");

CREATE INDEX "verification_identifier_idx" ON "identity"."verification"("identifier");

CREATE UNIQUE INDEX "rate_limit_key_key" ON "identity"."rate_limit"("key");

ALTER TABLE "membership" ADD CONSTRAINT "membership_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "membership" ADD CONSTRAINT "membership_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "identity"."session" ADD CONSTRAINT "session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "identity"."session" ADD CONSTRAINT "session_active_tenant_id_fkey" FOREIGN KEY ("active_tenant_id") REFERENCES "tenant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "identity"."account" ADD CONSTRAINT "account_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."user"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "membership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "membership" FORCE ROW LEVEL SECURITY;

-- O usuário precisa ver os próprios vínculos antes de existir um tenant na transação.
CREATE POLICY "membership_read" ON "membership" FOR SELECT
  USING ("tenant_id" = current_tenant_id() OR "user_id" = current_user_id());

-- Só se cria vínculo dentro do tenant: conhecer o próprio usuário não basta.
CREATE POLICY "membership_create" ON "membership" FOR INSERT
  WITH CHECK ("tenant_id" = current_tenant_id());

GRANT SELECT, INSERT ON "membership" TO eloide_app;

-- As tabelas de identidade não pertencem a um tenant: a mesma pessoa pode participar de vários,
-- e o login acontece antes de haver tenant. Por isso não têm tenant_id nem RLS; ficam em um
-- schema separado, que somente o módulo de identidade acessa.
GRANT USAGE ON SCHEMA "identity" TO eloide_app;
GRANT SELECT, INSERT, UPDATE ON "identity"."user", "identity"."account" TO eloide_app;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON "identity"."session", "identity"."verification", "identity"."rate_limit" TO eloide_app;
