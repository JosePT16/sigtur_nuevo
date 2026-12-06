"""Carga transaccional del inventario de noviembre de 2026 en SIGTUR (Supabase)."""

import argparse
import csv
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
import unicodedata
from collections import Counter, defaultdict
from decimal import Decimal
from pathlib import Path
from urllib.parse import unquote, urlsplit

from extraer_fichas_irt import codigo_enlace, leer_excel


RAIZ = Path(__file__).resolve().parents[1]
EXCEL = RAIZ / "data/raw/3.11.2026 IRT Pajuelo.xlsx"
HUELLA = "90595c12360a1ed4d238b3d0b91dba0434af75add8620fa31886b98460d820a4"
CAPTURA = RAIZ / "data/extraido/irt" / HUELLA[:12]
FECHA_CORTE = "2026-11-03"

# Destino, columnas originales en orden de carga y catálogo de cada dominio cerrado.
DETALLES = {
    "tipo_de_visitante": ("visita", "tipo_de_visitante cantidad fuente_de_datos ano observacion", {"tipo_de_visitante": "visitante"}),
    "ruta_de_acceso_al_recurso": ("ruta_acceso", "recorrido tramo detalle tipo_de_acceso medio_de_transporte tipo_de_via_terrestre distancia_en_kms_tiempo",
                                   {"tipo_de_acceso": "tipo_acceso", "medio_de_transporte": "transporte", "tipo_de_via_terrestre": "via_terrestre"}),
    "tipo_de_ingreso": ("ingreso", "tipo_de_ingreso observaciones", {"tipo_de_ingreso": "tipo_ingreso"}),
    "epoca_propicia_de_visita_al_recurso": ("epoca_visita", "epoca_propicia_de_visita_al_recurso especificacion hora_de_visita_especificacion observaciones",
                                             {"epoca_propicia_de_visita_al_recurso": "epoca_visita"}),
    "actividades_desarrolladas_dentro_del_recurso_turistico": ("actividad", "actividad tipo observacion", {"actividad": "grupo_actividad"}),
    "condiciones_de_accesibilidad_al_visitante": ("accesibilidad", "visitante instalacion actividades_y_o_programas equipamiento observacion",
                                                  {"visitante": "visitante_accesibilidad"}),
    "saneamiento_fisico_legal": ("saneamiento", "campo valor", {"campo": "campo_saneamiento"}),
    "datos_del_responsable": ("responsable", "campo valor", {"campo": "campo_responsable"}),
}
for ambito in ("dentro", "fuera"):
    DETALLES[f"servicios_turisticos_actuales_{ambito}_del_recurso"] = (
        "servicio", "instalacion servicio tipo_de_servicio observacion", {"instalacion": "instalacion", "servicio": "servicio"})
    campo = "servicio_complementario" if ambito == "dentro" else "servicio"
    DETALLES[f"servicios_complementarios_{ambito}_del_recurso"] = (
        "servicio_complementario", f"{campo} observacion", {campo: "servicio_complementario"})
    DETALLES[f"infraestructura_basica_{ambito}_del_recurso"] = (
        "infraestructura", "infraestructura observacion", {"infraestructura": "infraestructura"})

NARRATIVA = ("descripcion", "estado_actual", "particularidades", "reconocimientos", "observaciones")
CATALOGOS = """visitante tipo_acceso transporte via_terrestre tipo_ingreso epoca_visita grupo_actividad actividad
               instalacion servicio tipo_servicio servicio_complementario infraestructura visitante_accesibilidad
               campo_saneamiento campo_responsable seccion""".split()
CLASIFICACION = ("categoria_recurso", "tipo_recurso", "subtipo_recurso", "jerarquia_recurso")
ORDEN_CARGA = [*CLASIFICACION, *("catalogo_" + t for t in CATALOGOS), "recursos", "recurso_coordenada_observada",
               "recurso_seccion", "recurso_cabecera", *dict.fromkeys("recurso_" + d[0] for d in DETALLES.values()),
               "referencia_ficha", "recurso_referencia"]


def exigir(condicion, mensaje):
    if not condicion:
        raise ValueError(mensaje)


def normalizar(texto):
    return re.sub("[^A-Z0-9]", "", unicodedata.normalize("NFKD", texto.upper()).encode("ascii", "ignore").decode())


