-- Existe só produto ou serviço. O que era "ingrediente" vira produto que a empresa não vende: insumo
-- é quem está na ficha técnica de outro, e pode ser vendido também.
ALTER TABLE "product" ADD COLUMN "for_sale" BOOLEAN NOT NULL DEFAULT true;

-- Um serviço também pode ter ficha técnica.
ALTER TABLE "product" DROP CONSTRAINT "product_recipe_yield";

ALTER TYPE "product_kind" RENAME TO "product_kind_old";
CREATE TYPE "product_kind" AS ENUM ('PRODUCT', 'SERVICE');
-- A conversão acontece na troca do tipo, que alcança as linhas de todos os tenants.
ALTER TABLE "product"
  ALTER COLUMN "for_sale" TYPE BOOLEAN USING "kind"::text <> 'INGREDIENT',
  ALTER COLUMN "kind" TYPE "product_kind"
    USING (CASE "kind"::text WHEN 'INGREDIENT' THEN 'PRODUCT' ELSE "kind"::text END)::"product_kind";
DROP TYPE "product_kind_old";

ALTER TABLE "product" ADD CONSTRAINT "product_recipe_yield" CHECK ("recipe_yield" > 0);

GRANT UPDATE ("for_sale") ON "product" TO eloide_app;
