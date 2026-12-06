-- El importador abre la transacción en el esquema sigtur.
CREATE TABLE IF NOT EXISTS catalogo_servicio_centro_soporte (
    tipo_servicio text PRIMARY KEY
);
CREATE TABLE IF NOT EXISTS catalogo_componente_centro_soporte (
    componente text PRIMARY KEY,
    categoria text NOT NULL
);
CREATE TABLE IF NOT EXISTS centro_soporte_planta_turistica (
    id_centro bigint REFERENCES centro_soporte (id_centro) ON DELETE CASCADE,
    tipo_servicio text REFERENCES catalogo_servicio_centro_soporte (tipo_servicio),
    cantidad integer CHECK (cantidad >= 0),
    denominacion_fuente text,
    medio_verificacion text,
    archivo_anexo text,
    localizador text,
    PRIMARY KEY (id_centro, tipo_servicio)
);
CREATE TABLE IF NOT EXISTS centro_soporte_infraestructura (
    id_centro bigint REFERENCES centro_soporte (id_centro) ON DELETE CASCADE,
    componente text REFERENCES catalogo_componente_centro_soporte (componente),
    descripcion_original text,
    fuente text,
    archivo_anexo text,
    localizador text,
    PRIMARY KEY (id_centro, componente)
);
COMMENT ON COLUMN centro_soporte_planta_turistica.cantidad IS
    'Conteo expresamente asignado al centro. NULL indica un valor pendiente; 0 es un cero informado.';
COMMENT ON COLUMN centro_soporte_infraestructura.descripcion_original IS
    'Descripción del componente para este centro. NULL indica un valor pendiente de caracterización.';
