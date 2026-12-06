"""Concilia únicamente DESTINOS 2024 y reemplaza sus entidades en Supabase."""

import argparse
import csv
import hashlib
import io
import os
import posixpath
import re
import tempfile
import unicodedata
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path
from zipfile import ZipFile

from openpyxl import load_workbook
from openpyxl.utils.cell import range_boundaries

from cargar_recursos import RAIZ, exigir, psql


LIBRO = RAIZ / "data/raw/Matriz resumen Destinos Turisticos_consolidado FINAL. Al 05.08.2026.xlsx"
HUELLA = "f34736710c2650dd4888902ea3bece1c1d3c0d885b2117b8de3220686cabc42a"
HOJA = "DESTINOS 2024"
REPORTE = RAIZ / "data/extraido/destinos_2024_pendientes.csv"
MARCA = re.compile(r"\(\s*(?:principal|\*+)\s*\)", re.I)


def limpio(valor):
    return " ".join((valor or "").split())


def clave(valor):
    # Mantener ñ distinta de n y conservar números y calificadores del nombre.
    texto = unicodedata.normalize("NFD", limpio(valor).casefold()).replace("n\u0303", "ñ")
    return " ".join(re.findall(r"[a-zñ0-9]+", "".join(c for c in texto if not unicodedata.combining(c))))


def sin_articulos(nombre):
    return " ".join(w for w in nombre.split() if w not in {"de", "del", "el", "la", "los", "las"})


def leer_hoja():
    exigir(hashlib.sha256(LIBRO.read_bytes()).hexdigest() == HUELLA, "La matriz cambió; revisar celdas y equivalencias.")
    libro = load_workbook(LIBRO, read_only=True, data_only=True)
    try:
        filas = list(libro[HOJA].values)
    finally:
        libro.close()
    # En lectura diferida openpyxl no expone rangos combinados. Abrir solo el XML de la hoja pedida.
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
          "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}
    with ZipFile(LIBRO) as z:
        hojas = ET.fromstring(z.read("xl/workbook.xml")).findall("m:sheets/m:sheet", ns)
        hoja, = (h for h in hojas if h.get("name") == HOJA)
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        ruta, = (e.get("Target") for e in rels if e.get("Id") == hoja.get("{%s}id" % ns["r"]))
        xml = ET.fromstring(z.read(ruta.lstrip("/") if ruta.startswith("/") else posixpath.join("xl", ruta)))
    anclas = {}
    for union in xml.findall("m:mergeCells/m:mergeCell", ns):
        col, inicio, fin_col, fin = range_boundaries(union.get("ref"))
        if inicio >= 8 and col == fin_col:
            anclas.update({(fila, col): inicio for fila in range(inicio, fin + 1)})
    campos = (2, 3, 6, 7, 8, 9, 10, 11, 12, 15)
    registros = []
    for n in range(8, len(filas) + 1):
        if not any(filas[n-1][c-1] is not None for c in campos):
            continue
        datos = {c: filas[anclas.get((n, c), n)-1][c-1] for c in campos}
        registros.append((n, datos, {c: anclas.get((n, c), n) for c in campos}))
    exigir(len(registros) == 1354, "Número inesperado de filas con información.")
    return registros


def consulta(sql):
    return list(csv.DictReader(io.StringIO(psql(f"COPY ({sql}) TO STDOUT WITH (FORMAT CSV, HEADER);"))))


def ambito_region(etiqueta):
    texto = clave(etiqueta).replace("birregional", "").strip()
    return "lima" if texto in {"lima metropolitana", "lima region"} else texto


def corresponde(recurso, etiqueta):
    if clave(recurso["region"]) != ambito_region(etiqueta):
        return False
    if clave(etiqueta) == "lima metropolitana":
        return recurso["provincia"] == "1501"
    if clave(etiqueta) == "lima region":
        return recurso["provincia"] != "1501"
    return True


# Equivalencias verificadas por nombre completo y lugar, siempre dentro de la región.
# I300 desambigua el nombre abreviado de H300 con la marca expresa de principal.
EQUIVALENCIAS = {
    ("huaca del sol y de la luna", "Trujillo"): ("114", "Huacas Del Sol Y La Luna"),
    ("huaca del sol y la luna", "Trujillo"): ("114", "Huacas Del Sol Y La Luna"),
    ("llanganuco", "Cordillera Blanca"): ("566", "Laguna Chinancocha - Llanganuco"),
    ("parque arqueologico de saqsaywaman", "Cusco"): ("904", "Parque Arqueológico Nacional de Saqsaywaman"),
    ("parque arqueologico de machu picchu", "Machu Picchu"): ("917", "Parque Arqueológico Nacional de Machu Picchu"),
    ("conjunto monumental belen iglesia belen museo arqueologico y etnografico del conjunto monumental belen", "Cajamarca"):
        ("638", "Conjunto Monumental Belén"),
}


