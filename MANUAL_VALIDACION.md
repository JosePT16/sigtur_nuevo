# Cómo validar el inventario turístico con el Anexo 4

Trabaja un destino a la vez. Abre su ficha de caracterización y la sección **Edición** de SIGTUR. Las columnas en **rojo claro**, con un lápiz ✎ en el encabezado, indican dónde puedes corregir la información. El color se mantiene después de guardar. Si el dato coincide con el anexo, pasa al siguiente campo.

## 1. Encuentra la observación correcta

1. Elige la **Región** en SIGTUR y busca el destino por nombre. Abre el Anexo 4 correspondiente a ese destino en la carpeta del departamento. Algunas fichas reúnen varios destinos en un archivo. Comprueba el título o encabezado del bloque que estás leyendo. [Anexos por departamento](<data/raw/DESTINOS TURÍSTICOS 2024-20261118T151058Z-1-001/>)
2. Identifica **a quién pertenece el dato**. Por ejemplo, la cantidad de restaurantes corresponde a un centro de soporte y la temporada corresponde a un producto. En Excel revisa los encabezados y las celdas combinadas. En Word o PDF comprueba si la tabla continúa en la página siguiente.
3. Usa la hoja **Destinos 2024** de la matriz consolidada para localizar nombres, clasificaciones y relaciones de la carga inicial. Contrástalos con el anexo cuando este los documente. Los totales de destinos, el número por región y el ámbito territorial quedan fuera de esta revisión. Para encontrar el pasaje original de un dato cargado, consulta el archivo, la página o la hoja y fila que figuran en el detalle o en los CSV de extracción. [Matriz consolidada](<data/raw/Matriz resumen Destinos Turisticos_consolidado FINAL. Al 05.08.2026.xlsx>) · [Datos extraídos del Anexo 4](data/clean/anexo4/)

| Lo que encuentras | Qué hacer en SIGTUR |
| --- | --- |
| La fuente respalda el valor actual | Continúa con el siguiente campo. |
| El anexo identifica la entidad y da un valor distinto | Corrige el registro. Si el formulario ofrece campos de referencia, indica archivo y página o bien hoja y fila. |
| La fuente deja el dato vacío o dice «sin información» | Deja vacío el campo pendiente. Usa **Sin dato** para un mes indeterminado. Registra cero únicamente si la fuente documenta que la cantidad es cero. |
| Hay dos candidatos, fuentes contradictorias o falta una opción del catálogo | Deja pendiente la asignación. Si ya hay un valor, conserva el registro hasta resolver la discrepancia. Anota destino, entidad, campo, valores en duda y ubicación en la fuente para la revisión manual. |

## 2. Corrige desde la aplicación

- **Celda editable.** Haz clic, cambia el valor y pulsa **Guardar celda**. Para descartar la edición usa **Cancelar** o **Esc**.
- **Ventana editable.** Pulsa **Ver**, **Editar** o la celda marcada. Revisa el nombre de la entidad en la ventana, completa los cambios y pulsa **Guardar cambios**. **Cancelar** descarta lo que tengas abierto. Un botón **Ver** en una columna de consulta también permite leer la lista.
- **Relación entre entidades.** Selecciona el nombre en el desplegable. SIGTUR guarda su identificador. Si necesitas consultar la denominación oficial, abre **Catálogos de validación**. Las tablas de detalle de una entidad también se encuentran en el selector **Tabla** de **Edición**.
- **Después de guardar.** Espera el aviso **Cambio guardado**. Si aparece un error, revisa el mensaje antes de continuar. Puedes volver a abrir la fila para comprobar el valor guardado en Supabase.

## 3. Qué revisar por entidad

### Destinos

| Dónde | Qué comparar con el anexo |
| --- | --- |
| **Datos principales** | Comprueba el nombre, la macrorregión y el alcance. Busca la **Propuesta principal de venta** en la caracterización del destino y conserva su texto completo. |
| **Vocación turística → Ver** | Compara la lista del destino con las vocaciones de la ficha. Agrega o quita una por una desde el catálogo. Usa **Cultura** para «Cultura» y «Cultural». Playas del Norte lleva **Sol y playa**. Huarmey lleva **Sol y playa** y **Aventura**. |
| **Tabla → Regiones del destino** | Comprueba cada región mencionada y la denominación en la fuente. El filtro de región solo cambia los registros que ves. |
| **Tabla → Municipalidades del destino** | Busca la municipalidad en la sección institucional y comprueba el nivel provincial o distrital, el territorio y el ubigeo del directorio. Conserva la mención original y su ubicación. |
| **Tabla → Actores del destino** | Revisa el nombre y el grupo con el apartado institucional a la vista. Distingue otras entidades del sector público, sector privado, sector público-privado y organismos públicos especializados. Una mención genérica puede quedar pendiente. |

En **Destinos**, las listas de productos y recursos secundarios sirven para contrastar la composición del destino. Para corregir la pertenencia, abre **Productos** o **Recursos**. Los centros y el recurso principal se comprueban en **Centros de soporte** y **Atractivos principales**.

### Productos