def buscar_distrito(campos, distritos):
    region, provincia, distrito = (normalizar(campos[k]) for k in ("Departamento", "Provincia", "Distrito"))
    if (region, provincia) == ("ICA", "NAZCA"):
        provincia = "NASCA"
    if (region, provincia) == ("CALLAO", "CALLAO"):
        provincia = "PROVCONSTDELCALLAO"
    # Variantes de nombre específicas de la provincia. Para Pampas Grande, Ley 29846.
    distrito = {
        ("ANCASH", "HUARAZ", "PAMPAS"): "PAMPASGRANDE",
        ("HUANUCO", "LEONCIOPRADO", "DANIELALOMIASROBLES"): "DANIELALOMIAROBLES",
        ("HUANUCO", "HUANUCO", "QUISQUI"): "QUISQUIKICHKI",
        ("CUSCO", "LACONVENCION", "QUIMBIRI"): "KIMBIRI",
        ("AMAZONAS", "LUYA", "SANFRANCISCODELYESO"): "SANFRANCISCODEYESO",
    }.get((region, provincia, distrito), distrito)
    return distritos[region, provincia, distrito]


def entorno_psql():
    linea, = (s for s in (RAIZ / ".env.vercel").read_text(encoding="utf-8-sig").splitlines() if s.startswith("DATABASE_URL="))
    url = urlsplit(linea.split("=", 1)[1].strip().strip("\"'"))
    exigir(url.scheme in ("postgres", "postgresql") and url.hostname.endswith(".pooler.supabase.com")
           and url.username and url.password and url.path == "/postgres", "Se requiere la conexión remota de Supabase.")
    entorno = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
    entorno.update(PGHOST=url.hostname, PGPORT=str(url.port or 5432), PGDATABASE="postgres", PGUSER=unquote(url.username),
                   PGPASSWORD=unquote(url.password), PGSSLMODE="verify-full", PGSSLROOTCERT=str(RAIZ / "lib/supabase-ca.pem"),
                   PGCONNECT_TIMEOUT="12", PGCLIENTENCODING="UTF8")
    exe = shutil.which("psql") or next(iter(sorted(Path("C:/Program Files/PostgreSQL").glob("*/bin/psql.exe"), reverse=True)), None)
    exigir(exe, "Se requiere psql para ejecutar COPY.")
    return str(exe), entorno


def psql(sql, directorio=None):
    exe, entorno = entorno_psql()
    proc = subprocess.run([exe, "-X", "-q", "-w", "-v", "ON_ERROR_STOP=1", "-f", "-"], input=sql.encode(),
                          capture_output=True, cwd=directorio, env=entorno)
    if proc.returncode:
        raise RuntimeError(proc.stderr.decode("utf-8", "replace"))
    return proc.stdout.decode("utf-8")


def ubigeo_remoto():
    datos = psql("COPY (SELECT r.nombre,p.nombre,d.nombre,d.codigo_distrito FROM sigtur.distrito d "
                 "JOIN sigtur.provincia p USING(codigo_provincia) JOIN sigtur.region r USING(codigo_region)) TO STDOUT WITH CSV;")
    distritos = {}
    for reg, prov, dist, codigo in csv.reader(io.StringIO(datos)):
        k = tuple(map(normalizar, (reg, prov, dist)))
        exigir(k not in distritos, f"Ubigeo ambiguo: {k}")
        distritos[k] = codigo
    return distritos


