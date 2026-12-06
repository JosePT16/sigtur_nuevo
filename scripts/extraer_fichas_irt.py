"""Extrae fichas públicas de MINCETUR a partir de los hipervínculos de un Excel."""

import argparse
import gzip
import hashlib
import json
import re
import sys
import tempfile
import time
import unicodedata
import zlib
from collections import Counter
from contextlib import contextmanager
from datetime import date, datetime, timezone
from email.utils import parsedate_to_datetime
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urljoin, urlsplit
from urllib.request import Request, urlopen

from lxml import etree, html
from openpyxl import load_workbook


PORTAL = "https://consultasenlinea.mincetur.gob.pe/fichaInventario/index.aspx"
VERSION = 1


def clave(texto):
    simple = unicodedata.normalize("NFKD", texto.casefold())
    simple = "".join(c for c in simple if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "_", simple).strip("_")


def texto(nodo):
    return " ".join(" ".join(nodo.itertext()).split())


def dato(valor):
    return None if valor in ("", "--", "undefined") else valor


def leer_excel(ruta):
    libro = load_workbook(ruta, data_only=False, keep_links=False)
    registros = []
    try:
        for hoja in libro.worksheets:
            filas = hoja.iter_rows()
            for fila in filas:
                nombres = [str(c.value).strip() if c.value is not None else "" for c in fila]
                candidatos = [i for i, n in enumerate(nombres) if clave(n) == "ficha"]
                if candidatos:
                    break
            else:
                continue
            if len(candidatos) != 1:
                raise ValueError(f"Columna Ficha ambigua en {hoja.title}")
            if len(set(filter(None, nombres))) != sum(bool(n) for n in nombres):
                raise ValueError(f"Encabezados duplicados en {hoja.title}")
            for fila in filas:
                if not any(c.value is not None or c.hyperlink for c in fila):
                    continue
                celda = fila[candidatos[0]]
                enlace = celda.hyperlink.target if celda.hyperlink else celda.value
                if isinstance(enlace, str) and enlace.startswith("="):
                    formula = re.match(r'^=(?:_xlfn\.)?HYPERLINK\(\s*"([^"]+)"', enlace, re.I)
                    enlace = formula[1] if formula else None
                valores = {n: c.value.isoformat() if isinstance(c.value, date) else c.value
                           for n, c in zip(nombres, fila) if n}
                registros.append({"hoja": hoja.title, "fila": celda.row, "campos": valores,
                                  "enlace_excel": enlace if isinstance(enlace, str) else None})
    finally:
        libro.close()
    if not registros:
        raise ValueError("El libro no contiene filas bajo un encabezado Ficha.")
    return registros


def codigo_enlace(url):
    partes = urlsplit(url or "")
    codigos = parse_qs(partes.query).get("cod_Ficha", [])
    if (partes.scheme not in {"http", "https"} or partes.hostname != urlsplit(PORTAL).hostname
            or partes.path.rstrip("/").lower() != "/fichainventario/index.aspx"
            or len(codigos) != 1 or not re.fullmatch(r"[0-9]+", codigos[0])):
        raise ValueError("Enlace Ficha ausente o no reconocido")
    return codigos[0]


def referencias(nodo, url):
    referencias = []
    for item in nodo.xpath(".//a[@href] | .//img[@src] | .//video[@src] | .//source[@src] | .//iframe[@src]"):
        destino = item.get("href") if item.tag == "a" else item.get("src")
        ref = {"tipo": item.tag, "url": urljoin(url, destino),
               "etiqueta": item.get("data-title") or item.get("title") or item.get("alt") or texto(item) or None}
        if ref not in referencias:
            referencias.append(ref)
    return referencias


