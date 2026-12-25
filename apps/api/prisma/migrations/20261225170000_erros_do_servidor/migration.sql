CREATE SCHEMA "operation";

CREATE TABLE "operation"."server_error" (
  "request_id" UUID NOT NULL,
  "method" TEXT NOT NULL,
  "route" TEXT,
  "status" SMALLINT NOT NULL,
  "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "server_error_pkey" PRIMARY KEY ("request_id")
);

CREATE INDEX "server_error_occurred_at_idx" ON "operation"."server_error"("occurred_at");

GRANT USAGE ON SCHEMA "operation" TO eloide_app;
-- A aplicação apaga o que passou de 30 dias.
GRANT SELECT, INSERT, DELETE ON "operation"."server_error" TO eloide_app;

-- A API confere se o banco tem as migrações de que ela precisa. O banco temporário que o Prisma
-- cria para comparar não tem esta tabela.
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    GRANT SELECT ("migration_name", "finished_at", "rolled_back_at") ON "public"."_prisma_migrations" TO eloide_app;
  END IF;
END
$$;
