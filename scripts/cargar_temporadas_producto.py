"""Carga la temporada de visita de la oferta de los Anexos 4 en SIGTUR."""

import argparse
import csv
import hashlib
import re
import tempfile
from collections import Counter, defaultdict
from pathlib import Path
from zipfile import ZipFile

from lxml import etree
from openpyxl import load_workbook

from cargar_destinos_2024 import clave, consulta
from cargar_recursos import RAIZ, exigir, psql


MESES = frozenset(range(1, 13))
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

# Transcripción de la columna combinada «Temporada de visita» de los PDF
# cuyos Word contienen imágenes de la oferta. Las listas son cerradas: una
# futura alta en el mismo destino no debe heredar el calendario del anexo.
PDF_ANUALES = {
    "7d2e73dc8c81bc503aaf8e5c5551c9747ea31c22acbdc0c865d0ff1590b39dfe": {
        "Mundo Chachapoyas": (1, "Gocta|Kuelap|Luya-Lámud|Chachapoyas|Leymebamba-Revash")},
    "54b8c07f354488d2a570e07b0130f3c90135c79867f35627b472e591a4ab6c37": {
        "Trujillo": (1, "Centro Histórico|Chan Chan y Huanchaco|Huacas de Moche|El Brujo"),
        "Pacasmayo": (9, "Pacasmayo|Cañoncillo|San Pedro de Lloc")},
    "c34895da8516401ebd4d53c53e5eca4ef8b5a509946a420ecc3ecda71d08d7d0": {
        "Chiclayo": (1, "Zona Monumental Chiclayo|Circuito de Playas|Saña|Huaca Rajada|Chaparrí"),
        "Lambayeque": (7, "Bosques y Pirámides")},
    "2f1860009aa692fb4119f49a8337e776411d7cb07e6a379b7e129bfe7b248c6c": {
        "Iquitos - Río Amazonas": (1, "Cultura Ancestral|Iquitos|Conservación y biodiversidad|El Amazonas-Naturaleza y Aventura"),
        "Pacaya Samiria": (7, "Pacaya Samiria"),
        "Loreto y sus tres fronteras": (13, "Santa Rosa|Puerto Alegría|Islandia|San Pablo de Loreto|Pueblos originarios de Pebas|Centro Pirarucú|Caballococha")},
    "a404d3145372e4f525df3aa5e8c18621164317e02f67206401562d40b72a3dd9": {"Piura": (1, "Centro Histórico|Catacaos")},
}


def es_anexo(ruta):
    nombre = clave(ruta.stem)
    return re.search(r"\banexo 0?4\b", nombre) or "caracteriz" in nombre


def valor_word(celda):
    return " ".join("".join(" " if nodo.tag in (W+"br", W+"cr", W+"tab") else nodo.text or ""
                            for nodo in p.iter() if nodo.tag in (W+"t", W+"br", W+"cr", W+"tab"))
                    for p in celda.iter(W+"p")).strip()


def leer_word(ruta):
    with ZipFile(ruta) as z:
        xml = etree.fromstring(z.read("word/document.xml"))
    for tabla in xml.iter(W+"tbl"):
        filas = []
        anterior = []
        for tr in tabla.findall(W+"tr"):
            fila = []
            for celda in tr.findall(W+"tc"):
                span = celda.find(W+"tcPr/"+W+"gridSpan")
                ancho = int(span.get(W+"val")) if span is not None else 1
                union = celda.find(W+"tcPr/"+W+"vMerge")
                valor = valor_word(celda)
                if union is not None and union.get(W+"val", "continue") == "continue" and len(anterior) > len(fila):
                    valor = anterior[len(fila)]
                fila.extend([valor] * ancho)
            filas.append(fila)
            anterior = fila
        destino = next((r[-1] for r in filas if r and clave(r[0]) == "nombre del destino"), "")
        if not destino:
            continue
        for n, r in enumerate(filas):
            etiquetas = [clave(v) for v in r]
            if "nombre del producto turistico" not in etiquetas or "temporada de visita" not in etiquetas:
                continue
            cp, ct = etiquetas.index("nombre del producto turistico"), etiquetas.index("temporada de visita")
            for num, datos in enumerate(filas[n+2:], n+3):
                if any("identificar los servicios turisticos" in clave(v) for v in datos) or (
                        datos and datos[0] and len(set(datos)) == 1):
                    break
                if len(datos) > max(cp, ct) and datos[cp]:
                    yield destino, datos[cp], datos[ct], f"{ruta.name}, fila {num}"
            break