def tabla_json(tabla, url):
    filas_html = [fila.xpath("./td | ./th") for fila in tabla.xpath(".//tr")
                  if fila.xpath("ancestor::table[1]")[0] == tabla]
    if not filas_html:
        return {"columnas": [], "filas": [], "detalles_celdas": []}
    primera = filas_html[0]
    # El portal también usa TD dentro de una fila coloreada para los encabezados.
    rotuladas = [c for c in primera if texto(c)]
    cabecera = primera and (all(c.tag == "th" for c in primera) or
                            bool(set(primera[0].getparent().classes) & {"TextRojo2", "TextBlanco"}) or
                            (len(rotuladas) >= 2 and all("TextRojo2" in c.classes for c in rotuladas)))
    etiquetas = [texto(c) for c in primera] if cabecera else []
    datos = filas_html[1:] if cabecera else filas_html
    ancho = max((sum(int(c.get("colspan", 1)) for c in fila) for fila in filas_html), default=0)
    if not cabecera and ancho == 2:
        etiquetas = ["Campo", "Valor"]
    columnas = []
    usadas = set()
    for i in range(ancho):
        etiqueta = etiquetas[i] if i < len(etiquetas) else ""
        base = clave(etiqueta) or f"columna_{i + 1}"
        nombre = base
        sufijo = 2
        while nombre in usadas:
            nombre = f"{base}_{sufijo}"
            sufijo += 1
        usadas.add(nombre)
        columnas.append({"clave": nombre, "etiqueta": etiqueta or None})
    filas = []
    detalles = []
    ocupadas = {}
    for i, celdas in enumerate(datos):
        registro = {}
        j = 0
        for celda in celdas:
            while ocupadas.get(j, 0) > i:
                j += 1
            horizontal = int(celda.get("colspan", 1))
            vertical = int(celda.get("rowspan", 1))
            while len(columnas) < j + horizontal:
                columnas.append({"clave": f"columna_{len(columnas) + 1}", "etiqueta": None})
            campo = columnas[j]["clave"]
            registro[campo] = dato(texto(celda))
            controles = [{"tipo": x.get("type", "text"), "valor": x.get("value"),
                          "marcado": "checked" in x.attrib}
                         for x in celda.xpath(".//input[not(@type='hidden')]")]
            enlaces = [r for r in referencias(celda, url) if r["tipo"] != "img" or r["etiqueta"]
                       or "foto.aspx" in r["url"].lower()]
            if controles or enlaces or horizontal > 1 or vertical > 1:
                detalles.append({"fila": i + 1, "columna": campo, "colspan": horizontal,
                                 "rowspan": vertical, "controles": controles, "referencias": enlaces})
            for pos in range(j, j + horizontal):
                ocupadas[pos] = i + vertical
            j += horizontal
        filas.append(registro)
    return {"columnas": columnas, "filas": filas, "detalles_celdas": detalles}


def bloque(nodo, url):
    recursos = referencias(nodo, url)
    elementos = nodo.xpath(".//table")
    tablas = [tabla_json(t, url) for t in elementos]
    for tabla in reversed(elementos):
        tabla.drop_tree()
    for salto in nodo.xpath(".//br"):
        salto.tail = "\n" + (salto.tail or "")
    lineas = [" ".join(linea.split()) for linea in "\n".join(nodo.itertext()).splitlines()]
    return {"texto": "\n".join(filter(None, lineas)) or None, "tablas": tablas, "referencias": recursos}


