import { anexos, vistasCatalogo } from './anexos.js';

const campo = (key, label, extras = {}) => ({ key, label, tipo: 'texto', ...extras });
const id = (key) => campo(key, 'ID', { lectura: true, ancho: 66 });
const nombre = campo('nombre', 'Nombre', { obligatorio: true, ancho: 295 });
const region = campo('codigo_region', 'Región', { catalogo: 'regiones', obligatorio: true, ancho: 150 });
const referencia = (key, label, catalogo, extras = {}) => campo(key, label, { catalogo, ...extras });
const booleano = (key, label, extras = {}) => campo(key, label, { tipo: 'booleano', ancho: 132, ...extras });
const validado = booleano('validado', 'Validado', { lectura: true, casillaValidacion: true, obligatorio: true, ancho: 114 });
const vocacion = campo('vocacion_turistica', 'Vocación turística', { lectura: true, ancho: 245,
  lista: { datos: 'lista_vocaciones', encabezado: 'Vocación turística', vacia: 'Sin vocaciones asignadas.' } });
const fuentesProductoRecurso = {
  2: 'Cuadro de ámbito, columnas «Producto Turístico» y «Atractivos Turísticos Secundarios». Revisa el bloque de filas del producto, incluidas las entradas marcadas «(Principal)».',
  4: 'Oferta, cuadro 1.1. Cruza «Atractivos Turísticos → Nombre» con «Nombre del Producto Turístico» en el mismo bloque de filas.',
};
const fuentesCentroSoporte = {
  2: 'Cuadro de ámbito, bloque «Centro de Soporte». El nombre del centro figura en la subcolumna «Principal» o «Secundario» del destino.',
  4: 'Territorio, numeral 3.1. Lee los campos «Centro Soporte principal utilizado» y «Centro Soporte Secundario utilizado (de corresponder)».',
};
export const tiposCentro = [
  { valor: 'principal', etiqueta: 'Principal' }, { valor: 'secundario', etiqueta: 'Secundario' },
];

