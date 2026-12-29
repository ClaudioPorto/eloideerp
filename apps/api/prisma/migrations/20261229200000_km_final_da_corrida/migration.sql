-- Km do painel no fim da corrida: o app sugere o mesmo no começo da próxima.
ALTER TABLE "driver_trip" ADD COLUMN "end_odometer" INTEGER;
ALTER TABLE "driver_trip" ADD CONSTRAINT "driver_trip_end_odometer" CHECK ("end_odometer" >= 0);
