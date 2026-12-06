-- Se ejecuta en la transacción del importador, con search_path = sigtur, pg_catalog.
ALTER TABLE destino_turistico
    ADD COLUMN IF NOT EXISTS ppv text CHECK (btrim(ppv) <> ''),
    ADD COLUMN IF NOT EXISTS vocacion_turistica text CHECK (btrim(vocacion_turistica) <> '');
COMMENT ON COLUMN destino_turistico.ppv IS 'Propuesta principal de venta descrita en el Anexo 4.';

CREATE TABLE IF NOT EXISTS municipalidad (
    ubigeo text PRIMARY KEY REFERENCES distrito (codigo_distrito),
    tipo_municipalidad text NOT NULL CHECK (tipo_municipalidad IN ('Provincial', 'Distrital')),
    fecha_directorio date NOT NULL
);
COMMENT ON COLUMN municipalidad.ubigeo IS
    'Distrito sede según el directorio municipal. Para una municipalidad provincial la jurisdicción es la provincia de ese distrito.';

CREATE TABLE IF NOT EXISTS destino_municipalidad (
    id_destino bigint REFERENCES destino_turistico (id_destino) ON DELETE CASCADE,
    ubigeo text REFERENCES municipalidad (ubigeo),
    nombre_en_anexo text,
    archivo_anexo text,
    localizador text,
    PRIMARY KEY (id_destino, ubigeo)
);

CREATE TABLE IF NOT EXISTS catalogo_actor (
    id_actor bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre text NOT NULL CHECK (btrim(nombre) <> ''),
    ambito text CHECK (btrim(ambito) <> ''),
    UNIQUE NULLS NOT DISTINCT (nombre, ambito)
);
CREATE TABLE IF NOT EXISTS actor_grupo (
    id_actor bigint REFERENCES catalogo_actor (id_actor) ON DELETE CASCADE,
    grupo text CHECK (grupo IN ('Otras entidades del sector público', 'Sector privado',
        'Sector público-privado', 'Organismos públicos especializados')),
    PRIMARY KEY (id_actor, grupo)
);
CREATE TABLE IF NOT EXISTS destino_actor (
    id_destino bigint REFERENCES destino_turistico (id_destino) ON DELETE CASCADE,
    id_actor bigint,
    grupo text,
    nombre_en_anexo text,
    archivo_anexo text,
    localizador text,
    PRIMARY KEY (id_destino, id_actor, grupo),
    FOREIGN KEY (id_actor, grupo) REFERENCES actor_grupo (id_actor, grupo)
);
