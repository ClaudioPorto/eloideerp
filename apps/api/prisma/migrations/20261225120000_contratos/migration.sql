CREATE TABLE "contract" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "valid_from" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "valid_to" TIMESTAMPTZ(3),
  "ended_at" TIMESTAMPTZ(3),

  CONSTRAINT "contract_pkey" PRIMARY KEY ("tenant_id","id")
);

ALTER TABLE "contract" ADD CONSTRAINT "contract_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contract"
  ADD CONSTRAINT "contract_period" CHECK ("valid_to" > "valid_from"),
  ADD CONSTRAINT "contract_ended" CHECK ("ended_at" >= "valid_from" AND "ended_at" <= coalesce("valid_to", 'infinity')),
  -- LEAST ignora nulos: o contrato vale até o prazo ou até ser encerrado, o que vier antes.
  ADD CONSTRAINT "contract_no_overlap" EXCLUDE USING gist (
    "tenant_id" WITH =,
    tstzrange("valid_from", least("valid_to", "ended_at")) WITH &&
  );

-- Os direitos que já existem continuam sem contrato e sem prazo: ninguém perde acesso.
ALTER TABLE "tenant_entitlement" ADD COLUMN "contract_id" UUID;

ALTER TABLE "tenant_entitlement" ADD CONSTRAINT "tenant_entitlement_tenant_id_contract_id_fkey" FOREIGN KEY ("tenant_id", "contract_id") REFERENCES "contract"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contract" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contract" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "contract"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- A API só consulta: quem muda o contrato é o comando `pnpm contract:set`, com outro papel.
GRANT SELECT ON "contract" TO eloide_app;
