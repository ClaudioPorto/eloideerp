-- Regras para calcular quanto custa um empregado. Só acrescenta.
CREATE TABLE "catalog"."payroll_rule" (
  "from_date" DATE NOT NULL,
  "minimum_wage" DECIMAL(15,2) NOT NULL,
  "fgts_percent" DECIMAL(5,2) NOT NULL,
  "mei_employer_percent" DECIMAL(5,2) NOT NULL,
  "mei_max_employees" SMALLINT NOT NULL,
  "legal_basis" TEXT NOT NULL,
  "source_name" TEXT NOT NULL,
  "source_url" TEXT NOT NULL,
  "checked_on" DATE NOT NULL,

  CONSTRAINT "payroll_rule_pkey" PRIMARY KEY ("from_date")
);

ALTER TABLE "catalog"."payroll_rule" ADD CONSTRAINT "payroll_rule_values"
  CHECK ("minimum_wage" > 0 AND "fgts_percent" >= 0 AND "mei_employer_percent" >= 0 AND "mei_max_employees" >= 0);

-- Igual para todos: a aplicação só lê. Uma regra nova entra por migração, com fonte.
GRANT SELECT ON "catalog"."payroll_rule" TO eloide_app;

-- FGTS de 8%: Lei 8.036/1990, art. 15. INSS patronal de 3% do MEI: LC 123/2006, art. 18-C.
-- A fonte de cada linha é a do salário mínimo, que é o que muda todo ano.
INSERT INTO "catalog"."payroll_rule"
  ("from_date", "minimum_wage", "fgts_percent", "mei_employer_percent", "mei_max_employees", "legal_basis", "source_name", "source_url", "checked_on") VALUES
  ('2026-01-01', 1621.00, 8, 3, 1, 'Lei 8.036/1990, art. 15, e LC 123/2006, art. 18-C', 'Tabela de contribuição do INSS de 2026', 'https://www.gov.br/inss/pt-br/direitos-e-deveres/inscricao-e-contribuicao/tabela-de-contribuicao-mensal', '2026-12-30'),
  ('2027-01-01', 1743.00, 8, 3, 2, 'Lei 8.036/1990, art. 15, e LC 123/2006, art. 18-C, alterado pela LC 238/2026', 'Decreto 13.219/2026', 'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d13219.htm', '2026-12-30');
