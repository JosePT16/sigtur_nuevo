"""Convierte el JSONL del inventario en un arreglo JSON con sangría de dos espacios."""

import argparse
import json
import tempfile
from pathlib import Path
from textwrap import indent


def formatear(origen: Path, destino: Path) -> int:
    if origen.resolve() == destino.resolve():
        raise ValueError("Elige un archivo de salida distinto del origen.")

    cantidad = 0
    temporal = None
    try:
        with origen.open(encoding="utf-8-sig") as entrada, tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", newline="\n", dir=destino.parent,
            prefix=destino.name + ".", suffix=".tmp", delete=False,
        ) as salida:
            temporal = Path(salida.name)
            salida.write("[")
            for numero, linea in enumerate(entrada, 1):
                if not linea.strip():
                    continue
                try:
                    ficha = json.loads(linea)
                    bloque = json.dumps(ficha, ensure_ascii=False, indent=2, allow_nan=False)
                except ValueError as error:
                    raise ValueError(f"{origen}, línea {numero}: {error}") from error
                salida.write(",\n" if cantidad else "\n")
                salida.write(indent(bloque, "  "))
                cantidad += 1
            salida.write("\n]\n" if cantidad else "]\n")
        temporal.replace(destino)
    finally:
        if temporal is not None:
            temporal.unlink(missing_ok=True)
    return cantidad


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origen", type=Path, help="Archivo fichas.jsonl o una muestra JSONL")
    parser.add_argument("--salida", type=Path, help="Por defecto, cambia la extensión a .json")
    args = parser.parse_args()
    destino = args.salida or args.origen.with_suffix(".json")
    try:
        cantidad = formatear(args.origen, destino)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")
    print(f"{cantidad} fichas formateadas en {destino}")


if __name__ == "__main__":
    main()
