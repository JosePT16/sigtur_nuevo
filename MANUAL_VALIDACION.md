# Instrucciones de validación por región

La tarea es revisar **Destinos, Productos, Centros de soporte y Atractivos principales** de la región asignada. Trabaja un destino a la vez y contrasta sus registros con los **PDF del Anexo 2 y del Anexo 4** del departamento. En **Recursos** puedes corregir la asignación de destino o producto que detectes durante la revisión.

## Cómo revisar una fila

1. En **Edición**, selecciona tu **Región**, elige una de las cuatro tablas y busca el registro por nombre. Comprueba el nombre del destino en el encabezado del PDF. Algunas fichas reúnen varios destinos. [Anexos por departamento](<data/raw/DESTINOS TURÍSTICOS 2024-20261118T151058Z-1-001/>)
2. Lee la leyenda de columnas. **Verde** indica datos de consulta. En **rojo**, contrasta el dato y edítalo aquí si corresponde. En **amarillo**, comprueba la asignación y corrígela en la tabla que indica la ventana o la nota al pie.
3. Usa el ícono **ⓘ** para localizar el cuadro y el campo exactos del PDF. Pasa el puntero, enfoca el ícono con el teclado o tócalo. Cuando figuren dos referencias, revisa ambas. Abre **Ver** o **Editar** para consultar el detalle.
4. Guarda las correcciones y marca la casilla **Validado** junto al nombre al terminar de revisar la fila completa. La marca se guarda al pulsarla. Si queda una duda, deja la fila pendiente. Si necesitas reabrir una fila ya validada, desmarca la casilla.

## Cómo leer Avance

Abre **Avance** para ver las filas **validadas** y **pendientes**. La región seleccionada se conserva al pasar entre **Edición** y **Avance**.

- **Resumen de la región seleccionada** muestra cuántas filas se han validado, cuántas quedan y el desglose de las cuatro tablas. Con **Todas las regiones** cada registro se cuenta una vez. Un destino compartido y sus registros aparecen al consultar cualquiera de sus regiones.
- En **Detalle por registro**, identifica la **Tabla**, el **Nombre**, el **Estado** y el **Destino**. Para ver qué falta, abre **Filtrar** en **Estado**, selecciona únicamente **Pendiente** y pulsa **Aplicar**. La búsqueda y los filtros de columna acotan el detalle. El resumen sigue mostrando toda la región seleccionada.
- Para continuar, vuelve a **Edición**, abre la tabla indicada y busca el registro. Regresa a **Avance** para ver el nuevo estado. Si otra persona trabaja en paralelo, pulsa **Actualizar** para ver sus cambios.

## Qué hacer con las diferencias

| Lo que encuentras | Qué hacer en SIGTUR |
| --- | --- |
| La fuente respalda el valor actual | Continúa con el siguiente campo. |
| El anexo identifica la entidad y da un valor distinto | Corrige el registro. Si el formulario ofrece campos de referencia, indica el archivo PDF y la página. |
| La fuente deja el dato vacío o dice «sin información» | Deja vacío el campo pendiente. Usa **Sin dato** para un mes indeterminado. Registra cero únicamente si la fuente documenta que la cantidad es cero. |
| Hay dos candidatos, fuentes contradictorias o falta una opción del catálogo | Deja pendiente la asignación. Si ya hay un valor, conserva el registro hasta resolver la discrepancia. Anota destino, entidad, campo, valores en duda y ubicación en la fuente para la revisión manual. |

## Cómo guardar las correcciones

- **Celda editable.** Haz clic, cambia el valor y pulsa **Guardar celda**. Para descartar la edición usa **Cancelar** o **Esc**.
- **Ventana editable.** Pulsa **Ver**, **Editar** o la celda marcada. Revisa el nombre de la entidad en la ventana, completa los cambios y pulsa **Guardar cambios**. **Cancelar** descarta lo que tengas abierto. Un botón **Ver** en una columna de consulta también permite leer la lista.
- **Relación entre entidades.** Selecciona el nombre tal como figura en el desplegable. SIGTUR guarda su identificador.
- **Después de guardar.** Espera el aviso **Cambio guardado**. Si aparece un error, revisa el mensaje antes de continuar. Puedes volver a abrir la fila para comprobar el valor guardado en Supabase.

## Qué revisar en cada tabla

### Destinos

Usa los **PDF del Anexo 2 y del Anexo 4** del departamento.

Por ejemplo, en **Tacna**, el cuadro del Anexo 2 empieza en la página 1. En el Anexo 4, la página 1 contiene el alcance y el cuadro 1.1 de productos y atractivos. La PPV comienza en la página 2 y la vocación está en la página 3. En los PDF que reúnen varios destinos, busca primero el nombre del destino. [Anexo 2 de Tacna](<data/raw/DESTINOS TURÍSTICOS 2024-20261118T151058Z-1-001/TACNA/ANEXO 2 - ÁMBITO DE DESTINO TACNA.pdf>) · [Anexo 4 de Tacna](<data/raw/DESTINOS TURÍSTICOS 2024-20261118T151058Z-1-001/TACNA/ANEXO 4 Caracterizacion Destino Tacna.pdf>)

| Dónde | Qué comparar con el anexo |
| --- | --- |
| **Datos principales** | El nombre y la macrorregión se fijan al crear el destino. Comprueba ambos con el anexo y anota cualquier discrepancia para revisión. Revisa el alcance y conserva el texto completo de la **Propuesta principal de venta**. |
| **Vocación turística → Ver** | Compara la lista del destino con las vocaciones de la ficha. Agrega o quita una por una desde el catálogo. Usa **Cultura** para «Cultura» y «Cultural». Playas del Norte lleva **Sol y playa**. Huarmey lleva **Sol y playa** y **Aventura**. |

