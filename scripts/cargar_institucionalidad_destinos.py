"""Carga o contrasta en Supabase las menciones conciliadas de los anexos 4."""

import argparse
import csv
import re
import shutil
import tempfile
from collections import Counter
from datetime import datetime
from pathlib import Path

from openpyxl import load_workbook

from cargar_recursos import RAIZ, exigir, psql


DATOS = RAIZ / "data/clean/anexo4"
DIRECTORIO = RAIZ / "data/raw/3908763-directorio-nacional-de-municipalidades-provinciales-y-distritales-noviembre-2026.xlsx"
MIGRACION = RAIZ / "db/migrations/007_destino_institucionalidad.sql"
MIGRACION_VOCACION = RAIZ / "db/migrations/008_destino_vocacion.sql"


def preparar_directorio(carpeta):
    libro = load_workbook(DIRECTORIO, data_only=True, read_only=True)
    try:
        hoja = libro["Directorio_MP_y_MD"]
        fecha = datetime.strptime(hoja["A3"].value, "Actualizado al %d/%m/%Y").date()
        filas = hoja.iter_rows(min_row=4, max_col=5, values_only=True)
        exigir(next(filas) == ("Ubigeo", "Departamento", "Provincia", "Distrito", "Cargo"),
               "Cambió la estructura del directorio municipal.")
        cargos = {"Alcalde Provincial": "Provincial", "Alcalde Distrital": "Distrital"}
        tipos = {}
        for ubigeo, departamento, provincia, distrito, cargo in filas:
            if all(v is None for v in (departamento, provincia, distrito, cargo)) and (
                ubigeo is None or re.match(r"^(Nota:|Fuente:|\d+/ )", str(ubigeo))
            ):
                continue
            exigir(re.fullmatch(r"[0-9]{6}", str(ubigeo)) and ubigeo not in tipos and cargo in cargos,
                   f"Revisar código o nivel municipal del directorio en {ubigeo!r}.")
            tipos[ubigeo] = cargos[cargo]
        exigir(Counter(tipos.values()) == {"Provincial": 196, "Distrital": 1697},
               "El directorio no coincide con el corte de noviembre de 2026.")
    finally:
        libro.close()
    with (carpeta / "municipalidad.csv").open("w", encoding="utf-8", newline="") as archivo:
        escritor = csv.writer(archivo)
        escritor.writerow(["ubigeo", "tipo_municipalidad", "fecha_directorio"])
        escritor.writerows((u, tipo, fecha) for u, tipo in sorted(tipos.items()))


PREPARAR = r"""
CREATE TEMP TABLE m (ubigeo text PRIMARY KEY, tipo_municipalidad text NOT NULL, fecha_directorio date NOT NULL) ON COMMIT DROP;
CREATE TEMP TABLE f (destino text PRIMARY KEY, ppv text, archivo_ppv text, localizador_ppv text,
    vocacion_turistica text, archivo_vocacion text, localizador_vocacion text) ON COMMIT DROP;
CREATE TEMP TABLE dm (destino text REFERENCES f, ubigeo text REFERENCES m,
    nombre_en_anexo text NOT NULL, archivo_anexo text NOT NULL, localizador text NOT NULL,
    PRIMARY KEY (destino, ubigeo)) ON COMMIT DROP;
CREATE TEMP TABLE da (destino text NOT NULL REFERENCES f, nombre text NOT NULL, ambito text, grupo text NOT NULL,
    nombre_en_anexo text NOT NULL, archivo_anexo text NOT NULL, localizador text NOT NULL,
    UNIQUE NULLS NOT DISTINCT (destino, nombre, ambito, grupo)) ON COMMIT DROP;
\copy m FROM 'municipalidad.csv' WITH (FORMAT csv, HEADER MATCH)
\copy f FROM 'destino_caracterizacion.csv' WITH (FORMAT csv, HEADER MATCH)
\copy dm FROM 'destino_municipalidad.csv' WITH (FORMAT csv, HEADER MATCH)
\copy da FROM 'destino_actor.csv' WITH (FORMAT csv, HEADER MATCH)
DO $$ BEGIN
    IF EXISTS (SELECT f.destino FROM f LEFT JOIN destino_turistico d ON d.nombre = f.destino
               GROUP BY f.destino HAVING count(d.id_destino) <> 1) THEN
        RAISE EXCEPTION 'Destino sin coincidencia única en Supabase';
    END IF;
    IF EXISTS (SELECT 1 FROM m LEFT JOIN distrito ON codigo_distrito = ubigeo WHERE codigo_distrito IS NULL) OR
       EXISTS (SELECT 1 FROM dm JOIN destino_turistico d ON d.nombre = dm.destino
               WHERE NOT EXISTS (SELECT FROM destino_region dr WHERE dr.id_destino = d.id_destino
                                 AND dr.codigo_region = left(dm.ubigeo, 2))) THEN
        RAISE EXCEPTION 'Ubigeo inexistente o fuera de las regiones del destino';
    END IF;
END $$;
"""

