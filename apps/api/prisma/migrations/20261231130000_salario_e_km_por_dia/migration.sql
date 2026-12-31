-- O km por dia, com os dias de trabalho da empresa, diz os km do ano. O salário de quem dirige vem
-- do cadastro da empresa, e não de um valor digitado no veículo. Só acrescenta.
ALTER TABLE "vehicle"
  ADD COLUMN "daily_km" INTEGER,
  ADD COLUMN "includes_salary" BOOLEAN NOT NULL DEFAULT false;

-- `yearly_km` guarda o resultado da conta no dia em que foi salva.
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_daily_km" CHECK (
  ("daily_km" IS NULL OR ("daily_km" > 0 AND "yearly_km" IS NOT NULL))
  AND (NOT "includes_salary" OR "yearly_km" IS NOT NULL)
);

GRANT UPDATE ("daily_km", "includes_salary") ON "vehicle" TO eloide_app;