- **Destino y actividades.** Localiza el producto por su nombre, que sirve de referencia. Confirma su destino y abre **Actividades turísticas principales → Editar**. Compara con la oferta de ese producto. Agrega desde el catálogo las actividades documentadas y quita las asignaciones incorrectas.
- **Temporada de visita → Editar.** Revisa los doce meses para ese producto. Marca **Mes de visita (1)** dentro del periodo indicado y **Fuera de temporada (0)** para los demás meses cuando la ficha delimite la temporada. Una temporada expresamente baja se registra como 0. Si dice «todo el año», marca los doce meses como 1. **Sin dato** corresponde a los meses que el anexo deja indeterminados.
- **Caso de Ilo.** Para «Mayormente en temporada de verano» se acordó marcar diciembre, enero, febrero y marzo como meses de visita en ese caso. Usa el botón **Marcar meses sin dato como fuera de temporada** solo cuando puedas justificar todos los ceros que va a completar.

### Recursos

Revisa únicamente **Destino** y **Producto**. En el anexo, «atractivo» puede referirse a un recurso del inventario. Identifícalo por nombre y ubicación y, si está disponible, por código MINCETUR. La ficha del inventario aporta los demás atributos del recurso. [Excel base del inventario](<data/raw/3.11.2026 IRT Pajuelo.xlsx>)

Abre **Destino** o **Producto** en la fila del recurso. Si cambias el destino, la aplicación limpia la selección de producto. Revisa el producto antes de guardar. Puedes guardar solo el destino cuando esa sea la única pertenencia documentada. Una mención general al destino resulta insuficiente para elegir entre varios productos.

### Centros de soporte

Comprueba el **nombre**, el **destino** y el **tipo de centro** (principal o secundario). Verifica el nombre del centro en cada cuadro del anexo, especialmente si la ficha describe más de uno.

| Ventana | Qué validar |
| --- | --- |
| **Planta turística → Ver** | Compara las cantidades por servicio para ese centro (hospedaje, restaurantes, agencias de viajes y transporte turístico). Despliega **Fuente y referencia** para comprobar denominación original, medio de verificación, archivo y ubicación. |
| **Infraestructura y servicios → Ver** | Revisa cada componente de transporte, servicios básicos y telecomunicaciones en su propia fila. Conserva la descripción del anexo, incluida la cobertura o condición que indique. Revisa también fuente, archivo y ubicación. |

**Ejemplo de Abancay.** En la hoja **Oferta**, la fila 31 indica **12** agencias de viajes y turismo. La fila 32 menciona **Transporte turístico** y deja la cantidad vacía. En **Edición → Centros de soporte → Abancay → Planta turística**, el resultado esperado es **12** para agencias y una cantidad en blanco para transporte. [Anexo 4 de Abancay, hoja Oferta, filas 28–32](<data/raw/DESTINOS TURÍSTICOS 2024-20261118T151058Z-1-001/APURIMAC/ANEXO 4. Matriz Caracterización Destino Abancay. ago 2024.xlsx>)

### Atractivos principales

Identifica el **recurso del inventario** que el anexo designa como principal y confirma su **destino**. Abre la ventana de la columna correspondiente. Usa **Editar** sobre una observación existente o agrega una si el anexo documenta un tramo o una medición adicional.

| Ventana | Qué validar en cada fila |
| --- | --- |
| **Conectividad con centros → Ver** | Sigue el recorrido desde el centro de soporte indicado. Comprueba centro, orden del tramo, origen y fin, tipo de acceso, vía y condición. Conserva distancia y tiempo tal como aparecen. Completa kilómetros y minutos cuando la unidad y la conversión sean inequívocas. Verifica fuente, archivo y página. |
| **Flujo de visitantes → Ver** | Compara año, tipo de visitante, cantidad, indicador, tipo de medición y ámbito. Comprueba a qué lugar corresponde la cifra y registra fuente, archivo y ubicación. Conserva por separado las llegadas al atractivo y los arribos a hospedajes. Si el anexo incluye un total junto a nacionales y extranjeros, conserva las categorías que la fuente identifica y evita sumar el total otra vez. |

## 4. Comprueba el resultado

1. En **Edición → Destinos**, busca el destino y pulsa **Ver** en **Productos turísticos**. Contrasta la lista con el anexo y revisa el recurso principal y los centros de soporte en esa misma fila. Para comprobar los vínculos institucionales, elige **Municipalidades del destino** o **Actores del destino** en el selector **Tabla** y filtra por el destino.
2. En **Edición → Productos**, pulsa **Ver** en **Recursos** para comprobar la lista de cada producto. Abre **Temporada de visita → Editar** para revisar sus doce meses. Para localizar recursos que aún necesitan asignación de producto, abre **Edición → Recursos** y activa **Sin producto**.
3. Si un vínculo sigue vacío, vuelve al pasaje del anexo. Cuando la ficha permita más de una interpretación, deja el caso para caracterización manual. Puedes consultar los pendientes de la carga original como punto de partida. [Coincidencias de destinos y recursos](data/extraido/destinos_2024_pendientes.csv) · [Centros de soporte](data/extraido/centros_soporte_pendientes.csv) · [Institucionalidad](data/extraido/destinos_institucionalidad_pendientes.csv)