export const tablas = {
  regiones: { titulo: 'Regiones', singular: 'región', oculta: true, alta: false, pk: 'codigo_region', campos: [
    campo('codigo_region', 'Código', { lectura: true, ancho: 100 }), { ...nombre, lectura: true },
  ] },
  destinos: { titulo: 'Destinos', singular: 'destino', pk: 'id_destino', campos: [
    id('id_destino'), { ...nombre, lectura: true, crear: true, ancho: 208 }, validado, { ...region, lectura: true, crear: true, ancho: 165 },
    referencia('macrorregion', 'Macrorregión', 'macrorregiones', { catalogoTexto: true, lectura: true, crear: true, ancho: 150 }),
    referencia('alcance', 'Alcance', 'alcances', { catalogoTexto: true, ancho: 115, fuentesPdf: {
      2: 'Cuadro de ámbito de los destinos turísticos. Ubica el destino en «Destinos Turísticos» y lee la última columna, «Alcance».',
      4: 'Ficha del destino, bloque «Oferta». Lee el campo «Alcance» del encabezado, antes del numeral 1.1.',
    } }),
    campo('ppv', 'Propuesta principal de venta', { multilinea: true, ancho: 380, fuentesPdf: {
      4: 'Oferta, numeral 1.3 «Propuesta Principal de Venta (PPV)». Lee el texto específico del destino que sigue a la definición. En la ficha de Cusco también figura como «Propuesta Principal o Única de Venta».',
    } }),
    { ...vocacion, editorLista: 'vocaciones', fuentesPdf: {
      4: 'Oferta, numeral 1.4 «Vocación Turística». Revisa las vocaciones consignadas para el destino debajo de la definición.',
    } },
    referencia('id_principal', 'Atractivo Principal', 'principales', { lectura: true, crear: true, ancho: 260, tablaAsignacion: 'principales', notaAsignacion: true, fuentesPdf: {
      2: 'Cuadro de ámbito, columna «Atractivo(s) Turístico(s) Principal(es)» del destino.',
      4: 'Oferta, cuadro 1.1, bloque «Atractivos Turísticos». Lee «Nombre» en las filas cuya «Condición» es «Principal».',
    } }),
    campo('centro_principal', 'Centro de soporte principal', { lectura: true, crear: true, ancho: 236, tablaAsignacion: 'centros', notaAsignacion: true, fuentesPdf: {
      2: 'Cuadro de ámbito, bloque «Centro de Soporte», subcolumna «Principal» del destino.',
      4: 'Territorio, numeral 3.1, campo «Centro Soporte principal utilizado».',
    } }),
    campo('centro_secundario', 'Centro de soporte secundario', { lectura: true, crear: true, ancho: 240, tablaAsignacion: 'centros', notaAsignacion: true, fuentesPdf: {
      2: 'Cuadro de ámbito, bloque «Centro de Soporte», subcolumna «Secundario» del destino.',
      4: 'Territorio, numeral 3.1, campo «Centro Soporte Secundario utilizado (de corresponder)».',
    } }),
    campo('productos', 'Productos Turísticos', { lectura: true, ancho: 260, tablaAsignacion: 'productos', fuentesPdf: {
      2: 'Cuadro de ámbito, columna «Producto Turístico». Recorre todas las filas que pertenecen al destino.',
      4: 'Oferta, cuadro 1.1, columna «Nombre del Producto Turístico». Un producto puede abarcar varias filas de atractivos.',
    },
      lista: { datos: 'lista_productos', encabezado: 'Producto turístico', vacia: 'Sin productos asignados.' } }),
    campo('recursos_secundarios', 'Atractivos turísticos', { lectura: true, ancho: 310, tablaAsignacion: 'recursos', fuentesPdf: {
      2: 'Cuadro de ámbito, columna «Atractivos Turísticos Secundarios» de cada producto del destino. Omite las entradas marcadas «(Principal)».',
      4: 'Oferta, cuadro 1.1, bloque «Atractivos Turísticos». Lee «Nombre» en las filas cuya «Condición» es «Secundario».',
    },
      lista: { datos: 'lista_recursos_secundarios', encabezado: 'Atractivo turístico', vacia: 'Sin atractivos turísticos secundarios asignados.',
        indicacion: 'Asignando el atractivo a un producto asociado al destino.' } }),
  ] },
  productos: { titulo: 'Productos', singular: 'producto', pk: 'id_producto', campos: [
    id('id_producto'), { ...nombre, lectura: true, crear: true }, validado,
    campo('recursos', 'Recursos turísticos', { lectura: true, ancho: 195, tablaAsignacion: 'recursos', fuentesPdf: fuentesProductoRecurso,
      lista: { datos: 'lista_recursos', encabezado: 'Recurso turístico', vacia: 'Sin recursos turísticos asignados a este producto.' } }),
    referencia('id_destino', 'Destino', 'destinos', { obligatorio: true, ancho: 230, fuentesPdf: {
      2: 'Cuadro de ámbito. Busca el «Producto Turístico» y lee «Destinos Turísticos» en su bloque de filas.',
      4: 'Oferta, cuadro 1.1. Localiza el «Nombre del Producto Turístico» y comprueba el «Nombre del Destino» en el encabezado de esa ficha.',
    } }),
    campo('regiones', 'Regiones', { lectura: true, ancho: 175 }),
    campo('actividades', 'Actividades turísticas principales', { lectura: true, editorLista: 'actividades', ancho: 265, fuentesPdf: {
      4: 'Oferta, cuadro 1.1. Busca el producto en «Nombre del Producto Turístico» y lee su columna «Actividades Turísticas Principales».',
    } }),
    campo('temporada', 'Temporada de visita', { lectura: true, editorLista: 'temporada', ancho: 195, fuentesPdf: {
      4: 'Oferta, cuadro 1.1. Lee «Temporada de Visita» en el bloque del producto y contrasta ese periodo con los meses del calendario.',
    } }),
  ] },
  centros: { titulo: 'Centros de soporte', singular: 'centro de soporte', pk: 'id_centro', campos: [
    id('id_centro'), { ...nombre, fuentesPdf: fuentesCentroSoporte }, validado,
    referencia('id_destino', 'Destino', 'destinos', { obligatorio: true, ancho: 230, fuentesPdf: {
      2: 'Cuadro de ámbito. Ubica el centro en «Centro de Soporte» y lee «Destinos Turísticos» en el mismo bloque de filas.',
      4: 'Territorio, numeral 3.1. Comprueba que el centro figure como principal o secundario y lee «Nombre del Destino» en el encabezado de esa ficha.',
    } }),
    campo('tipo_centro', 'Tipo de centro', { valores: tiposCentro, obligatorio: true, ancho: 175, fuentesPdf: fuentesCentroSoporte }),
    campo('planta', 'Planta turística', { lectura: true, detallePopup: 'centro', ancho: 200, fuentesPdf: {
      4: 'Oferta, cuadro 1.2. Ubica el «Nombre del Centro de Soporte» y comprueba «Cantidad» y «Medios de Verificación» en la fila de cada servicio turístico.',
    } }),
    campo('infraestructura', 'Infraestructura y servicios', { lectura: true, detallePopup: 'centro', ancho: 235, fuentesPdf: {
      4: 'Territorio, cuadro 3.2. En la columna del centro principal o secundario, lee la descripción de cada servicio de transporte, servicios básicos o telecomunicaciones y la fuente al pie.',
    } }),
  ] },
  principales: { titulo: 'Atractivos principales', singular: 'atractivo principal', desvincular: true, pk: 'id_recurso', campos: [
    referencia('id_recurso', 'Recurso', 'principales', { lectura: true, crear: true, obligatorio: true, ancho: 310 }),
    campo('nombre', 'Nombre', { lectura: true, ancho: 310 }), validado,
    referencia('id_destino', 'Destino', 'destinos', { obligatorio: true, ancho: 225, fuentesPdf: {
      2: 'Cuadro de ámbito. Busca el nombre en «Atractivo(s) Turístico(s) Principal(es)» y lee el destino del mismo bloque.',
      4: 'Oferta, cuadro 1.1. Identifica el atractivo por «Nombre» y «Condición» igual a «Principal». El destino figura en «Nombre del Destino», en el encabezado de la ficha.',
    } }),
    campo('conectividad', 'Conectividad con centros', { lectura: true, detallePopup: 'principal', ancho: 220, fuentesPdf: {
      4: 'Territorio, cuadro 3.3 «Conectividad». Identifica el atractivo principal y el centro de soporte. Por cada tramo revisa acceso, vía, condición, distancia, tiempo y la fuente al pie.',
    } }),
    campo('flujo', 'Flujo de visitantes', { lectura: true, detallePopup: 'principal', ancho: 200, fuentesPdf: {
      4: 'Demanda, numeral 2.1 «Identificar los flujos de visitantes a los atractivos turísticos principales». Busca el atractivo en el bloque «Flujo de visitante». En el gráfico o cuadro revisa el indicador, el lugar medido, el año, el tipo de visitante, la cifra y la fuente.',
    } }),
  ] },
  recursos: { titulo: 'Recursos', singular: 'recurso', alta: false, pk: 'id_recurso', campos: [
    campo('id_recurso', 'Código MINCETUR', { tipo: 'entero', lectura: true, ancho: 150 }), nombre,
    referencia('codigo_distrito', 'Ubicación', 'distritos', { ancho: 250 }),
    referencia('id_destino', 'Destino', 'destinos', { ancho: 175, fuentesPdf: {
      2: 'Cuadro de ámbito. Busca el recurso entre los atractivos principales o secundarios y lee la columna «Destinos Turísticos» de ese bloque.',
      4: 'Oferta, cuadro 1.1, bloque «Atractivos Turísticos». Identifica el recurso por «Nombre» y ubicación y lee «Nombre del Destino» en el encabezado de la ficha.',
    } }),
    referencia('id_producto', 'Producto', 'productos', { ancho: 190, fuentesPdf: fuentesProductoRecurso }),
    referencia('id_categoria', 'Categoría', 'categorias', { obligatorio: true, ancho: 220 }),
    referencia('id_tipo', 'Tipo', 'tipos', { ancho: 190 }),
    referencia('id_subtipo', 'Subtipo', 'subtipos', { ancho: 220 }),
    referencia('id_jerarquia', 'Jerarquía', 'jerarquias', { ancho: 145 }),
    campo('fecha_actualizacion', 'Fecha de actualización', { tipo: 'fecha', obligatorio: true, ancho: 180 }),
    campo('latitud', 'Latitud', { ancho: 145 }),
    campo('longitud', 'Longitud', { ancho: 145 }),
    booleano('es_principal', 'Principal', { lectura: true, ancho: 102 }),
  ].map(c => ['id_destino', 'id_producto'].includes(c.key) ? c : { ...c, lectura: true }) },
  destinos_productos: { titulo: 'Destinos y productos', verificacion: true, pendiente: 'producto', alta: false, pk: 'fila', campos: [
    campo('nombre', 'Destino', { lectura: true, ancho: 300 }),
    campo('region', 'Región', { lectura: true, ancho: 160 }),
    campo('producto', 'Producto', { lectura: true, ancho: 450 }),
    campo('ppv', 'Propuesta principal de venta', { lectura: true, ancho: 310 }),
    vocacion,
    ...[['centros', 'Centros de soporte'], ['principales', 'Atractivos principales'], ['municipalidades', 'Municipalidades'], ['actores', 'Vínculos con actores']]
      .map(([key, label]) => campo(key, label, { lectura: true, tipo: 'entero', ancho: 165 })),
  ] },
  productos_recursos: { titulo: 'Productos y recursos', verificacion: true, pendiente: 'recurso', alta: false, pk: 'fila', campos: [
    campo('nombre', 'Producto', { lectura: true, ancho: 355 }),
    campo('destino', 'Destino', { lectura: true, ancho: 230 }),
    campo('recurso', 'Recurso', { lectura: true, ancho: 395 }),
    campo('actividades', 'Actividades asignadas', { lectura: true, tipo: 'entero', ancho: 190 }),
    campo('meses_revisados', 'Meses con dato (de 12)', { lectura: true, tipo: 'entero', ancho: 200 }),
  ] },
  ...anexos,
  ...vistasCatalogo,
};

