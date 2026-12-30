-- Um cadastro só para cada pessoa ou empresa. O que ela é fica em uma tabela para cada papel:
-- cliente, fornecedor e colaborador. Quem tem mais de um papel tem uma linha em cada tabela.
--
-- Renomeia "contact" e substitui "professional": a versão anterior da API não funciona com este banco.

-- Se algo falhar, nada muda.
BEGIN;

ALTER TABLE "contact" RENAME TO "person";
ALTER TABLE "person" RENAME CONSTRAINT "contact_pkey" TO "person_pkey";
ALTER TABLE "person" RENAME CONSTRAINT "contact_tenant_id_company_id_fkey" TO "person_tenant_id_company_id_fkey";
ALTER TABLE "person" RENAME CONSTRAINT "contact_name" TO "person_name";
ALTER TABLE "person" RENAME CONSTRAINT "contact_document" TO "person_document";
ALTER TABLE "person" RENAME CONSTRAINT "contact_phone" TO "person_phone";
ALTER TABLE "person" RENAME CONSTRAINT "contact_email" TO "person_email";
ALTER INDEX "contact_tenant_id_company_id_id_key" RENAME TO "person_tenant_id_company_id_id_key";
ALTER INDEX "contact_active_name" RENAME TO "person_active_name";
ALTER INDEX "contact_active_document" RENAME TO "person_active_document";

CREATE TABLE "customer" (
  "tenant_id" UUID NOT NULL,
  "person_id" UUID NOT NULL,

  CONSTRAINT "customer_pkey" PRIMARY KEY ("tenant_id","person_id")
);

CREATE TABLE "supplier" (
  "tenant_id" UUID NOT NULL,
  "person_id" UUID NOT NULL,
  "min_order" DECIMAL(15,2),
  "freight" DECIMAL(15,2),

  CONSTRAINT "supplier_pkey" PRIMARY KEY ("tenant_id","person_id")
);

CREATE TABLE "collaborator" (
  "tenant_id" UUID NOT NULL,
  "person_id" UUID NOT NULL,
  "specialty" TEXT,

  CONSTRAINT "collaborator_pkey" PRIMARY KEY ("tenant_id","person_id")
);

ALTER TABLE "customer" ADD CONSTRAINT "customer_person_fkey" FOREIGN KEY ("tenant_id", "person_id") REFERENCES "person"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier" ADD CONSTRAINT "supplier_person_fkey" FOREIGN KEY ("tenant_id", "person_id") REFERENCES "person"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "collaborator" ADD CONSTRAINT "collaborator_person_fkey" FOREIGN KEY ("tenant_id", "person_id") REFERENCES "person"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "supplier" ADD CONSTRAINT "supplier_terms" CHECK ("min_order" >= 0 AND "freight" >= 0);
ALTER TABLE "collaborator" ADD CONSTRAINT "collaborator_specialty" CHECK ("specialty" <> '');

-- A cópia alcança as linhas de todos os tenants.
ALTER TABLE "person" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "professional" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "appointment" NO FORCE ROW LEVEL SECURITY;

INSERT INTO "customer" ("tenant_id", "person_id")
SELECT "tenant_id", "id" FROM "person" WHERE "is_customer";

INSERT INTO "supplier" ("tenant_id", "person_id", "min_order", "freight")
SELECT "tenant_id", "id", "min_order", "freight" FROM "person" WHERE "is_supplier";

-- Dois cadastros ativos com o mesmo nome na mesma empresa são a mesma pessoa. Os outros profissionais
-- ganham um cadastro próprio, com o mesmo identificador.
CREATE TEMPORARY TABLE "professional_person" ON COMMIT DROP AS
SELECT "professional"."tenant_id", "professional"."id" AS "professional_id",
  coalesce("person"."id", "professional"."id") AS "person_id"
FROM "professional"
LEFT JOIN "person" ON "person"."tenant_id" = "professional"."tenant_id"
  AND "person"."company_id" = "professional"."company_id"
  AND lower("person"."name") = lower("professional"."name")
  AND "person"."archived_at" IS NULL AND "professional"."archived_at" IS NULL;

INSERT INTO "person" ("tenant_id", "id", "company_id", "name", "archived_at", "created_at")
SELECT "tenant_id", "id", "company_id", "name", "archived_at", "created_at"
FROM "professional"
JOIN "professional_person" USING ("tenant_id")
WHERE "professional_id" = "id" AND "person_id" = "id";

INSERT INTO "collaborator" ("tenant_id", "person_id", "specialty")
SELECT "tenant_id", "person_id", "specialty"
FROM "professional"
JOIN "professional_person" USING ("tenant_id")
WHERE "professional_id" = "id";

ALTER TABLE "appointment" DROP CONSTRAINT "appointment_professional_fkey";
ALTER TABLE "appointment" RENAME COLUMN "professional_id" TO "collaborator_id";
ALTER INDEX "appointment_tenant_id_professional_id_idx" RENAME TO "appointment_tenant_id_collaborator_id_idx";

UPDATE "appointment" SET "collaborator_id" = "person_id"
FROM "professional_person"
WHERE "appointment"."tenant_id" = "professional_person"."tenant_id"
  AND "collaborator_id" = "professional_id" AND "professional_id" <> "person_id";

ALTER TABLE "appointment" ADD CONSTRAINT "appointment_collaborator_fkey" FOREIGN KEY ("tenant_id", "company_id", "collaborator_id") REFERENCES "person"("tenant_id", "company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

DROP TABLE "professional";
-- Leva junto as regras "contact_role" e "contact_supplier_terms".
ALTER TABLE "person"
  DROP COLUMN "is_customer",
  DROP COLUMN "is_supplier",
  DROP COLUMN "min_order",
  DROP COLUMN "freight";

ALTER TABLE "person" FORCE ROW LEVEL SECURITY;
ALTER TABLE "appointment" FORCE ROW LEVEL SECURITY;

ALTER TABLE "customer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "customer"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "supplier" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "supplier" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "supplier"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

ALTER TABLE "collaborator" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "collaborator" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "collaborator"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());

-- Deixar de ter um papel apaga só a linha dele. A pessoa, a que os registros se referem, não é apagada.
GRANT SELECT, INSERT, DELETE ON "customer" TO eloide_app;
GRANT SELECT, INSERT, DELETE, UPDATE ("min_order", "freight") ON "supplier" TO eloide_app;
GRANT SELECT, INSERT, DELETE, UPDATE ("specialty") ON "collaborator" TO eloide_app;

COMMIT;