def extraer(contenido, codigo, url):
    # ASP.NET declara UTF-8 en estas fichas. libxml usa Latin-1 si falta la etiqueta meta.
    pagina = html.fromstring(contenido, parser=html.HTMLParser(encoding="utf-8"))
    for elemento in pagina.xpath("//script | //style"):
        elemento.drop_tree()
    titulos = pagina.xpath("//*[contains(concat(' ',normalize-space(@class),' '),' TituloRecurso ')]")
    paneles = pagina.xpath("//*[@id='accordionContent']")
    if not titulos or not texto(titulos[0]) or len(paneles) != 1:
        raise ValueError("Página sin el nombre o las secciones de una ficha")
    nombre = texto(titulos[0])
    panel = paneles[0]
    cuerpo = panel.getparent()
    generales = {}
    for fila in cuerpo.xpath(".//*[contains(concat(' ',@class,' '),' prop-section ')]//tr"):
        celdas = fila.xpath("./td")
        if len(celdas) == 2:
            generales[clave(texto(celdas[0]))] = dato(texto(celdas[1]))
    if generales.get("codigo") != codigo:
        raise ValueError(f"Código de página inesperado: {generales.get('codigo')!r}")

    secciones = []
    titulo = None
    grupo = html.Element("div")
    grupo.text = panel.text
    for elemento in list(panel):
        if isinstance(elemento.tag, str) and elemento.tag in {"h2", "h3", "h4"}:
            if titulo is not None or len(grupo) or (grupo.text or "").strip():
                secciones.append({"clave": clave(titulo or "otros"), "titulo": titulo, **bloque(grupo, url)})
            titulo = texto(elemento)
            grupo = html.Element("div")
            grupo.text = elemento.tail
        else:
            grupo.append(elemento)
    if titulo is None:
        raise ValueError("La ficha no contiene encabezados de sección reconocibles")
    secciones.append({"clave": clave(titulo), "titulo": titulo, **bloque(grupo, url)})
    panel.drop_tree()
    return {"version_esquema": VERSION, "cod_ficha": codigo, "url": url, "nombre": nombre,
            "sha256_html": hashlib.sha256(contenido).hexdigest(), "campos": generales,
            "cabecera": bloque(cuerpo, url), "secciones": secciones}


def escribir(ruta, contenido):
    with tempfile.NamedTemporaryFile(dir=ruta.parent, delete=False) as archivo:
        temporal = Path(archivo.name)
    try:
        temporal.write_bytes(contenido)
        temporal.replace(ruta)
    finally:
        temporal.unlink(missing_ok=True)


