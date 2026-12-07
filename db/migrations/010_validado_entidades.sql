ALTER TABLE sigtur.destino_turistico
    ADD COLUMN IF NOT EXISTS validado boolean NOT NULL DEFAULT false;
ALTER TABLE sigtur.producto_turistico
    ADD COLUMN IF NOT EXISTS validado boolean NOT NULL DEFAULT false;
ALTER TABLE sigtur.centro_soporte
    ADD COLUMN IF NOT EXISTS validado boolean NOT NULL DEFAULT false;
ALTER TABLE sigtur.atractivo_principal
    ADD COLUMN IF NOT EXISTS validado boolean NOT NULL DEFAULT false;
