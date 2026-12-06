"""Carga o verifica en Supabase la caracterización conciliada de los centros de soporte."""

import argparse
import csv
from cargar_recursos import RAIZ, exigir, psql


DATOS = RAIZ / "data/clean/anexo4"
MIGRACION = RAIZ / "db/migrations/006_centro_soporte_detalles.sql"


def preparar(nombre, dimensiones, campos, clave):
    ruta = DATOS / (nombre + ".csv")
    with ruta.open(encoding="utf-8", newline="") as f:
        lector = csv.DictReader(f)
        exigir(lector.fieldnames == ["destino", "centro", *dimensiones, *campos], f"Columnas inesperadas en {ruta.name}")
        filas = list(lector)
    categorias = {f[clave] for f in filas}
    centros = {(f["destino"], f["centro"]) for f in filas}
    llaves = {(f["destino"], f["centro"], f[clave]) for f in filas}
    exigir(centros and categorias and len(filas) == len(llaves) == len(centros) * len(categorias),
           f"Detalle incompleto o duplicado en {ruta.name}")
    return centros


def detalle(tabla, origen, clave, campos, aplicar):
    columnas = ", ".join(["id_centro", clave, *campos])
    sql = f"""
CREATE TEMP TABLE carga_{origen} ON COMMIT DROP AS
    SELECT c.id_centro, x.{clave}, {", ".join("x." + campo for campo in campos)}
    FROM {origen} x JOIN destino_turistico d ON d.nombre = x.destino
    JOIN centro_soporte c ON c.id_destino = d.id_destino AND c.nombre = x.centro;
ALTER TABLE carga_{origen} ADD PRIMARY KEY (id_centro, {clave});
"""
    if aplicar:
        sql += f"""
INSERT INTO {tabla} ({columnas}) SELECT {columnas} FROM carga_{origen}
    ON CONFLICT (id_centro, {clave}) DO NOTHING;
"""
    # Las celdas pendientes pueden haber sido caracterizadas manualmente después de la carga.
    diferencias = " OR ".join(f"(x.{c} IS NOT NULL AND x.{c} IS DISTINCT FROM t.{c})" for c in campos)
    return sql + f"""
DO $$ BEGIN
    IF EXISTS (SELECT FROM carga_{origen} x LEFT JOIN {tabla} t USING (id_centro, {clave})
               WHERE t.id_centro IS NULL OR {diferencias})
    THEN RAISE EXCEPTION 'Diferencias con la fuente conciliada en {tabla}'; END IF;
END $$;
"""


def ejecutar(aplicar):
    planta = ["cantidad", "denominacion_fuente", "medio_verificacion", "archivo_anexo", "localizador"]
    infra = ["descripcion_original", "fuente", "archivo_anexo", "localizador"]
    centros = preparar("centro_planta_turistica", ["tipo_servicio"], planta, "tipo_servicio")
    exigir(centros == preparar("centro_infraestructura", ["componente", "categoria"], infra, "componente"),
           "Los archivos corresponden a distintos conjuntos de centros.")
    sql = """BEGIN;
SET LOCAL search_path = sigtur, pg_catalog;
SELECT pg_advisory_xact_lock(824027006);
LOCK TABLE destino_turistico, centro_soporte IN SHARE MODE;
"""
    if aplicar:
        sql += MIGRACION.read_text(encoding="utf-8")
    sql += r"""
CREATE TEMP TABLE anexo4_planta (destino text, centro text, tipo_servicio text, cantidad integer, denominacion_fuente text,
    medio_verificacion text, archivo_anexo text, localizador text, PRIMARY KEY (destino, centro, tipo_servicio)) ON COMMIT DROP;
CREATE TEMP TABLE anexo4_infra (destino text, centro text, componente text, categoria text, descripcion_original text,
    fuente text, archivo_anexo text, localizador text, PRIMARY KEY (destino, centro, componente)) ON COMMIT DROP;
\copy anexo4_planta FROM 'centro_planta_turistica.csv' WITH (FORMAT csv, HEADER)
\copy anexo4_infra FROM 'centro_infraestructura.csv' WITH (FORMAT csv, HEADER)
DO $$ BEGIN
    IF EXISTS (SELECT p.destino, p.centro FROM (SELECT DISTINCT destino, centro FROM anexo4_planta) p
               LEFT JOIN destino_turistico d ON d.nombre = p.destino
               LEFT JOIN centro_soporte c ON c.id_destino = d.id_destino AND c.nombre = p.centro
               GROUP BY p.destino, p.centro HAVING count(c.id_centro) <> 1)
    THEN RAISE EXCEPTION 'Hay centros sin coincidencia única por destino y nombre'; END IF;
END $$;
"""
    if aplicar:
        sql += """
INSERT INTO catalogo_servicio_centro_soporte SELECT DISTINCT tipo_servicio FROM anexo4_planta ON CONFLICT DO NOTHING;
INSERT INTO catalogo_componente_centro_soporte SELECT DISTINCT componente, categoria FROM anexo4_infra ON CONFLICT DO NOTHING;
"""
    sql += """
DO $$ BEGIN
    IF EXISTS (SELECT componente, categoria FROM anexo4_infra EXCEPT SELECT componente, categoria FROM catalogo_componente_centro_soporte)
    THEN RAISE EXCEPTION 'Clasificación de infraestructura distinta de la fuente'; END IF;
END $$;
"""
    sql += detalle("centro_soporte_planta_turistica", "anexo4_planta", "tipo_servicio", planta, aplicar)
    sql += detalle("centro_soporte_infraestructura", "anexo4_infra", "componente", infra, aplicar)
    psql(sql + ("COMMIT;" if aplicar else "ROLLBACK;"), DATOS)
    print(f"Datos conciliados y verificados en Supabase para {len(centros)} centros de soporte.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--aplicar", action="store_true", help="Crear los catálogos y añadir las observaciones.")
    ejecutar(parser.parse_args().aplicar)
