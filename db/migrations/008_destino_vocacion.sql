-- Ejecutar en una transacción. La equivalencia también sirve al importador histórico.
SET LOCAL search_path = sigtur, pg_catalog;
CREATE OR REPLACE FUNCTION sigtur.vocaciones_desde_texto(text) RETURNS text[]
LANGUAGE sql IMMUTABLE STRICT AS $$
    SELECT etiquetas FROM (VALUES
        ('arqueología - cultura', ARRAY['Arqueología', 'Cultura']),
        ('cultura', ARRAY['Cultura']),
        ('cultural', ARRAY['Cultura']),
        ('cultura y naturaleza', ARRAY['Cultura', 'Naturaleza']),
        ('cultura, naturaleza y aventura', ARRAY['Cultura', 'Naturaleza', 'Aventura']),
        ('cultura, naturaleza y gastronomía', ARRAY['Cultura', 'Naturaleza', 'Gastronomía']),
        ('cultura, naturaleza, aventura y eventos', ARRAY['Cultura', 'Naturaleza', 'Aventura', 'Eventos']),
        ('historia, cultura y naturaleza', ARRAY['Historia', 'Cultura', 'Naturaleza']),
        ('historia, cultura, naturaleza y aventura', ARRAY['Historia', 'Cultura', 'Naturaleza', 'Aventura']),
        ('historia, cultura, tradición y naturaleza', ARRAY['Historia', 'Cultura', 'Tradición', 'Naturaleza']),
        ('naturaleza', ARRAY['Naturaleza']),
        ('naturaleza - aventura', ARRAY['Naturaleza', 'Aventura']),
        ('naturaleza y aventura', ARRAY['Naturaleza', 'Aventura']),
        ('naturaleza y cultura', ARRAY['Naturaleza', 'Cultura']),
        ('naturaleza y cultura milenaria', ARRAY['Naturaleza', 'Cultura milenaria']),
        ('naturaleza, cultura ancestral viva y folclore', ARRAY['Naturaleza', 'Cultura ancestral viva', 'Folclore']),
        ('naturaleza, cultura viva y aventura', ARRAY['Naturaleza', 'Cultura viva', 'Aventura']),
        ('naturaleza, cultura y aventura', ARRAY['Naturaleza', 'Cultura', 'Aventura']),
        ('naturaleza, cultura y tradición', ARRAY['Naturaleza', 'Cultura', 'Tradición']),
        ('naturaleza del manglar, gastronomía marina, actividades náuticas, historia y cultura',
            ARRAY['Naturaleza del manglar', 'Gastronomía marina', 'Actividades náuticas', 'Historia', 'Cultura']),
        ('sol y playa, naturaleza, descanso y gastronomía', ARRAY['Sol y playa', 'Naturaleza', 'Descanso', 'Gastronomía']),
        ('sol, playa y aventura', ARRAY['Sol y playa', 'Aventura'])
    ) AS equivalencias(original, etiquetas)
    WHERE original = lower(rtrim(btrim($1), '.'))
$$;

CREATE TABLE IF NOT EXISTS sigtur.destino_vocacion (
    id_destino bigint REFERENCES sigtur.destino_turistico ON DELETE CASCADE,
    id_vocacion bigint REFERENCES sigtur.vocacion_turistica,
    PRIMARY KEY (id_destino, id_vocacion)
);
CREATE INDEX IF NOT EXISTS destino_vocacion_id_vocacion_idx ON sigtur.destino_vocacion (id_vocacion);

DO $$
BEGIN
    LOCK TABLE sigtur.destino_turistico IN ACCESS EXCLUSIVE MODE;
    IF NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid = 'sigtur.destino_turistico'::regclass
            AND attname = 'vocacion_turistica' AND NOT attisdropped) THEN RETURN; END IF;
    IF EXISTS (SELECT FROM destino_turistico WHERE vocacion_turistica IS NOT NULL
            AND vocaciones_desde_texto(vocacion_turistica) IS NULL) THEN
        RAISE EXCEPTION 'Hay vocaciones sin equivalencia. Revisar antes de migrar.';
    END IF;

    CREATE TEMP TABLE vocaciones_esperadas ON COMMIT DROP AS
        SELECT d.id_destino, v.nombre FROM destino_turistico d
        CROSS JOIN LATERAL unnest(vocaciones_desde_texto(d.vocacion_turistica)) v(nombre);
    INSERT INTO vocacion_turistica (nombre)
        SELECT DISTINCT nombre FROM vocaciones_esperadas ORDER BY nombre ON CONFLICT (nombre) DO NOTHING;
    INSERT INTO destino_vocacion (id_destino, id_vocacion)
        SELECT e.id_destino, v.id_vocacion FROM vocaciones_esperadas e JOIN vocacion_turistica v USING (nombre)
        ON CONFLICT DO NOTHING;

    IF EXISTS (
        SELECT FROM vocaciones_esperadas e FULL JOIN
            (SELECT id_destino, nombre FROM destino_vocacion JOIN vocacion_turistica USING (id_vocacion)) v
            USING (id_destino, nombre) WHERE e.id_destino IS NULL OR v.id_destino IS NULL
    ) THEN RAISE EXCEPTION 'Las asignaciones por destino no coinciden con la columna original.'; END IF;
    ALTER TABLE destino_turistico DROP COLUMN vocacion_turistica;
END $$;
