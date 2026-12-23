-- Tenant da transação atual. Sem valor definido, retorna NULL e a RLS não mostra nenhuma linha.
CREATE FUNCTION current_tenant_id() RETURNS uuid
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;

CREATE TABLE "tenant" (
  "id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "tenant_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "tenant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant" FORCE ROW LEVEL SECURITY;

CREATE POLICY "tenant_isolation" ON "tenant"
  USING ("id" = current_tenant_id())
  WITH CHECK ("id" = current_tenant_id());

-- Permissões explícitas por tabela: a aplicação não apaga nem altera tenants.
GRANT SELECT, INSERT ON "tenant" TO eloide_app;