class Conciliacion:
    def __init__(self, recursos):
        self.recursos = {r["id_recurso"]: r for r in recursos}
        self.nombres = defaultdict(set)
        self.variantes = defaultdict(set)
        for r in recursos:
            for nombre in (r["nombre"], r["nombre_ficha"], r["toponimia"]):
                k = clave(nombre)
                if k:
                    self.nombres[k].add(r["id_recurso"])
                    corto = sin_articulos(k)
                    if len(corto.split()) >= 2:
                        self.variantes[corto].add(r["id_recurso"])

    def buscar(self, nombre, regiones, destino):
        k = clave(MARCA.sub("", nombre))
        eq = EQUIVALENCIAS.get((k, destino))
        def locales(ids):
            return {i for i in ids if any(corresponde(self.recursos[i], reg) for reg in regiones)}
        candidatos = locales(self.nombres[k])
        if not candidatos:
            candidatos = locales(self.variantes[sin_articulos(k)])
        if not candidatos and eq:
            codigo, titulo = eq
            exigir(clave(self.recursos[codigo]["nombre"]) == clave(titulo), f"Cambió el recurso {codigo}")
            candidatos = locales({codigo})
        if len(candidatos) == 1:
            return next(iter(candidatos)), "", ""
        if candidatos:
            return None, "Más de un recurso compatible", ", ".join(sorted(candidatos, key=int))
        return None, "Sin coincidencia inequívoca en la región", ""


def centros(texto):
    if not texto or clave(texto) == "no corresponde":
        return []
    separados = {
        "Lima Cercado - San Isidro": ["Lima Cercado", "San Isidro"],
        "Mollepata y Santa Teresa": ["Mollepata", "Santa Teresa"],
        "Cusipata-Sicuani": ["Cusipata", "Sicuani"],
        "Pillcopata (Cusco) y Villa Salvación (Madre de Dios)": ["Pillcopata (Cusco)", "Villa Salvación (Madre de Dios)"],
    }
    return separados.get(limpio(texto), [limpio(v) for v in texto.splitlines() if limpio(v)])


def actividades(texto):
    ortografia = {
        "obervacion de flora": "Observación de flora",
        "visita a inmuebles singulaes": "Visita a inmuebles singulares",
        "tratamientos de bienestar mejora de ka salud": "Tratamientos de bienestar/mejora de la salud",
        "visita a espacios urbanos arquitectonicos singulars o especiales": "Visita a espacios urbanos arquitectónicos singulares o especiales",
        "visita a inmuebles singulares inmuebles paqtrimonio museos": "Visita a inmuebles singulares (inmuebles patrimonio, museos)",
    }
    divisiones = {
        "visita a monumentos arqueologicos prehispanicos observacion de paisaje cultural":
            ["Visita a monumentos arqueológicos prehispánicos", "Observación de paisaje cultural"],
        "toma de fotografias y filmaciones caminata trekking": ["Toma de fotografías y filmaciones", "Caminata/trekking"],
        "caminata por el campo zonas naturales observacion de flora y fauna": ["Caminata por el campo/zonas naturales", "Observación de flora y fauna"],
        "degustacion y preparacion de platos productos o bebidas tipicas rituales misticos o tradicionales":
            ["Degustación y preparación de platos, productos o bebidas típicas", "Rituales místicos o tradicionales"],
        "rapel canopy zip line escalada en roca": ["Rápel", "Canopy/Zip-Line", "Escalada en roca"],
        "ala delta y camping": ["Ala delta", "Camping"],
        "pesca deportiva natacion buceo motonautica tabla hawaiana surfing o bodyboard":
            ["Pesca deportiva", "Natación", "Buceo", "Motonáutica", "Tabla hawaiana (Surfing) o bodyboard"],
        "visita a monumentos arqueologicos prehispanicos prehispanicos": ["Visita a monumentos arqueológicos prehispánicos"],
    }
    for linea in (texto or "").splitlines():
        etiqueta = limpio(linea).rstrip(" .")
        if etiqueta:
            k = clave(etiqueta)
            yield from divisiones.get(k, [ortografia.get(k, etiqueta)])