APLICAR = r"""
INSERT INTO municipalidad (ubigeo, tipo_municipalidad, fecha_directorio)
    SELECT ubigeo, tipo_municipalidad, fecha_directorio FROM m ON CONFLICT DO NOTHING;
UPDATE destino_turistico d SET ppv = f.ppv
    FROM f WHERE f.destino = d.nombre AND d.ppv IS NULL AND f.ppv IS NOT NULL;
\if :esquema_anterior
UPDATE destino_turistico d SET vocacion_turistica = f.vocacion_turistica
    FROM f WHERE f.destino = d.nombre AND d.vocacion_turistica IS NULL AND f.vocacion_turistica IS NOT NULL;
\endif
INSERT INTO destino_municipalidad (id_destino, ubigeo, nombre_en_anexo, archivo_anexo, localizador)
    SELECT d.id_destino, x.ubigeo, x.nombre_en_anexo, x.archivo_anexo, x.localizador
    FROM dm x JOIN destino_turistico d ON d.nombre = x.destino ON CONFLICT DO NOTHING;
INSERT INTO catalogo_actor (nombre, ambito)
    SELECT DISTINCT x.nombre, x.ambito FROM da x
    WHERE NOT EXISTS (SELECT FROM catalogo_actor a WHERE a.nombre = x.nombre
                      AND a.ambito IS NOT DISTINCT FROM x.ambito) ON CONFLICT DO NOTHING;
INSERT INTO actor_grupo (id_actor, grupo)
    SELECT DISTINCT a.id_actor, x.grupo FROM da x JOIN catalogo_actor a
    ON a.nombre = x.nombre AND a.ambito IS NOT DISTINCT FROM x.ambito ON CONFLICT DO NOTHING;
INSERT INTO destino_actor (id_destino, id_actor, grupo, nombre_en_anexo, archivo_anexo, localizador)
    SELECT d.id_destino, a.id_actor, x.grupo, x.nombre_en_anexo, x.archivo_anexo, x.localizador
    FROM da x JOIN destino_turistico d ON d.nombre = x.destino JOIN catalogo_actor a
    ON a.nombre = x.nombre AND a.ambito IS NOT DISTINCT FROM x.ambito ON CONFLICT DO NOTHING;
"""

