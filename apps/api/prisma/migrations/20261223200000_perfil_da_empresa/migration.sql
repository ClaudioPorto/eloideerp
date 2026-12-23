CREATE SCHEMA "catalog";

CREATE TYPE "framework" AS ENUM ('MEI', 'ME', 'EPP', 'NONE');

CREATE TYPE "company_size" AS ENUM ('ME', 'EPP', 'OTHER');

CREATE TYPE "tax_regime" AS ENUM ('SIMPLES_NACIONAL', 'LUCRO_PRESUMIDO', 'LUCRO_REAL');

CREATE TYPE "tax_method" AS ENUM ('SIMEI');

CREATE TABLE "company_profile" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "valid_from" DATE NOT NULL,
  "valid_to" DATE,
  "legal_nature_code" CHAR(4) NOT NULL,
  "framework" "framework" NOT NULL,
  "size" "company_size" NOT NULL,
  "tax_regime" "tax_regime" NOT NULL,
  "tax_method" "tax_method",
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "company_profile_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE TABLE "catalog"."legal_nature" (
  "code" CHAR(4) NOT NULL,
  "name" TEXT NOT NULL,
  "source_url" TEXT NOT NULL,
  "checked_on" DATE NOT NULL,

  CONSTRAINT "legal_nature_pkey" PRIMARY KEY ("code")
);

ALTER TABLE "company_profile" ADD CONSTRAINT "company_profile_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "company_profile" ADD CONSTRAINT "company_profile_legal_nature_code_fkey" FOREIGN KEY ("legal_nature_code") REFERENCES "catalog"."legal_nature"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "company_profile" ADD CONSTRAINT "company_profile_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "identity"."user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Permite combinar igualdade e intervalo na mesma exclusão.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "company_profile"
  ADD CONSTRAINT "company_profile_period" CHECK ("valid_to" > "valid_from"),
  ADD CONSTRAINT "company_profile_no_overlap" EXCLUDE USING gist (
    "tenant_id" WITH =,
    "company_id" WITH =,
    daterange("valid_from", "valid_to") WITH &&
  ),
  -- LC 123/2006, art. 18-A: o MEI é empresário individual (213-5), microempresa e optante
  -- pelo Simples Nacional, com recolhimento pelo SIMEI. O SIMEI só existe para o MEI.
  ADD CONSTRAINT "company_profile_mei" CHECK (
    CASE WHEN "framework" = 'MEI'
      THEN "legal_nature_code" = '2135' AND "size" = 'ME'
        AND "tax_regime" = 'SIMPLES_NACIONAL' AND "tax_method" IS NOT DISTINCT FROM 'SIMEI'
      ELSE "tax_method" IS NULL
    END
  );

ALTER TABLE "company_profile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "company_profile" FORCE ROW LEVEL SECURITY;

CREATE POLICY "company_profile_read" ON "company_profile" FOR SELECT
  USING ("tenant_id" = current_tenant_id());
CREATE POLICY "company_profile_create" ON "company_profile" FOR INSERT
  WITH CHECK ("tenant_id" = current_tenant_id());
-- Só o período em aberto pode ser alterado, e somente para encerrá-lo.
CREATE POLICY "company_profile_close" ON "company_profile" FOR UPDATE
  USING ("tenant_id" = current_tenant_id() AND "valid_to" IS NULL)
  WITH CHECK ("tenant_id" = current_tenant_id() AND "valid_to" IS NOT NULL);

GRANT SELECT, INSERT, UPDATE ("valid_to") ON "company_profile" TO eloide_app;

-- Catálogos oficiais: sem tenant_id porque são iguais para todos. A aplicação não os altera;
-- novos itens entram por migração, com fonte.
GRANT USAGE ON SCHEMA "catalog" TO eloide_app;
GRANT SELECT ON "catalog"."legal_nature" TO eloide_app;

INSERT INTO "catalog"."legal_nature" ("code", "name", "source_url", "checked_on") VALUES
  ('2135', 'Empresário (Individual)', 'https://concla.ibge.gov.br/estrutura/natjur-estrutura/natureza-juridica-2021.html', '2026-12-23'),
  ('2062', 'Sociedade Empresária Limitada', 'https://concla.ibge.gov.br/estrutura/natjur-estrutura/natureza-juridica-2021.html', '2026-12-23');