def preparar():
    filas = leer_hoja()
    regiones = {clave(r["nombre"]): r["codigo_region"] for r in consulta("SELECT nombre,codigo_region FROM sigtur.region")}
    recursos = consulta("""SELECT r.id_recurso,r.nombre,r.nombre_ficha,r.toponimia,g.nombre region,
                                p.codigo_provincia provincia
        FROM sigtur.recursos r JOIN sigtur.distrito d USING(codigo_distrito)
        JOIN sigtur.provincia p USING(codigo_provincia) JOIN sigtur.region g USING(codigo_region)""")
    conciliacion = Conciliacion(recursos)
    tablas = defaultdict(set)
    destinos_regiones = defaultdict(set)
    for n, r, _ in filas:
        destino, region = limpio(r[6]), limpio(r[3])
        exigir(destino and region, f"Destino o región ausente en fila {n}")
        destinos_regiones[destino].add(region)
        tablas["destinos"].add((destino, limpio(r[2]), limpio(r[15])))
        tablas["regiones"].add((destino, regiones[ambito_region(region)], region))
    etiquetas = {}
    pendientes = []
    coincidencias = []
    for n, r, ancla in filas:
        destino, producto = limpio(r[6]), limpio(r[7])
        if producto:
            tablas["productos"].add((destino, producto))
            for actividad in actividades(r[10]):
                k = clave(actividad)
                etiquetas.setdefault(k, actividad)
                tablas["actividades"].add((destino, producto, etiquetas[k]))
        for col, tipo in ((11, "principal"), (12, "secundario")):
            for nombre in centros(r[col]):
                tablas["centros"].add((destino, tipo, nombre))
        for col, papel in ((8, "Principal del destino"), (9, "Recurso de producto")):
            if not r[col] or ancla[col] != n:
                continue
            nombres = r[col].splitlines() if col == 8 else [r[col]]
            for nombre in filter(None, map(limpio, nombres)):
                ambitos = destinos_regiones[destino] if col == 8 else [r[3]]
                codigo, motivo, candidatos = conciliacion.buscar(nombre, ambitos, destino)
                celda = ("H" if col == 8 else "I") + str(n)
                contexto = (celda, destino, producto if col == 9 else "", papel, nombre)
                if not codigo:
                    pendientes.append((*contexto, motivo, candidatos))
                if col == 9 and not producto:
                    pendientes.append((*contexto, "Producto vacío en la columna G", codigo or ""))
                if codigo:
                    coincidencias.append((codigo, destino, producto if col == 9 else "", papel, celda, nombre))
    por_recurso = defaultdict(set)
    for codigo, destino, producto, papel, celda, nombre in coincidencias:
        por_recurso[codigo].add((destino, producto))
        if papel == "Principal del destino":
            tablas["principales"].add((destino, codigo))
        if producto:
            tablas["vinculos"].add((destino, producto, codigo))
    # La hoja se puede representar con las FK existentes. Si cambia la cardinalidad
    # se debe revisar el modelo antes de escribir, nunca elegir el primer producto.
    for codigo, relaciones in por_recurso.items():
        ds = {d for d, _ in relaciones}
        ps = {p for _, p in relaciones if p}
        exigir(len(ds) == 1 and len(ps) <= 1, f"El recurso {codigo} requiere asignaciones múltiples: {relaciones}")
        tablas["asignaciones"].add((codigo, next(iter(ds)), next(iter(ps), "")))
    return tablas, pendientes, coincidencias


COLUMNAS = {
    "destinos": "destino macro alcance", "regiones": "destino codigo etiqueta", "productos": "destino producto",
    "centros": "destino tipo centro", "actividades": "destino producto actividad",
    "vinculos": "destino producto recurso", "asignaciones": "recurso destino producto", "principales": "destino recurso",
}


def ejecutar(tablas):
    with tempfile.TemporaryDirectory(prefix="sigtur-destinos-") as carpeta:
        ruta = Path(carpeta)
        sentencias = ["BEGIN;", "SET LOCAL search_path = sigtur, pg_catalog;"]
        for tabla, cols in COLUMNAS.items():
            with (ruta / tabla).open("w", encoding="utf-8", newline="") as f:
                csv.writer(f).writerows(sorted(tablas[tabla]))
            definicion = ", ".join(col + (" bigint" if col == "recurso" else " text") for col in cols.split())
            sentencias += [f"CREATE TEMP TABLE x_{tabla} ({definicion}) ON COMMIT DROP;",
                           f"\\copy x_{tabla} FROM '{tabla}' WITH (FORMAT CSV)"]
        sentencias += [(RAIZ / "db/migrations/003_destinos_2024.sql").read_text(encoding="utf-8"), "COMMIT;"]
        psql("\n".join(sentencias), ruta)


def reporte(pendientes):
    REPORTE.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=REPORTE.parent, encoding="utf-8-sig", newline="", delete=False) as f:
        csv.writer(f).writerows([("celda", "destino", "producto", "relacion", "nombre_en_excel", "motivo", "codigos_de_referencia"), *pendientes])
    os.replace(f.name, REPORTE)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--aplicar", action="store_true")
    args = parser.parse_args()
    tablas, pendientes, coincidencias = preparar()
    print({t: len(tablas[t]) for t in COLUMNAS}, flush=True)
    print("Actividades distintas:", len({x[2] for x in tablas["actividades"]}), flush=True)
    print("Pendientes:", Counter((r[3], r[5]) for r in pendientes), flush=True)
    if args.aplicar:
        ejecutar(tablas)
        print("Transacción confirmada en Supabase.", flush=True)
    reporte(pendientes)
