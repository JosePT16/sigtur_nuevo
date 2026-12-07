# Construcción de BD

## FUENTES: 1
Ubigeo: Tomado de https://webapp.inei.gob.pe:8443/sisconcode/publico.htm el 1 de diciembre de 2024
para llevarlo a clean

uv run .\scripts\transformar_ubigeo.py

## Fichas del Inventario de Recursos Turísticos

Desde la raíz del proyecto, este comando lee los hipervínculos de la columna **Ficha** del Excel y extrae el contenido público de cada página. Requiere **uv** y conexión a MINCETUR para la primera descarga.

~~~powershell
uv run scripts/extraer_fichas_irt.py "data/raw/3.11.2026 IRT Pajuelo.xlsx"
~~~

Para una prueba, agrega `--muestra 15`. Selecciona filas repartidas entre el inicio y el final del libro. El extractor identifica cada sección por su título, conserva secciones nuevas y cuenta su presencia durante la misma descarga. Comprueba que el código publicado coincida con el del enlace.

La salida predeterminada es `data/extraido/irt/<primeros 12 caracteres del SHA-256 del Excel>/`.

- **`fichas.jsonl`** es el archivo para análisis o importación. Cada línea contiene una ficha completa, con su código, URL, campos generales, secciones y referencias a fotos y enlaces. Las tablas conservan sus etiquetas, valores, celdas combinadas y casillas marcadas. Las fechas y cantidades de la web mantienen su representación publicada. Los marcadores `--`, `undefined` y las celdas vacías se representan como `null` en los datos tabulares. El bloque `origen_excel` incluye el nombre y la huella SHA-256 del libro, la hoja, la fila y los valores originales. Si varias filas apuntan al mismo código, se agrupan en esa línea.
- **`indice.json`** registra la línea del consolidado que corresponde a cada fila del Excel (numerada desde 1), los errores pendientes y los recuentos por sección. Una muestra genera `fichas-muestra-N.jsonl` e `indice-muestra-N.json`.
- **`html/<cod_ficha>.html.gz`** conserva los bytes de cada página validada. El JSON incluye su SHA-256. Una respuesta con estructura o código inesperados queda en `por_revisar/` para inspección.

El script escribe cada ficha en una línea de un archivo de trabajo y publica el consolidado al terminar el recorrido. Para reanudar una descarga interrumpida o reintentar las filas pendientes, repite el mismo comando. El consolidado se reconstruye en el orden del Excel reutilizando las páginas guardadas. El código de salida es 1 si quedan errores. Para reproducir una extracción, conserva el Excel, la carpeta `html/` y la versión del script. Agrega `--sin-red` y usa la misma selección de filas. Para tomar una captura nueva del portal, usa `--salida` con una carpeta nueva.

Para leer el consolidado con sangría en un editor, genera `fichas.json` junto al JSONL. El comando recibe la ruta del archivo de la captura que quieras formatear.

~~~powershell
uv run scripts/formatear_fichas.py "data/extraido/irt/90595c12360a/fichas.jsonl"
~~~

## Recursos en Supabase

La tabla `sigtur.recursos` tiene una fila por código MINCETUR. El corte del 3 de noviembre de 2026 incluye los 6.313 códigos del Excel. El recurso 14727 tiene datos del Excel y queda pendiente de ficha. Las fechas de creación y modificación de la fuente se conservan aparte de la fecha de actualización del inventario.

Los catálogos `categoria_recurso`, `tipo_recurso`, `subtipo_recurso` y `jerarquia_recurso` validan la clasificación. Las tablas `recurso_*` contienen el detalle de visitas, rutas, ingresos, temporadas, actividades, servicios, infraestructura, accesibilidad, saneamiento, responsables y referencias. La vista `recurso_foto` devuelve los enlaces de la galería. Los detalles se consultan por `id_recurso`. La tabla `recurso_coordenada_observada` conserva los valores originales cuando falta una coordenada o excede el rango geográfico.

Para comprobar la preparación de esta carga, ejecuta `uv run scripts/cargar_recursos.py`. Requiere el Excel, el JSONL, su índice, `psql` y la conexión de Supabase en `.env.vercel`. El comando consulta el ubigeo existente y prepara los datos en archivos temporales. La opción `--aplicar` ejecuta la migración desde el esquema inicial de `db/schema.sql`, verifica los recuentos y retira el inventario anterior dentro de la misma transacción. Está diseñada para ejecutarse una vez por base.

## Destinos turísticos 2024

La migración `003_destinos_2024.sql` toma exclusivamente la hoja `DESTINOS 2024` de la matriz consolidada al 05.08.2026. Para repetir la conciliación contra Supabase y escribir el informe de pendientes, ejecuta `uv run scripts/cargar_destinos_2024.py`. La opción `--aplicar` efectúa el reemplazo desde el esquema anterior en una transacción. El archivo `data/extraido/destinos_2024_pendientes.csv` identifica las celdas, los nombres originales, el motivo y los códigos candidatos cuando existen.