export const entidadesValidables = Object.entries(tablas)
  .filter(([, ficha]) => ficha.campos.some(c => c.casillaValidacion))
  .map(([valor, ficha]) => ({ valor, etiqueta: ficha.titulo }));

tablas.avance = { titulo: 'Avance', oculta: true, alta: false, pk: 'fila', campos: [
  campo('entidad', 'Tabla', { lectura: true, valores: entidadesValidables, ancho: 185 }),
  campo('nombre', 'Nombre', { lectura: true, ancho: 325 }),
  campo('validado', 'Estado', { lectura: true, ancho: 145, valores: [
    { valor: 'true', etiqueta: 'Validado' }, { valor: 'false', etiqueta: 'Pendiente' },
  ] }),
  campo('destino', 'Destino', { lectura: true, ancho: 230 }),
  campo('regiones', 'Región', { lectura: true, ancho: 190 }),
] };

export const columnaEditable = campo => !campo.lectura || Boolean(campo.editorLista || campo.detallePopup);

export const claveFiltro = (valor) => String(valor ?? '');

export function coincideFiltros(fila, filtros) {
  return Object.entries(filtros).every(([campo, valores]) => valores.has(claveFiltro(fila[campo])));
}

export function opciones(campo, fila, catalogos, creando) {
  if (campo.valores) return campo.valores;
  const valores = catalogos[campo.catalogo] || [];
  switch (campo.catalogo) {
    case 'tipos': return valores.filter(v => String(v.padre) === String(fila.id_categoria));
    case 'subtipos': return valores.filter(v => String(v.padre) === String(fila.id_tipo));
    case 'principales': return creando ? valores.filter(v => v.disponible && (!fila.id_destino || !v.padre || v.padre === fila.id_destino)) : valores;
    case 'actores': return valores.filter(v => !fila.grupo || v.grupos.includes(fila.grupo));
    case 'centrosDelPrincipal': {
      const atractivo = catalogos.atractivos?.find(v => v.valor === fila.id_recurso);
      return valores.filter(v => atractivo && v.padre === atractivo.padre);
    }
    case 'productos': return valores.filter(v => v.padre === fila.id_destino);
    default: return valores;
  }
}