def guardar_json(ruta, objeto):
    contenido = json.dumps(objeto, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    escribir(ruta, contenido.encode("utf-8"))


def espera_http(valor):
    if not valor:
        return 0
    if valor.isdigit():
        return int(valor)
    try:
        return max(0, (parsedate_to_datetime(valor) - datetime.now(timezone.utc)).total_seconds())
    except (TypeError, ValueError, OverflowError):
        return 0


def descargar(url, pausa):
    solicitud = Request(url, headers={"User-Agent": "SIGTUR-Inventario/1.0", "Accept": "text/html"})
    for intento in range(3):
        time.sleep(pausa)
        try:
            with urlopen(solicitud, timeout=30) as respuesta:
                return respuesta.read()
        except HTTPError as error:
            if error.code not in {408, 429, 500, 502, 503, 504} or intento == 2:
                raise
            time.sleep(max(2 ** intento, espera_http(error.headers.get("Retry-After"))))
        except (URLError, TimeoutError, ConnectionError, HTTPException):
            if intento == 2:
                raise
            time.sleep(2 ** intento)


def procesar(codigo, salida, sin_red, pausa):
    url = f"{PORTAL}?cod_Ficha={codigo}"
    cache = salida / "html" / f"{codigo}.html.gz"
    contenido = None
    if cache.exists():
        try:
            contenido = gzip.decompress(cache.read_bytes())
        except (OSError, EOFError, zlib.error):
            if sin_red:
                raise ValueError("La copia HTML está dañada") from None
    nueva = contenido is None
    if nueva:
        if sin_red:
            raise ValueError("Falta la copia HTML local")
        contenido = descargar(url, pausa)
    try:
        ficha = extraer(contenido, codigo, url)
    except (ValueError, etree.LxmlError):
        if nueva:
            rechazadas = salida / "por_revisar"
            rechazadas.mkdir(exist_ok=True)
            escribir(rechazadas / f"{codigo}.html.gz", gzip.compress(contenido, mtime=0))
        raise
    if nueva:
        escribir(cache, gzip.compress(contenido, mtime=0))
    return ficha


@contextmanager
def abrir_consolidado(destino):
    # Cada ejecución construye su propia copia antes de publicar el resultado.
    archivo = tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", newline="\n", dir=destino.parent,
        prefix=destino.name + ".", suffix=".parcial", delete=False,
    )
    temporal = Path(archivo.name)
    try:
        with archivo:
            yield archivo
        temporal.replace(destino)
    finally:
        temporal.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("excel", type=Path)
    parser.add_argument("--salida", type=Path, help="Carpeta de esta captura del inventario")
    parser.add_argument("--sin-red", action="store_true", help="Regenera el JSONL usando solo el HTML guardado")
    parser.add_argument("--muestra", type=int, help="Procesa N filas distribuidas entre el inicio y el fin del Excel")
    parser.add_argument("--pausa", type=float, default=0.5, help="Segundos entre solicitudes (por defecto 0.5)")
    args = parser.parse_args()
    if (args.muestra is not None and args.muestra < 1) or not 0 <= args.pausa < float("inf"):
        parser.error("Revisa el tamaño de la muestra o la pausa.")
    huella = hashlib.sha256(args.excel.read_bytes()).hexdigest()
    filas = leer_excel(args.excel)
    total = len(filas)
    if args.muestra and args.muestra < total:
        filas = [filas[round(i * (total - 1) / max(1, args.muestra - 1))] for i in range(args.muestra)]
    salida = args.salida or Path("data/extraido/irt") / huella[:12]
    (salida / "html").mkdir(parents=True, exist_ok=True)
    sufijo = f"-muestra-{len(filas)}" if len(filas) < total else ""
    destino = salida / f"fichas{sufijo}.jsonl"
    por_codigo = {}
    for fila in filas:
        try:
            codigo = codigo_enlace(fila["enlace_excel"])
        except ValueError as error:
            fila["error"] = str(error)
            print(f"{fila['hoja']} fila {fila['fila']}: {error}", file=sys.stderr, flush=True)
            continue
        fila["cod_ficha"] = codigo
        por_codigo.setdefault(codigo, []).append(fila)

    perfil = Counter()
    procesadas = 0
    with abrir_consolidado(destino) as archivo:
        for i, (codigo, origenes) in enumerate(por_codigo.items(), 1):
            try:
                ficha = procesar(codigo, salida, args.sin_red, args.pausa)
            except (URLError, TimeoutError, ConnectionError, HTTPException, ValueError, etree.LxmlError) as error:
                for fila in origenes:
                    fila["error"] = str(error)
                print(f"Ficha {codigo}: {error}", file=sys.stderr, flush=True)
                continue
            ficha["origen_excel"] = {
                "archivo": args.excel.name, "sha256": huella,
                "filas": [{k: fila[k] for k in ("hoja", "fila", "campos", "enlace_excel")} for fila in origenes],
            }
            archivo.write(json.dumps(ficha, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n")
            archivo.flush()
            procesadas += 1
            perfil.update({s["clave"] for s in ficha["secciones"]})
            for fila in origenes:
                fila["linea_jsonl"] = procesadas
            if i % 100 == 0:
                print(f"{i}/{len(por_codigo)} fichas revisadas", flush=True)
    errores = sum("error" in fila for fila in filas)
    indice = {"version_esquema": VERSION, "excel": args.excel.name, "sha256_excel": huella,
              "archivo_jsonl": destino.name,
              "filas_excel": total, "filas_seleccionadas": len(filas), "fichas_distintas": procesadas,
              "filas_pendientes": errores, "fichas_por_seccion": dict(sorted(perfil.items())), "filas": filas}
    guardar_json(salida / f"indice{sufijo}.json", indice)
    print(f"{procesadas} fichas, {errores} filas pendientes. Archivo: {destino}")
    return int(bool(errores))


if __name__ == "__main__":
    sys.exit(main())
