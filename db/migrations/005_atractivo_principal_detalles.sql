-- El importador ejecuta esta migración dentro de su transacción, en el esquema sigtur.
CREATE UNIQUE INDEX IF NOT EXISTS centro_soporte_centro_destino_uidx
    ON centro_soporte (id_centro, id_destino);

CREATE TABLE IF NOT EXISTS atractivo_principal_conectividad (
    id_recurso bigint NOT NULL,
    id_destino bigint NOT NULL,
    id_centro bigint NOT NULL,
    orden_tramo integer NOT NULL CHECK (orden_tramo > 0),
    tramo text NOT NULL,
    tipo_acceso text NOT NULL,
    tipo_via text,
    condicion text,
    distancia_fuente text,
    distancia_km numeric CHECK (distancia_km >= 0),
    tiempo_fuente text,
    tiempo_minutos numeric CHECK (tiempo_minutos >= 0),
    centro_fuente text NOT NULL,
    fuente text,
    archivo_anexo text NOT NULL,
    pagina_seccion integer NOT NULL CHECK (pagina_seccion > 0),
    PRIMARY KEY (id_recurso, id_centro, orden_tramo),
    FOREIGN KEY (id_recurso, id_destino)
        REFERENCES atractivo_principal (id_recurso, id_destino) ON DELETE CASCADE,
    FOREIGN KEY (id_centro, id_destino)
        REFERENCES centro_soporte (id_centro, id_destino) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS atractivo_principal_conectividad_centro_idx
    ON atractivo_principal_conectividad (id_centro, id_destino);
COMMENT ON COLUMN atractivo_principal_conectividad.orden_tramo IS
    'Orden de las filas de la ficha. Un mismo bloque puede describir varios recorridos alternativos.';

CREATE TABLE IF NOT EXISTS atractivo_principal_flujo (
    id_recurso bigint NOT NULL REFERENCES atractivo_principal (id_recurso) ON DELETE CASCADE,
    anio smallint NOT NULL CHECK (anio BETWEEN 1900 AND 2200),
    tipo_visitante text NOT NULL,
    cantidad bigint NOT NULL CHECK (cantidad >= 0),
    indicador text NOT NULL,
    tipo_medicion text NOT NULL CHECK (tipo_medicion IN (
        'atractivo', 'hospedaje', 'sitio_referencia', 'territorio_referencia', 'ambito_no_precisado'
    )),
    ambito text NOT NULL,
    fuente text NOT NULL,
    archivo_anexo text NOT NULL,
    localizador text NOT NULL,
    PRIMARY KEY (id_recurso, anio, tipo_visitante, indicador, tipo_medicion, ambito)
);
COMMENT ON COLUMN atractivo_principal_flujo.ambito IS
    'Lugar al que corresponde la cifra de la ficha, incluido el establecimiento, distrito o sitio de referencia.';
