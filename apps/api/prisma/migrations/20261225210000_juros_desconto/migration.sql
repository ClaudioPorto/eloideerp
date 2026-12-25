-- O lançamento continua valendo o dinheiro que se moveu. Na baixa de um título, uma parte dele pode
-- ser juros e multa, que não abatem o valor em aberto; o desconto abate sem ter sido pago.
ALTER TABLE "financial_entry" ADD COLUMN "late_fee" DECIMAL(15,2) NOT NULL DEFAULT 0;
ALTER TABLE "financial_entry" ADD COLUMN "discount" DECIMAL(15,2) NOT NULL DEFAULT 0;

ALTER TABLE "financial_entry" ADD CONSTRAINT "financial_entry_adjustments" CHECK (
  "late_fee" >= 0 AND "late_fee" <= "amount" AND "discount" >= 0
  AND "amount" - "late_fee" + "discount" > 0
  AND ("title_id" IS NOT NULL OR ("late_fee" = 0 AND "discount" = 0))
);
