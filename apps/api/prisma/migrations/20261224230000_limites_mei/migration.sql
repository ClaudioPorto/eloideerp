CREATE TABLE "catalog"."mei_revenue_limit" (
  "from_year" SMALLINT NOT NULL,
  "annual_amount" DECIMAL(15,2) NOT NULL,
  "monthly_amount" DECIMAL(15,2) NOT NULL,
  "tolerance_percent" SMALLINT NOT NULL,
  "legal_basis" TEXT NOT NULL,
  "source_url" TEXT NOT NULL,
  "checked_on" DATE NOT NULL,

  CONSTRAINT "mei_revenue_limit_pkey" PRIMARY KEY ("from_year")
);

ALTER TABLE "catalog"."mei_revenue_limit" ADD CONSTRAINT "mei_revenue_limit_amounts"
  CHECK ("annual_amount" > 0 AND "monthly_amount" > 0 AND "tolerance_percent" >= 0);

-- Igual para todos: a aplicação só lê. Um limite novo entra por migração, com fonte.
GRANT SELECT ON "catalog"."mei_revenue_limit" TO eloide_app;

-- A tolerância de 20% está na LC 123/2006, art. 18-A, § 7º, III e IV, e não mudou com a LC 238/2026.
-- O limite do transportador autônomo de cargas (LC 188/2021) é outro e ainda não é tratado.
INSERT INTO "catalog"."mei_revenue_limit"
  ("from_year", "annual_amount", "monthly_amount", "tolerance_percent", "legal_basis", "source_url", "checked_on") VALUES
  (2018, 81000.00, 6750.00, 20, 'LC 155/2016, que alterou a LC 123/2006, art. 18-A, §§ 1º e 2º', 'https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp155.htm', '2026-12-24'),
  (2027, 110000.00, 9166.67, 20, 'LC 238/2026, art. 2º', 'https://www.planalto.gov.br/ccivil_03/Leis/LCP/Lcp238.htm', '2026-12-24'),
  (2028, 140000.00, 11666.67, 20, 'LC 238/2026, art. 1º, que alterou a LC 123/2006, art. 18-A, §§ 1º e 2º', 'https://www.planalto.gov.br/ccivil_03/Leis/LCP/Lcp238.htm', '2026-12-24');
