-- Nota que a empresa dá ao produto de cada fornecedor, de 1 a 5, para pesar junto com o preço.
ALTER TABLE "product_supplier" ADD COLUMN "quality" SMALLINT;
ALTER TABLE "product_supplier" ADD CONSTRAINT "product_supplier_quality" CHECK ("quality" BETWEEN 1 AND 5);
GRANT UPDATE ("quality") ON "product_supplier" TO eloide_app;
