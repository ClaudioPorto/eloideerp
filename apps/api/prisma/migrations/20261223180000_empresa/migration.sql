CREATE TABLE "organization" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "organization_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE TABLE "company" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "legal_name" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "company_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE TABLE "establishment" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "cnpj" TEXT NOT NULL,
  "trade_name" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "establishment_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE INDEX "company_tenant_id_organization_id_idx" ON "company"("tenant_id", "organization_id");

CREATE INDEX "establishment_tenant_id_company_id_idx" ON "establishment"("tenant_id", "company_id");

CREATE UNIQUE INDEX "establishment_tenant_id_cnpj_key" ON "establishment"("tenant_id", "cnpj");

ALTER TABLE "organization" ADD CONSTRAINT "organization_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "company" ADD CONSTRAINT "company_tenant_id_organization_id_fkey" FOREIGN KEY ("tenant_id", "organization_id") REFERENCES "organization"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "establishment" ADD CONSTRAINT "establishment_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- O formato é garantido aqui; os dígitos verificadores são conferidos pela API.
ALTER TABLE "establishment" ADD CONSTRAINT "establishment_cnpj_format"
  CHECK ("cnpj" ~ '^[0-9A-Z]{12}[0-9]{2}$');

ALTER TABLE "organization" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organization" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "organization"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "company" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "company" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "company"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "establishment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "establishment" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "establishment"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

GRANT SELECT, INSERT ON "organization", "company", "establishment" TO eloide_app;