def leer_excel(ruta):
    libro = load_workbook(ruta, data_only=True)
    try:
        hoja, = (h for h in libro if clave(h.title).startswith("oferta"))
        anclas = {}
        for area in hoja.merged_cells.ranges:
            if area.min_row == area.max_row:
                continue
            for n in range(area.min_row, area.max_row+1):
                for col in range(area.min_col, area.max_col+1):
                    anclas[n, col] = (area.min_row, area.min_col)
        destino = ""
        cp = ct = None
        for n, fila in enumerate(hoja.values, 1):
            etiquetas = [clave(str(v or "")) for v in fila]
            if "nombre del destino" in etiquetas:
                destino = next(str(v) for v in fila[etiquetas.index("nombre del destino")+1:] if v)
            if "temporada de visita" in etiquetas and "nombre del producto turistico" in etiquetas:
                cp, ct = etiquetas.index("nombre del producto turistico")+1, etiquetas.index("temporada de visita")+1
                continue
            if cp is None:
                continue
            if any("identificar los servicios turisticos" in v for v in etiquetas):
                break
            p, t = (hoja.cell(*anclas.get((n, col), (n, col))).value for col in (cp, ct))
            if p:
                yield destino, str(p), str(t or ""), f"{ruta.name}, {hoja.title}, fila {n}"
    finally:
        libro.close()


def calendario(texto):
    # Diccionario cerrado de las expresiones de oferta leídas en esta edición.
    # Una redacción nueva exige revisión antes de convertirla en ceros.
    codigos = {
        "todo el año": MESES, "todo en año": MESES,
        "abril a octubre": range(4, 11),
        "abril noviembre": range(4, 12), "de preferencia de abril a noviembre": range(4, 12),
        "enero marzo mayo setiembre noviembre diciembre": (1, 2, 3, 5, 6, 7, 8, 9, 11, 12),
        "diciembre febrero semi soleado junio agosto soleado": (12, 1, 2, 6, 7, 8),
        "mayormente en temporada de verano": (12, 1, 2, 3),
        ("temporada alta abril junio julio agosto setiembre octubre y noviembre "
         "temporada baja enero febrero marzo mayo y diciembre"): (4, 6, 7, 8, 9, 10, 11),
    }
    return frozenset(codigos[clave(texto)])


def llave(destino, producto):
    d, p = clave(destino), clave(producto)
    alias = {
        ("cajamarca", "centro historico cajamarca"): "centro historico de cajamarca",
        ("cajamarca", "granja porcon hacienda la colpa baños del inca"): "granja porcon hacienda la collpa baños del inca",
        ("huancavelica", "azoge"): "azogue",
        ("lago titicaca", "centro historico de puno"): "centro historico puno",
    }
    return d, alias.get((d, p), p)