class Carga:
    def __init__(self, directorio):
        self.archivos = {t: (directorio / t).open("w", encoding="utf-8", newline="") for t in ORDEN_CARGA}
        self.conteos = Counter()
        self.catalogos = defaultdict(set)
        self.ids = defaultdict(dict)

    def fila(self, tabla, *valores):
        # COPY en formato text distingue nulos, cadenas vacías, barras y saltos originales.
        def escapar(v):
            if v is None:
                return r"\N"
            return str(v).replace("\\", "\\\\").replace("\t", r"\t").replace("\r", r"\r").replace("\n", r"\n")
        self.archivos[tabla].write("\t".join(map(escapar, valores)) + "\n")
        self.conteos[tabla] += 1

    def identificador(self, tabla, *valores):
        if valores not in self.ids[tabla]:
            numero = len(self.ids[tabla]) + 1
            self.ids[tabla][valores] = numero
            self.fila(tabla, numero, *valores)
        return self.ids[tabla][valores]

    def cerrar(self):
        for archivo in self.archivos.values():
            archivo.close()

    def ficha(self, f, codigo):
        textos = {}
        for orden, s in enumerate([dict(clave="cabecera", titulo="Cabecera", **f["cabecera"]), *f["secciones"]]):
            k = s["clave"]
            self.catalogos["seccion"].add((k, s["titulo"]))
            self.fila("recurso_seccion", codigo, k, orden)
            for i, ref in enumerate(s["referencias"], 1):
                id_ref = self.identificador("referencia_ficha", ref["tipo"], ref["url"], ref["etiqueta"])
                self.fila("recurso_referencia", codigo, k, i, id_ref)
            if k in NARRATIVA:
                textos[k] = s["texto"]
            else:
                exigir(k == "cabecera" or not s["texto"], f"Texto sin destino: {codigo}/{k}")
            if k == "cabecera":
                exigir(len(s["tablas"]) == 1 and s["texto"] == f["nombre"], f"Cabecera inesperada: {codigo}")
                for i, row in enumerate(s["tablas"][0]["filas"], 1):
                    if row.get("campo"):
                        self.fila("recurso_cabecera", codigo, i, row["campo"], row.get("valor"))
                continue
            if k not in DETALLES:
                exigir(k in (*NARRATIVA, "galeria_de_fotos") and not s["tablas"], f"Sección desconocida: {k}")
                continue
            exigir(len(s["tablas"]) == 1, f"Cantidad de tablas inesperada: {codigo}/{k}")
            tabla = s["tablas"][0]
            destino, columnas, catalogos = DETALLES[k]
            columnas = columnas.split()
            marcas = {}
            for celda in tabla["detalles_celdas"]:
                if celda["controles"]:
                    control, = celda["controles"]
                    exigir(destino == "saneamiento" and control["tipo"] == "checkbox", f"Control inesperado: {k}")
                    marcas[celda["fila"]] = control["marcado"]
            for i, row in enumerate(tabla["filas"], 1):
                exigir(all(c in columnas or v is None for c, v in row.items()), f"Campo sin destino: {k}/{codigo}")
                for campo, catalogo in catalogos.items():
                    if row.get(campo) is not None:
                        self.catalogos[catalogo].add((row[campo],))
                if destino == "actividad" and row.get("tipo"):
                    self.catalogos["actividad"].add((row["actividad"], row["tipo"]))
                if destino == "servicio" and row.get("tipo_de_servicio"):
                    self.catalogos["tipo_servicio"].add((row["servicio"], row["tipo_de_servicio"]))
                ambito = ["dentro" if "_dentro_" in k else "fuera"] if destino in ("servicio", "servicio_complementario", "infraestructura") else []
                extras = [marcas.get(i)] if destino == "saneamiento" else []
                self.fila("recurso_" + destino, codigo, *ambito, i, *(row.get(c) for c in columnas), *extras)
        return textos

    def recurso(self, fila, ficha, distritos):
        c = fila["campos"]
        codigo = codigo_enlace(fila["enlace_excel"])
        exigir(str(c["N°"]) == str(c["Ficha"]) == codigo, f"Código de Excel inconsistente: {codigo}")
        numero, nombre = c["Categoría"].split(". ", 1)
        categoria = self.identificador("categoria_recurso", int(numero), nombre)
        prefijo = re.fullmatch(r"([A-ZÑ])\. (.+)", c["Tipo"])
        tipo = self.identificador("tipo_recurso", categoria, prefijo[1] if prefijo else None, prefijo[2] if prefijo else c["Tipo"])
        subtipo = self.identificador("subtipo_recurso", tipo, c["Subtipo"]) if c["Subtipo"] != "--" else None
        jerarquia = self.identificador("jerarquia_recurso", c["Jerarquía"])
        lat, lon = (Decimal(str(c[k])) if c[k] != "--" else None for k in ("Latitud", "Longitud"))
        if lat is None or lon is None or abs(lat) > 90 or abs(lon) > 180:
            motivo = "Sin coordenadas publicadas" if lat is None or lon is None else "Coordenada fuera del rango geográfico"
            self.fila("recurso_coordenada_observada", codigo, c["Latitud"], c["Longitud"], motivo)
            lat = lat if lat is not None and abs(lat) <= 90 else None
            lon = lon if lon is not None and abs(lon) <= 180 else None
        textos = self.ficha(ficha, codigo) if ficha else {}
        f = ficha or {}
        h = f.get("campos", {})
        self.fila("recursos", codigo, c["Nombre"], buscar_distrito(c, distritos), f.get("nombre"),
                  categoria, tipo, subtipo, jerarquia, None, None, FECHA_CORTE, c["Fecha Creación"], c["Fecha Modificación"],
                  lat, lon, h.get("altitud"), h.get("toponimia"), h.get("referencia"), h.get("otros"),
                  *(textos.get(k) for k in NARRATIVA), f.get("url") or fila["enlace_excel"], f.get("sha256_html"))


