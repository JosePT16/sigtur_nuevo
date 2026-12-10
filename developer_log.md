# Bitácora de desarrollo

## 09/12/2026 · Carga de KML de destinos turísticos

Se agregó la columna `kml` de tipo `text` a `sigtur.destino_turistico` en Supabase mediante la [migración 011](db/migrations/011_destino_kml.sql). Se revisaron 34 archivos KML y se asignó una única geometría a cada destino con coincidencia de nombre y región en la base de datos.

- **49 de 50 destinos** quedaron con KML. Se cargaron 48 polígonos y una línea, correspondiente a Jaén-San Ignacio.
- **Lima** quedó con `kml = NULL` porque el archivo local carece de una geometría identificada para ese destino.
- Se tomó una sola copia de las geometrías repetidas. Para **Lago Titicaca** se eligió el polígono `DESTINO LAGO TITICACA` por su coincidencia directa con el nombre del registro.
- Se omitieron Chincha, Nor Yauyos Cochas, Lunahuaná, Aymara y Abiseo porque sus etiquetas KML carecen de un destino correspondiente en Supabase.

Se verificó el KML almacenado después de confirmar la transacción. La consulta del inventario devolvió los 50 destinos con sus campos habituales y las 11 pruebas existentes pasaron.
