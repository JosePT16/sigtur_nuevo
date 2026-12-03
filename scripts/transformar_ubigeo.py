# /// script
# dependencies = ["xlrd==2.0.2"]
# ///

import argparse
import csv
import re
from pathlib import Path

import xlrd


RAIZ = Path(__file__).resolve().parents[1]
ENCABEZADOS_ORIGEN = ("DEPARTAMENTO", "PROVINCIA", "DISTRITO")
ENCABEZADOS_CSV = ("ubigeo", "Region", "Prov", "Dist")


def leer_distritos(origen: Path) -> dict[str, tuple[str, str, str]]:
    libro = xlrd.open_workbook(str(origen))
    hoja = libro.sheet_by_name("ubicacionGeografica")
    distritos = {}

    for fila in range(hoja.nrows):
        niveles = tuple(str(hoja.cell_value(fila, col)).strip() for col in (1, 4, 5))
        if not niveles[2] or niveles == ENCABEZADOS_ORIGEN:
            continue

        partes = [nivel.split(maxsplit=1) for nivel in niveles]
        if any(len(parte) != 2 or not re.fullmatch(r"[0-9]{2}", parte[0]) for parte in partes):
            raise ValueError(f"Fila {fila + 1} con códigos o nombres inválidos: {niveles!r}")

        (codigo_region, region), (codigo_prov, provincia), (codigo_dist, distrito) = partes
        ubigeo = codigo_region + codigo_prov + codigo_dist
        if ubigeo in distritos:
            raise ValueError(f"Ubigeo duplicado en la fila {fila + 1}: {ubigeo}")
        distritos[ubigeo] = (region, provincia, distrito)

    if not distritos:
        raise ValueError("La hoja no contiene distritos")
    return distritos


def main() -> None:
    parser = argparse.ArgumentParser(description="Convierte el reporte de Ubigeo a un CSV de distritos.")
    parser.add_argument("origen", type=Path, nargs="?", default=RAIZ / "data/raw/rptUbigeo.xls")
    parser.add_argument("destino", type=Path, nargs="?", default=RAIZ / "data/clean/ubigeo.csv")
    args = parser.parse_args()
    if args.origen.resolve() == args.destino.resolve():
        parser.error("El origen y el destino deben ser archivos distintos.")

    distritos = leer_distritos(args.origen)
    args.destino.parent.mkdir(parents=True, exist_ok=True)
    with args.destino.open("w", encoding="utf-8", newline="") as archivo:
        escritor = csv.writer(archivo)
        escritor.writerow(ENCABEZADOS_CSV)
        escritor.writerows((ubigeo, *nombres) for ubigeo, nombres in distritos.items())

    print(f"{len(distritos)} distritos escritos en {args.destino}")


if __name__ == "__main__":
    main()
