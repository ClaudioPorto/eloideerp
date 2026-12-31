-- Quanto um terceiro precisa cobrar por hora. Só acrescenta.
ALTER TYPE "audit_action" ADD VALUE 'RATE_PLAN_SAVED';

CREATE TYPE "self_employed_kind" AS ENUM ('MEI', 'INDIVIDUAL');

ALTER TABLE "collaborator"
  ADD COLUMN "work_as" "self_employed_kind",
  ADD COLUMN "desired_pay" DECIMAL(15,2),
  ADD COLUMN "days_per_month" SMALLINT,
  ADD COLUMN "hours_per_day" DECIMAL(4,2),
  ADD COLUMN "work_expenses" DECIMAL(15,2);

ALTER TABLE "collaborator" ADD CONSTRAINT "collaborator_rate_plan" CHECK (
  num_nonnulls("work_as", "desired_pay", "days_per_month", "hours_per_day", "work_expenses") IN (0, 5)
);
ALTER TABLE "collaborator" ADD CONSTRAINT "collaborator_rate_plan_values" CHECK (
  "desired_pay" > 0 AND "work_expenses" >= 0
  AND "days_per_month" BETWEEN 1 AND 31 AND "hours_per_day" > 0 AND "hours_per_day" <= 24
);

GRANT UPDATE ("work_as", "desired_pay", "days_per_month", "hours_per_day", "work_expenses") ON "collaborator" TO eloide_app;

CREATE TABLE "catalog"."self_employed_rule" (
  "from_date" DATE NOT NULL,
  "das_percent" DECIMAL(5,2) NOT NULL,
  "das_service_amount" DECIMAL(15,2) NOT NULL,
  "own_percent" DECIMAL(5,2) NOT NULL,
  "withheld_percent" DECIMAL(5,2) NOT NULL,
  "contribution_ceiling" DECIMAL(15,2) NOT NULL,
  "simplified_discount" DECIMAL(15,2) NOT NULL,
  "exempt_up_to" DECIMAL(15,2) NOT NULL,
  "reduction_up_to" DECIMAL(15,2) NOT NULL,
  "reduction_amount" DECIMAL(15,2) NOT NULL,
  "reduction_factor" DECIMAL(9,6) NOT NULL,
  "tables_year" SMALLINT NOT NULL,
  "das_basis" TEXT NOT NULL,
  "das_source_url" TEXT NOT NULL,
  "contribution_basis" TEXT NOT NULL,
  "contribution_source_url" TEXT NOT NULL,
  "income_tax_basis" TEXT NOT NULL,
  "income_tax_source_url" TEXT NOT NULL,
  "checked_on" DATE NOT NULL,

  CONSTRAINT "self_employed_rule_pkey" PRIMARY KEY ("from_date")
);

CREATE TABLE "catalog"."income_tax_bracket" (
  "from_date" DATE NOT NULL,
  "above" DECIMAL(15,2) NOT NULL,
  "percent" DECIMAL(5,2) NOT NULL,
  "deduction" DECIMAL(15,2) NOT NULL,

  CONSTRAINT "income_tax_bracket_pkey" PRIMARY KEY ("from_date", "above")
);

-- Igual para todos: a aplicação só lê. Uma regra nova entra por migração, com fonte.
GRANT SELECT ON "catalog"."self_employed_rule", "catalog"."income_tax_bracket" TO eloide_app;

-- Em 31/12/2026, o teto do INSS e a tabela do imposto de renda de 2027 ainda não tinham saído: a
-- linha de 2027 repete os de 2026, e tables_year diz de que ano eles são.
-- DAS do MEI de serviços: ISS de R$ 5,00 e, a partir de 2027, mais R$ 1,00 de CBS e IBS.
INSERT INTO "catalog"."self_employed_rule"
  ("from_date", "das_percent", "das_service_amount", "own_percent", "withheld_percent", "contribution_ceiling", "simplified_discount", "exempt_up_to", "reduction_up_to", "reduction_amount", "reduction_factor", "tables_year", "das_basis", "das_source_url", "contribution_basis", "contribution_source_url", "income_tax_basis", "income_tax_source_url", "checked_on")
SELECT v.from_date, 5, v.das_service_amount, 20, 11, 8475.55, 607.20, 5000.00, 7350.00, 978.62, 0.133145, 2026, v.das_basis,
  'https://www.planalto.gov.br/ccivil_03/leis/LCP/Lcp123.htm',
  'Lei 8.212/1991, art. 21, e Lei 10.666/2003, art. 4º',
  'https://www.gov.br/inss/pt-br/direitos-e-deveres/inscricao-e-contribuicao/tabela-de-contribuicao-mensal',
  'Leis 15.191/2025 e 15.270/2025',
  'https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/2026',
  DATE '2026-12-31'
FROM (VALUES
  (DATE '2026-01-01', 5.00, 'LC 123/2006, art. 18-A, § 3º, V'),
  (DATE '2027-01-01', 6.00, 'LC 123/2006, art. 18-A, § 3º, V, e Anexo VII, com a LC 214/2025')
) AS v ("from_date", "das_service_amount", "das_basis");

INSERT INTO "catalog"."income_tax_bracket" ("from_date", "above", "percent", "deduction") VALUES
  ('2026-01-01', 0, 0, 0),
  ('2026-01-01', 2428.80, 7.5, 182.16),
  ('2026-01-01', 2826.65, 15, 394.16),
  ('2026-01-01', 3751.05, 22.5, 675.49),
  ('2026-01-01', 4664.68, 27.5, 908.73);
