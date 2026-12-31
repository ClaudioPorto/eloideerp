-- Combustível de cada corrida: o gás pode acabar no meio do turno. Nulo nas antigas: vale o do turno.
ALTER TABLE "driver_trip"
  ADD COLUMN "fuel" "vehicle_fuel",
  ADD COLUMN "cost_per_km" DECIMAL(15,6),
  ADD COLUMN "variable_cost_per_km" DECIMAL(15,6),
  ADD CONSTRAINT "driver_trip_costs" CHECK ("cost_per_km" >= 0 AND "variable_cost_per_km" >= 0);
-- O fechamento do turno guarda o custo, para que mudar o veículo depois não mude o lucro.
GRANT UPDATE ("cost_per_km", "variable_cost_per_km") ON "driver_trip" TO eloide_app;