def preparar(carga, distritos):
    exigir(hashlib.sha256(EXCEL.read_bytes()).hexdigest() == HUELLA, "El Excel no corresponde a esta migración.")
    filas = leer_excel(EXCEL)
    indice = json.loads((CAPTURA / "indice.json").read_bytes())
    exigir(indice["sha256_excel"] == HUELLA and len(filas) == len(indice["filas"]) == 6313, "Índice incompatible.")
    vistos = set()
    descargadas = 0
    with (CAPTURA / "fichas.jsonl").open("rb") as fichas:
        for fila, apuntador in zip(filas, indice["filas"], strict=True):
            codigo = codigo_enlace(fila["enlace_excel"])
            exigir(codigo not in vistos and all(fila[k] == apuntador[k] for k in fila), f"Fila incoherente: {codigo}")
            vistos.add(codigo)
            ficha = None
            if apuntador.get("linea_jsonl"):
                descargadas += 1
                ficha = json.loads(next(fichas))
                exigir(ficha["cod_ficha"] == codigo == ficha["campos"]["codigo"] and apuntador["linea_jsonl"] == descargadas
                       and ficha["origen_excel"]["filas"] == [fila] and ficha["origen_excel"]["sha256"] == HUELLA,
                       f"Ficha fuera de orden o de otro origen: {codigo}")
            else:
                exigir(codigo == "14727" and apuntador.get("error"), f"Falta una ficha inesperada: {codigo}")
            carga.recurso(fila, ficha, distritos)
        exigir(not fichas.read(1) and descargadas == indice["fichas_distintas"], "Número de fichas inconsistente.")
    for tabla, nombres in carga.catalogos.items():
        for valores in sorted(nombres):
            carga.fila("catalogo_" + tabla, *valores)
    return descargadas


def aplicar(carga, descargadas, directorio):
    ddl = RAIZ / "db/migrations"
    sql = ["BEGIN;", (ddl / "002_recursos.sql").read_text(encoding="utf-8")]
    for tabla in ORDEN_CARGA:
        sql.append(f"\\copy sigtur.{tabla} FROM '{tabla}'")
    for tabla, pk in zip((*CLASIFICACION, "referencia_ficha"), ("id_categoria", "id_tipo", "id_subtipo", "id_jerarquia", "id_referencia"), strict=True):
        sql.append(f"SELECT setval(pg_get_serial_sequence('sigtur.{tabla}','{pk}'),max({pk})) FROM {tabla};")
    for tabla in ORDEN_CARGA:
        sql.append(f"DO $$ BEGIN IF (SELECT count(*) FROM {tabla}) <> {carga.conteos[tabla]} THEN "
                   f"RAISE EXCEPTION 'Recuento incorrecto en {tabla}'; END IF; END $$;")
    sql.append(f"""DO $$ BEGIN
        IF (SELECT count(*) FROM recursos WHERE sha256_ficha IS NOT NULL) <> {descargadas}
           OR EXISTS (SELECT FROM recursos WHERE id_destino IS NOT NULL OR id_producto IS NOT NULL
                       OR fecha_actualizacion <> DATE '{FECHA_CORTE}' OR codigo_distrito IS NULL)
           OR EXISTS (SELECT FROM recursos WHERE sha256_ficha IS NOT NULL AND descripcion IS NULL)
        THEN RAISE EXCEPTION 'Falló la conciliación de los recursos'; END IF; END $$;""")
    sql += [(ddl / "002_retirar_atractivo.sql").read_text(encoding="utf-8"), "COMMIT;"]
    psql("\n".join(sql), directorio)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--aplicar", action="store_true", help="Reemplaza el inventario anterior en Supabase.")
    args = parser.parse_args()
    distritos = ubigeo_remoto()
    with tempfile.TemporaryDirectory(prefix="sigtur-recursos-") as temporal:
        directorio = Path(temporal)
        carga = Carga(directorio)
        try:
            descargadas = preparar(carga, distritos)
        finally:
            carga.cerrar()
        print(f"{carga.conteos['recursos']} recursos, {descargadas} fichas.", flush=True)
        print(dict(carga.conteos), flush=True)
        if args.aplicar:
            aplicar(carga, descargadas, directorio)
            print("Reemplazo confirmado en Supabase.")


if __name__ == "__main__":
    main()
