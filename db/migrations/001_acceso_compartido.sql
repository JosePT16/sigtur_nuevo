BEGIN;

CREATE TABLE IF NOT EXISTS sigtur.intento_acceso (
    origen text PRIMARY KEY,
    vence timestamptz NOT NULL,
    intentos smallint NOT NULL CHECK (intentos > 0)
);

CREATE INDEX IF NOT EXISTS intento_acceso_vence_idx ON sigtur.intento_acceso (vence);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sigtur_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON sigtur.intento_acceso TO sigtur_app;
    END IF;
END;
$$;

COMMIT;