`destino_region` relaciona cada destino con una o varias regiones oficiales. `producto_recurso` expone las asignaciones de los recursos y `producto_actividad` vincula los productos al catálogo de actividades. `atractivo_principal` conserva la identidad del recurso y sus campos propios. Un destino puede tener varios principales o quedar pendiente de asignación.

## Interfaz local

Consulta las [instrucciones de validación por región](MANUAL_VALIDACION.md) para contrastar los registros con las fichas departamentales.

Con PostgreSQL en ejecución, ejecuta estos comandos desde la carpeta del proyecto.

```powershell
npm.cmd ci
if (-not (Test-Path -LiteralPath .env.local)) { Copy-Item .env.example .env.local }
notepad .env.local
```

En `DATABASE_URL`, escribe el usuario y la contraseña con los que te conectas a `sigtur_db`. Si ya tienes `.env.local`, edítalo directamente. Las credenciales con caracteres especiales se codifican como parte de la URL.

### Contraseña compartida

Para una base que ya existe, ejecuta [la migración de acceso](db/migrations/001_acceso_compartido.sql) en DBeaver o en el SQL Editor de Supabase. Si creas la base con `db/schema.sql`, la tabla para limitar intentos ya está incluida.

```powershell
npm.cmd run configurar-acceso
```

El comando pide y confirma la contraseña sin mostrarla. Guarda `SIGTUR_PASSWORD_HASH` y `SIGTUR_SESSION_SECRET` en `.env.local`. Al repetirlo, la app usa la nueva contraseña e invalida las sesiones anteriores. En Vercel, configura estas dos variables como secretos del servidor. Si creas el rol `sigtur_app` después de ejecutar la migración, concédele `SELECT`, `INSERT`, `UPDATE` y `DELETE` sobre `sigtur.intento_acceso`.

Después de configurar el acceso, inicia o reinicia la app.

```powershell
npm.cmd run dev
```

Abre `http://127.0.0.1:3000`. La app consulta la base indicada en `DATABASE_URL` con las migraciones hasta la 010. Para actualizar desde la 007, ejecuta primero [la migración de vocaciones](db/migrations/008_destino_vocacion.sql) en una transacción. Luego aplica [la migración 009](db/migrations/009_retirar_total_visitantes.sql), que retira el total de visitantes del atractivo principal. Las mediciones por año y tipo de visitante se consultan en **Flujo de visitantes**. Por último, ejecuta [la migración 010](db/migrations/010_validado_entidades.sql) en una transacción para habilitar la casilla **Validado**.

- **Edición** permite elegir la entidad. Para volver a mostrar el selector **Tabla**, descomenta la línea JSX de `<SelectorTabla` en [app/inventario.jsx](app/inventario.jsx). En Recursos se eligen por nombre el destino y el producto y se guardan juntos. En las fichas de destino, producto, centro de soporte y atractivo principal se pueden corregir los datos y sus relaciones. Los valores vacíos permanecen pendientes. Al crear un destino se requiere al menos un centro de soporte.
- **Avance** muestra los conteos regionales y el estado de cada destino, producto, centro de soporte y atractivo principal. Lee la marca guardada en cada registro. La vista permite filtrar por región, tabla y estado.
- **Instrucciones** explica cómo revisar por región con los PDF del Anexo 2 y del Anexo 4, interpretar la leyenda de colores y dar seguimiento al trabajo en **Avance**.
- Para mostrar **Catálogos de validación** en la navegación, descomenta la línea `['catalogos', 'Catálogos de validación'],` en [app/inventario.jsx](app/inventario.jsx). La sección permite consultar y filtrar los valores disponibles. El botón **Descargar Excel** se puede habilitar con `descargaExcelHabilitada` en el mismo archivo.

## Despliegue en Vercel

Sube `.env.example` a GitHub como plantilla. Guarda las credenciales de desarrollo en `.env.local` y las de producción en Vercel. Si preparas un archivo `.env.vercel` para importar los valores, Git lo ignora.

En el proyecto de Vercel, abre **Settings → Environment Variables** y agrega estas tres variables como **Secret** para **Production**.

| Variable | Valor |
| --- | --- |
| `DATABASE_URL` | URI de **Connect → Transaction pooler** en Supabase, con el puerto `6543`, la contraseña de la base de datos codificada para una URL y `sslmode=verify-full`. |
| `SIGTUR_PASSWORD_HASH` | Hash generado por `npm.cmd run configurar-acceso`. |
| `SIGTUR_SESSION_SECRET` | Secreto de firma de 32 bytes en base64url. Usa un valor propio para producción. |

En las conexiones al pooler con `sslmode=verify-full`, la app usa el certificado raíz público incluido en [`lib/supabase-ca.pem`](lib/supabase-ca.pem). [Verificación TLS en Supabase](https://supabase.com/docs/guides/platform/ssl-enforcement)

En la base de Supabase, ejecuta [la migración de acceso](db/migrations/001_acceso_compartido.sql) si todavía falta `sigtur.intento_acceso`. Guarda las variables en Vercel antes del despliegue.