def preparar(productos):
    raiz, = (p for p in (RAIZ/"data/raw").glob("DESTINOS*") if p.is_dir())
    por_nombre = {llave(r["destino"], r["producto"]): int(r["id_producto"]) for r in productos}
    exigir(len(por_nombre) == len(productos), "Hay productos homónimos dentro de un destino.")
    evidencias = defaultdict(set)
    encontrados = set()
    pdf_leidos = set()
    def registrar(filas):
        for destino, producto, texto, origen in filas:
            idp = por_nombre.get(llave(destino, producto))
            if idp is None:
                continue
            encontrados.add(idp)
            if texto.strip():
                try:
                    meses = calendario(texto)
                except KeyError as exc:
                    raise ValueError(f"Revisar {destino}/{producto}, {origen}: {texto!r}") from exc
                evidencias[idp].add((meses, origen, texto))
    for ruta in sorted(raiz.rglob("*")):
        if not ruta.is_file() or not es_anexo(ruta):
            continue
        if ruta.suffix.lower() == ".xlsx":
            registrar(leer_excel(ruta))
        elif ruta.suffix.lower() == ".docx":
            registrar(leer_word(ruta))
        elif ruta.suffix.lower() == ".pdf":
            sha = hashlib.sha256(ruta.read_bytes()).hexdigest()
            if sha in PDF_ANUALES:
                pdf_leidos.add(sha)
                for destino, (pag, nombres) in PDF_ANUALES[sha].items():
                    registrar((destino, p, "Todo el año", f"{ruta.name}, p. {pag}") for p in nombres.split("|"))
    exigir(pdf_leidos == set(PDF_ANUALES), "Falta o ha cambiado un PDF con oferta transcrita.")
    filas = []
    for p in productos:
        idp = int(p["id_producto"])
        opciones = {m for m, _, _ in evidencias[idp]}
        exigir(len(opciones) <= 1, f"Fuentes contradictorias para {p}: {evidencias[idp]}")
        meses = next(iter(opciones), None)
        if meses is None:
            print("Sin calendario:", p["destino"], "/", p["producto"],
                  "(celda vacía)" if idp in encontrados else "(sin correspondencia en anexo)")
        filas.extend((idp, n, int(n in meses) if meses is not None else None) for n in range(1, 13))
    return filas


def aplicar(productos, filas):
    with tempfile.TemporaryDirectory(prefix="sigtur-meses-") as tmp:
        ruta = Path(tmp)
        with (ruta/"meses.csv").open("w", newline="", encoding="utf-8") as f:
            csv.writer(f).writerows(filas)
        with (ruta/"productos.csv").open("w", newline="", encoding="utf-8") as f:
            csv.writer(f).writerows((p["id_producto"], p["producto"], p["destino"]) for p in productos)
        ddl = (RAIZ/"db/migrations/004_producto_temporada_mes.sql").read_text(encoding="utf-8")
        psql("BEGIN;\nSET LOCAL search_path = sigtur, pg_catalog;\n"
             "LOCK TABLE producto_turistico, destino_turistico IN SHARE MODE;\n"
             "CREATE TEMP TABLE fuente_producto(id_producto bigint PRIMARY KEY, producto text, destino text) ON COMMIT DROP;\n"
             "\\copy fuente_producto FROM 'productos.csv' WITH (FORMAT CSV)\n" + ddl +
             "\n\\copy producto_temporada_mes FROM 'meses.csv' WITH (FORMAT CSV)\n"
             "DO $$ BEGIN IF (SELECT count(*) FROM producto_temporada_mes) <> 12*(SELECT count(*) FROM producto_turistico) "
             "THEN RAISE EXCEPTION 'Calendario incompleto'; END IF; END $$;\nCOMMIT;", ruta)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--aplicar", action="store_true")
    parser.add_argument("--verificar", action="store_true")
    args = parser.parse_args()
    productos = consulta("SELECT p.id_producto,p.nombre producto,d.nombre destino FROM sigtur.producto_turistico p "
                         "JOIN sigtur.destino_turistico d USING(id_destino) ORDER BY d.nombre,p.nombre")
    filas = preparar(productos)
    print(len(productos), "productos;", len(filas), "producto-mes;", dict(Counter(v for _, _, v in filas)), flush=True)
    if args.aplicar:
        aplicar(productos, filas)
    if args.aplicar or args.verificar:
        datos = consulta("SELECT id_producto,numero_mes,temporada_visita FROM sigtur.producto_temporada_mes")
        real = {(int(r["id_producto"]), int(r["numero_mes"]), int(r["temporada_visita"]) if r["temporada_visita"] else None) for r in datos}
        exigir(real == set(filas), "La base discrepa de los anexos.")
        print("Verificados todos los valores en Supabase.")
