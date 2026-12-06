"""Carga o verifica los detalles del Anexo 4 conciliados en data/clean/anexo4."""

import argparse
import csv
import re
import tempfile
from decimal import Decimal
from pathlib import Path

from cargar_recursos import RAIZ, exigir, psql


DATOS = RAIZ / "data/clean/anexo4"
RUTAS = (
    "id_recurso id_destino id_centro orden_tramo tramo tipo_acceso tipo_via condicion "
    "distancia_fuente distancia_km tiempo_fuente tiempo_minutos centro_fuente fuente archivo_anexo pagina_seccion"
).split()
FLUJO = "id_recurso anio tipo_visitante cantidad indicador tipo_medicion ambito fuente archivo_anexo localizador".split()


def distancia_km(texto):
    # En las filas con una distancia sin unidad el encabezado especifica km.
    dato = re.fullmatch(r"(\d+(?:[.,]\d+)?)\s*(km[s]?|m|mts?|metros)?\.?", texto.strip().lower())
    if dato:
        numero = Decimal(dato[1].replace(",", "."))
        return numero / 1000 if (dato[2] or "").startswith("m") else numero
    return None


def tiempo_minutos(texto):
    texto = re.sub(r"[().]", "", texto.lower()) if not re.search(r"\d[.,]\d", texto) else texto.lower()
    if re.fullmatch(r"\d+\.5 horas?", texto):
        return Decimal(texto.split()[0]) * 60
    # Se conserva el literal de tiempos sin unidad, con notación dudosa o de ida y vuelta.
    horas = r"(?:(\d+)\s*(?:horas?|hrs?|h)\s*)?"
    minutos = r"(?:(?:y\s+)?(\d+)\s*(?:minutos?|min|m))?"
    dato = re.fullmatch(horas + minutos, texto.strip())
    if dato and any(dato.groups()):
        return 60 * int(dato[1] or 0) + int(dato[2] or 0)
    return None


def leer(nombre):
    with (DATOS / nombre).open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def escribir(ruta, filas, columnas):
    with ruta.open("w", newline="", encoding="utf-8") as f:
        csv.writer(f).writerows([fila[c] for c in columnas] for fila in filas)


def cargar(aplicar):
    rutas, flujo = leer("conectividad.csv"), leer("flujo.csv")
    exigir(rutas and flujo, "Falta el detalle de los anexos.")
    for fila in rutas:
        fila["distancia_km"] = distancia_km(fila["distancia_fuente"])
        fila["tiempo_minutos"] = tiempo_minutos(fila["tiempo_fuente"])
    # Los ID de recursos provienen del inventario nacional. El centro se resuelve por
    # su nombre conciliado en el destino del atractivo, incluso cuando es secundario.
    entrada_ruta = [c for c in RUTAS if c not in ("id_destino", "id_centro")] + ["centro_soporte"]
    columnas_r = ", ".join(RUTAS)
    columnas_f = ", ".join(FLUJO)
    proyeccion = ", ".join({"id_destino": "a.id_destino", "id_centro": "c.id_centro"}.get(col, "x." + col) for col in RUTAS)
    ddl = (RAIZ / "db/migrations/005_atractivo_principal_detalles.sql").read_text(encoding="utf-8")
    with tempfile.TemporaryDirectory(prefix="sigtur-anexo4-") as tmp:
        escribir(Path(tmp) / "rutas.csv", rutas, entrada_ruta)
        escribir(Path(tmp) / "flujo.csv", flujo, FLUJO)
        sql = """BEGIN;
SET LOCAL search_path = sigtur, pg_catalog;
SELECT pg_advisory_xact_lock(824027005);
LOCK TABLE atractivo_principal, centro_soporte IN SHARE MODE;
"""
        if aplicar:
            sql += ddl
        sql += f"""
CREATE TEMP TABLE x_ruta AS SELECT {", ".join(entrada_ruta[:-1])}, NULL::text AS centro_soporte
    FROM atractivo_principal_conectividad WITH NO DATA;
CREATE TEMP TABLE x_flujo AS SELECT {columnas_f} FROM atractivo_principal_flujo WITH NO DATA;
\\copy x_ruta FROM 'rutas.csv' WITH (FORMAT csv)
\\copy x_flujo FROM 'flujo.csv' WITH (FORMAT csv)
CREATE TEMP TABLE x_relacion AS SELECT {proyeccion} FROM x_ruta x
    JOIN atractivo_principal a USING (id_recurso)
    JOIN centro_soporte c ON c.id_destino = a.id_destino AND c.nombre = x.centro_soporte;
ALTER TABLE x_relacion ADD PRIMARY KEY (id_recurso, id_centro, orden_tramo);
ALTER TABLE x_flujo ADD PRIMARY KEY (id_recurso, anio, tipo_visitante, indicador, tipo_medicion, ambito);
DO $$ BEGIN
    IF EXISTS (
        SELECT FROM x_ruta x WHERE 1 <> (
            SELECT count(*) FROM atractivo_principal a JOIN centro_soporte c USING (id_destino)
            WHERE a.id_recurso = x.id_recurso AND c.nombre = x.centro_soporte
        )
    ) THEN RAISE EXCEPTION 'Hay un atractivo o un centro sin correspondencia única en su destino'; END IF;
END $$;
"""
        if aplicar:
            sql += f"""
INSERT INTO atractivo_principal_conectividad ({columnas_r}) SELECT {columnas_r} FROM x_relacion ON CONFLICT DO NOTHING;
INSERT INTO atractivo_principal_flujo ({columnas_f}) SELECT {columnas_f} FROM x_flujo ON CONFLICT DO NOTHING;
"""
        sql += f"""
DO $$ BEGIN
    IF EXISTS (SELECT {columnas_r} FROM x_relacion EXCEPT SELECT {columnas_r} FROM atractivo_principal_conectividad)
        OR EXISTS (SELECT {columnas_f} FROM x_flujo EXCEPT SELECT {columnas_f} FROM atractivo_principal_flujo)
    THEN RAISE EXCEPTION 'Hay valores diferentes a los conciliados en los anexos'; END IF;
END $$;
"""
        psql(sql + ("COMMIT;" if aplicar else "ROLLBACK;"), tmp)
    print(f"Supabase: {len(rutas)} tramos y {len(flujo)} observaciones anuales verificados.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--aplicar", action="store_true", help="Crear las tablas e incorporar los registros nuevos.")
    cargar(parser.parse_args().aplicar)