En **Destinos**, las tres columnas amarillas con asterisco muestran el atractivo principal y los centros de soporte principal y secundario. Corrige la asignación del atractivo en **Atractivos principales** y la de los centros en **Centros de soporte**. Pulsa **Ver** en **Productos Turísticos** para consultar los productos del destino o en **Atractivos turísticos** para consultar sus recursos secundarios. La asignación de productos se corrige en **Productos** y la pertenencia de un recurso al destino se corrige en **Recursos**.

### Productos

- **Destino y actividades.** Localiza el producto por su nombre, que sirve de referencia. Confirma su destino y abre **Actividades turísticas principales → Editar**. Compara con la oferta de ese producto. Agrega desde el catálogo las actividades documentadas y quita las asignaciones incorrectas.
- **Temporada de visita → Editar.** Revisa los doce meses para ese producto. Marca **Mes de visita (1)** dentro del periodo indicado y **Fuera de temporada (0)** para los demás meses cuando la ficha delimite la temporada. Una temporada expresamente baja se registra como 0. Si dice «todo el año», marca los doce meses como 1. **Sin dato** corresponde a los meses que el anexo deja indeterminados.
- **Caso de Ilo.** Para «Mayormente en temporada de verano» se acordó marcar diciembre, enero, febrero y marzo como meses de visita en ese caso. Usa el botón **Marcar meses sin dato como fuera de temporada** solo cuando puedas justificar todos los ceros que va a completar.

### Centros de soporte

Comprueba el **nombre**, el **destino** y el **tipo de centro** (principal o secundario). Verifica el nombre del centro en cada cuadro del anexo, especialmente si la ficha describe más de uno.

| Ventana | Qué validar |
| --- | --- |
| **Planta turística → Ver** | Compara las cantidades por servicio para ese centro (hospedaje, restaurantes, agencias de viajes y transporte turístico). Despliega **Fuente y referencia** para comprobar denominación original, medio de verificación, archivo y ubicación. |
| **Infraestructura y servicios → Ver** | Revisa cada componente de transporte, servicios básicos y telecomunicaciones en su propia fila. Conserva la descripción del anexo, incluida la cobertura o condición que indique. Revisa también fuente, archivo y ubicación. |

**Ejemplo de Abancay.** En el PDF de Apurímac, página 2, el cuadro **Oferta 1.2** indica **12** agencias de viajes y turismo. La fila **Transporte turístico** deja la cantidad vacía. En **Edición → Centros de soporte → Abancay → Planta turística**, el resultado esperado es **12** para agencias y una cantidad en blanco para transporte. [Anexo 4 de Apurímac, ficha de Abancay, página 2](<data/raw/DESTINOS TURÍSTICOS 2024-20261118T151058Z-1-001/APURIMAC/ANEXO 4 Caracterizacion Destinos Apurimac. ago 2024.pdf>)

### Atractivos principales

Identifica el **recurso del inventario** que el anexo designa como principal y confirma su **destino**. Abre la ventana de la columna correspondiente. Usa **Editar** sobre una observación existente o agrega una si el anexo documenta un tramo o una medición adicional.

| Ventana | Qué validar en cada fila |
| --- | --- |
| **Conectividad con centros → Ver** | Sigue el recorrido desde el centro de soporte indicado. Comprueba centro, orden del tramo, origen y fin, tipo de acceso, vía y condición. Conserva distancia y tiempo tal como aparecen. Completa kilómetros y minutos cuando la unidad y la conversión sean inequívocas. Verifica fuente, archivo y página. |
| **Flujo de visitantes → Ver** | Compara año, tipo de visitante, cantidad, indicador, tipo de medición y ámbito. Comprueba a qué lugar corresponde la cifra y registra fuente, archivo y ubicación. Conserva por separado las llegadas al atractivo y los arribos a hospedajes. Si el anexo incluye un total junto a nacionales y extranjeros, conserva las categorías que la fuente identifica y evita sumar el total otra vez. |

## Cómo corregir una asignación en Recursos

En el anexo, «atractivo» puede referirse a un recurso del inventario. Identifícalo por nombre, ubicación y, cuando figure, código MINCETUR. Abre **Destino** o **Producto** en la fila del recurso. Si cambias el destino, vuelve a seleccionar el producto antes de guardar. Puedes guardar solo el destino cuando esa sea la única relación documentada.

1. En **Edición → Destinos**, busca el destino y pulsa **Ver** en **Productos Turísticos**. Contrasta la lista de productos con el anexo y revisa el atractivo principal y los centros de soporte en esa misma fila.
2. En **Edición → Productos**, pulsa **Ver** en la columna amarilla **Recursos turísticos** para comprobar qué recursos tiene asignados el producto. Si hay un error, abre **Edición → Recursos**, busca el recurso y corrige su **Producto**. El filtro **Sin producto** muestra los recursos pendientes de asignación. Para revisar los doce meses del producto, abre **Temporada de visita → Editar** en **Productos**.
3. Si un vínculo sigue vacío, vuelve al pasaje del anexo. Cuando la ficha permita más de una interpretación, deja el caso para caracterización manual. Puedes consultar los pendientes de la carga original como punto de partida. [Coincidencias de destinos y recursos](data/extraido/destinos_2024_pendientes.csv) · [Centros de soporte](data/extraido/centros_soporte_pendientes.csv) · [Institucionalidad](data/extraido/destinos_institucionalidad_pendientes.csv)
