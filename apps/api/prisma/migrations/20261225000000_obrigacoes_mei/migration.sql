CREATE TYPE "mei_obligation" AS ENUM ('DAS', 'DASN_SIMEI');

ALTER TYPE "audit_action" ADD VALUE 'MEI_OBLIGATION_MARKED';
ALTER TYPE "audit_action" ADD VALUE 'MEI_OBLIGATION_UNMARKED';

CREATE TABLE "catalog"."mei_obligation_rule" (
  "obligation" "mei_obligation" NOT NULL,
  "from_year" SMALLINT NOT NULL,
  "due_month" SMALLINT,
  "due_day" SMALLINT,
  "moves_to_business_day" BOOLEAN NOT NULL,
  "source_name" TEXT NOT NULL,
  "source_url" TEXT NOT NULL,
  "checked_on" DATE NOT NULL,

  CONSTRAINT "mei_obligation_rule_pkey" PRIMARY KEY ("obligation","from_year")
);

CREATE TABLE "mei_obligation_record" (
  "tenant_id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "obligation" "mei_obligation" NOT NULL,
  "period" DATE NOT NULL,
  "done_on" DATE,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "mei_obligation_record_pkey" PRIMARY KEY ("tenant_id","company_id","obligation","period")
);

ALTER TABLE "mei_obligation_record" ADD CONSTRAINT "mei_obligation_record_tenant_id_company_id_fkey" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "company"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "catalog"."mei_obligation_rule"
  ADD CONSTRAINT "mei_obligation_rule_due" CHECK ("due_month" BETWEEN 1 AND 12 AND "due_day" BETWEEN 1 AND 28);

-- O período é o primeiro dia do mês (DAS) ou do ano (DASN-Simei).
ALTER TABLE "mei_obligation_record" ADD CONSTRAINT "mei_obligation_record_period" CHECK (
  extract(day FROM "period") = 1 AND ("obligation" = 'DAS' OR extract(month FROM "period") = 1)
);

ALTER TABLE "mei_obligation_record" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mei_obligation_record" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "mei_obligation_record"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Desfazer limpa a data; a linha fica.
GRANT SELECT, INSERT, UPDATE ("done_on") ON "mei_obligation_record" TO eloide_app;

-- Igual para todos: a aplicação só lê. Uma regra nova entra por migração, com fonte.
GRANT SELECT ON "catalog"."mei_obligation_rule" TO eloide_app;

-- Só entram os anos cobertos pelas fontes. Prorrogações excepcionais não são tratadas.
INSERT INTO "catalog"."mei_obligation_rule"
  ("obligation", "from_year", "due_month", "due_day", "moves_to_business_day", "source_name", "source_url", "checked_on") VALUES
  ('DAS', 2024, NULL, 20, true, 'Manual do PGMEI, Receita Federal', 'https://www8.receita.fazenda.gov.br/simplesnacional/arquivos/manual/manual_pgmei_2018.pdf', '2026-12-24'),
  ('DASN_SIMEI', 2024, 5, NULL, false, 'Perguntas e respostas do MEI, Receita Federal, 3.9 e 3.10', 'https://www8.receita.fazenda.gov.br/SimplesNacional/Arquivos/manual/PerguntaoMEI.pdf', '2026-12-24');
