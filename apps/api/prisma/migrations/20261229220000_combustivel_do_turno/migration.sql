-- Combustível do turno: quem roda com gás e gasolina tem um custo por km em cada um.
ALTER TABLE "driver_shift" ADD COLUMN "fuel" "vehicle_fuel";
-- O fechamento pode trocar o combustível que mais se usou.
GRANT UPDATE ("fuel") ON "driver_shift" TO eloide_app;