VERIFICAR = r"""
SELECT to_regclass('sigtur.destino_vocacion') IS NOT NULL AS normalizada \gset
\if :normalizada
DO $$ BEGIN
    IF EXISTS (SELECT FROM f JOIN destino_turistico d ON d.nombre = f.destino
        WHERE f.vocacion_turistica IS NOT NULL AND (vocaciones_desde_texto(f.vocacion_turistica) IS NULL OR
            ARRAY(SELECT nombre FROM unnest(vocaciones_desde_texto(f.vocacion_turistica)) v(nombre) ORDER BY nombre)
            IS DISTINCT FROM ARRAY(SELECT nombre FROM destino_vocacion JOIN vocacion_turistica USING (id_vocacion)
                WHERE id_destino = d.id_destino ORDER BY nombre)))
        THEN RAISE EXCEPTION 'Diferencias en las vocaciones de los destinos'; END IF;
END $$;
SELECT count(DISTINCT id_destino) AS con_vocacion FROM destino_vocacion \gset
\else
DO $$ BEGIN
    IF EXISTS (SELECT FROM f JOIN destino_turistico d ON d.nombre = f.destino
        WHERE f.vocacion_turistica IS NOT NULL AND f.vocacion_turistica IS DISTINCT FROM d.vocacion_turistica)
        THEN RAISE EXCEPTION 'Diferencias en las vocaciones de los destinos'; END IF;
END $$;
SELECT count(vocacion_turistica) AS con_vocacion FROM destino_turistico \gset
\endif
DO $$ BEGIN
    IF EXISTS (SELECT * FROM m EXCEPT SELECT ubigeo, tipo_municipalidad, fecha_directorio FROM municipalidad)
        THEN RAISE EXCEPTION 'Diferencias con el directorio municipal'; END IF;
    IF EXISTS (SELECT FROM f JOIN destino_turistico d ON d.nombre = f.destino
            WHERE f.ppv IS NOT NULL AND f.ppv IS DISTINCT FROM d.ppv)
        THEN RAISE EXCEPTION 'Diferencias en la PPV'; END IF;
    IF EXISTS (SELECT * FROM dm EXCEPT
            SELECT d.nombre, x.ubigeo, x.nombre_en_anexo, x.archivo_anexo, x.localizador
            FROM destino_municipalidad x JOIN destino_turistico d USING (id_destino))
        THEN RAISE EXCEPTION 'Diferencias en los vínculos municipales'; END IF;
    IF EXISTS (SELECT * FROM da EXCEPT
            SELECT d.nombre, a.nombre, a.ambito, x.grupo, x.nombre_en_anexo, x.archivo_anexo, x.localizador
            FROM destino_actor x JOIN destino_turistico d USING (id_destino)
            JOIN actor_grupo g USING (id_actor, grupo) JOIN catalogo_actor a USING (id_actor))
        THEN RAISE EXCEPTION 'Diferencias en los actores, grupos o fuentes'; END IF;
END $$;
SELECT (SELECT count(*) FROM municipalidad) AS municipalidades,
       (SELECT count(*) FROM destino_municipalidad) AS vinculos_municipales,
       (SELECT count(*) FROM catalogo_actor) AS actores,
       (SELECT count(*) FROM destino_actor) AS vinculos_actores,
       count(ppv) AS con_ppv, :con_vocacion AS con_vocacion, count(*) AS destinos
FROM destino_turistico;
"""


def ejecutar(aplicar):
    with tempfile.TemporaryDirectory() as temporal:
        carpeta = Path(temporal)
        preparar_directorio(carpeta)
        for nombre in ("destino_caracterizacion.csv", "destino_municipalidad.csv", "destino_actor.csv"):
            shutil.copyfile(DATOS / nombre, carpeta / nombre)
        sql = "BEGIN; SET LOCAL search_path = sigtur, pg_catalog; SELECT pg_advisory_xact_lock(824027007);\n"
        if aplicar:
            sql += "SELECT to_regclass('sigtur.destino_vocacion') IS NULL AS esquema_anterior \\gset\n"
            sql += "\\if :esquema_anterior\n" + MIGRACION.read_text(encoding="utf-8") + "\n\\endif\n"
        sql += PREPARAR
        if aplicar:
            sql += APLICAR + "\\if :esquema_anterior\n" + MIGRACION_VOCACION.read_text(encoding="utf-8") + "\n\\endif\n"
        sql += VERIFICAR
        print(psql(sql + ("COMMIT;" if aplicar else "ROLLBACK;"), carpeta).strip())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--aplicar", action="store_true", help="Crear las tablas y cargar los registros conciliados.")
    ejecutar(parser.parse_args().aplicar)
