-- O conteúdo vale para tudo o que se conta inteiro, como a garrafa de 1,5 litro.
ALTER TABLE "product" DROP CONSTRAINT "product_content";
ALTER TABLE "product" ADD CONSTRAINT "product_content" CHECK (
  num_nonnulls("content_quantity", "content_unit") = 0
  OR (
    num_nonnulls("content_quantity", "content_unit") = 2
    AND "content_quantity" > 0
    AND "content_unit" IN ('KILOGRAM', 'LITER', 'METER')
    AND "unit" IN (
      'UNIT', 'PIECE', 'PAIR', 'KIT', 'SET', 'BOX', 'PACK',
      'BUNDLE', 'SACK', 'BOTTLE', 'CAN', 'JAR', 'ROLL', 'SHEET', 'PORTION'
    )
  )
);

-- O peso do litro vale para tudo o que se pesa.
ALTER TABLE "product" DROP CONSTRAINT "product_liter_weight";
ALTER TABLE "product" ADD CONSTRAINT "product_liter_weight" CHECK (
  "liter_weight" IS NULL OR ("liter_weight" > 0 AND "unit" IN ('GRAM', 'KILOGRAM', 'TON'))
);
