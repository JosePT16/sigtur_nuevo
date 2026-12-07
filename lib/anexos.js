const texto = (key, label, extras = {}) => ({ key, label, tipo: 'texto', ancho: 225, ...extras });
const requerido = (key, label) => texto(key, label, { obligatorio: true });
const entero = (key, label, min, extras = {}) => texto(key, label, { tipo: 'entero', min, ancho: 140, ...extras });
const largo = (key, label) => texto(key, label, { multilinea: true, ancho: 330 });
const lista = (key, label, valores, extras = {}) => texto(key, label, { valores, ...extras });
const ref = (key, label, catalogo, extras = {}) => texto(key, label, { catalogo, obligatorio: true, ...extras });
const opciones = nombres => nombres.map(nombre => ({ valor: nombre, etiqueta: nombre }));
const destino = ref('id_destino', 'Destino', 'destinos');
const producto = ref('id_producto', 'Producto', 'todosProductos');
const principal = ref('id_recurso', 'Atractivo principal', 'atractivos');
const centro = ref('id_centro', 'Centro de soporte', 'centros');
const archivo = texto('archivo_anexo', 'Archivo de origen', { ancho: 285 });
const localizador = texto('localizador', 'Ubicación en el anexo');
const mencion = texto('nombre_en_anexo', 'Nombre en el anexo');
const fuente = texto('fuente', 'Fuente');
const catalogoTexto = { catalogoTexto: true };
const gruposActor = opciones(['Otras entidades del sector público', 'Sector privado', 'Sector público-privado', 'Organismos públicos especializados']);
const mediciones = opciones(['atractivo', 'hospedaje', 'sitio_referencia', 'territorio_referencia', 'ambito_no_precisado'])
  .map(item => ({ ...item, etiqueta: item.valor.replaceAll('_', ' ') }));

function detalle(entidad, titulo, tabla, claves, campos, desvincular = false) {
  return { entidad, titulo, tabla, pk: 'fila', claves, campos, desvincular };
}

export const anexos = {
  vocaciones_destino: detalle('destinos', 'Vocaciones del destino', 'destino_vocacion', ['id_destino', 'id_vocacion'],
    [destino, ref('id_vocacion', 'Vocación turística', 'vocaciones')], true),
  regiones_destino: detalle('destinos', 'Regiones del destino', 'destino_region', ['id_destino', 'codigo_region'],
    [destino, ref('codigo_region', 'Región', 'regiones'), texto('denominacion_fuente', 'Denominación en la fuente')], true),
  municipios_destino: detalle('destinos', 'Municipalidades del destino', 'destino_municipalidad', ['id_destino', 'ubigeo'],
    [destino, ref('ubigeo', 'Municipalidad', 'municipalidades', catalogoTexto), mencion, archivo, localizador], true),
  actores_destino: detalle('destinos', 'Actores del destino', 'destino_actor', ['id_destino', 'id_actor', 'grupo'],
    [destino, lista('grupo', 'Grupo del actor', gruposActor, { obligatorio: true }), ref('id_actor', 'Actor', 'actores'), mencion, archivo, localizador], true),
  actividades_producto: detalle('productos', 'Actividades del producto', 'producto_actividad', ['id_producto', 'id_actividad'],
    [producto, ref('id_actividad', 'Actividad turística', 'actividades')], true),
  temporada: detalle('productos', 'Temporada de visita', 'producto_temporada_mes', ['id_producto', 'numero_mes'],
    [producto, ref('numero_mes', 'Mes', 'meses'), lista('temporada_visita', 'Temporada de visita', [
      { valor: '1', etiqueta: 'Mes de visita' }, { valor: '0', etiqueta: 'Fuera de temporada' },
    ])]),
  planta: detalle('centros', 'Planta turística', 'centro_soporte_planta_turistica', ['id_centro', 'tipo_servicio'],
    [centro, ref('tipo_servicio', 'Servicio', 'serviciosCentro', catalogoTexto), entero('cantidad', 'Cantidad', 0),
      texto('denominacion_fuente', 'Denominación en la fuente'), largo('medio_verificacion', 'Medio de verificación'), archivo, localizador]),
  infraestructura: detalle('centros', 'Infraestructura y servicios', 'centro_soporte_infraestructura', ['id_centro', 'componente'],
    [centro, ref('componente', 'Componente', 'componentes', catalogoTexto), largo('descripcion_original', 'Descripción'), fuente, archivo, localizador]),
  conectividad: detalle('principales', 'Conectividad con centros', 'atractivo_principal_conectividad', ['id_recurso', 'id_centro', 'orden_tramo'],
    [principal, ref('id_centro', 'Centro de soporte', 'centrosDelPrincipal'), entero('orden_tramo', 'Orden del tramo', 1, { obligatorio: true }),
      requerido('tramo', 'Tramo'), requerido('tipo_acceso', 'Tipo de acceso'), texto('tipo_via', 'Tipo de vía'), texto('condicion', 'Condición'),
      texto('distancia_fuente', 'Distancia en la fuente'), texto('distancia_km', 'Kilómetros', { tipo: 'decimal' }),
      texto('tiempo_fuente', 'Tiempo en la fuente'), texto('tiempo_minutos', 'Minutos', { tipo: 'decimal' }),
      requerido('centro_fuente', 'Centro en la fuente'), fuente, { ...archivo, obligatorio: true },
      entero('pagina_seccion', 'Página del anexo', 1, { obligatorio: true })], true),
  flujo: detalle('principales', 'Flujo de visitantes', 'atractivo_principal_flujo',
    ['id_recurso', 'anio', 'tipo_visitante', 'indicador', 'tipo_medicion', 'ambito'],
    [principal, entero('anio', 'Año', 1900, { max: 2200, obligatorio: true }), requerido('tipo_visitante', 'Tipo de visitante'),
      entero('cantidad', 'Visitantes', 0, { obligatorio: true }), requerido('indicador', 'Indicador'),
      lista('tipo_medicion', 'Tipo de medición', mediciones, { obligatorio: true }), requerido('ambito', 'Ámbito de la cifra'),
      { ...fuente, obligatorio: true }, { ...archivo, obligatorio: true }, { ...localizador, obligatorio: true }], true),
};

export const nombresCatalogos = {
  vocaciones: 'Vocaciones turísticas',
  regiones: 'Regiones', provincias: 'Provincias', distritos: 'Distritos', municipalidades: 'Municipalidades',
  macrorregiones: 'Macrorregiones', alcances: 'Alcances', actores: 'Actores y grupos', actividades: 'Actividades de producto',
  meses: 'Meses', serviciosCentro: 'Servicios de planta turística', componentes: 'Componentes de infraestructura',
  categorias: 'Categorías de recurso', tipos: 'Tipos de recurso', subtipos: 'Subtipos de recurso', jerarquias: 'Jerarquías de recurso',
  visitantes: 'Visitantes de recurso', accesos: 'Tipos de acceso', transportes: 'Transportes', vias: 'Vías terrestres',
  ingresos: 'Tipos de ingreso', epocas: 'Épocas de visita', gruposActividad: 'Grupos de actividad', actividadesRecurso: 'Actividades de recurso',
  instalaciones: 'Instalaciones', serviciosRecurso: 'Servicios del recurso', tiposServicio: 'Tipos de servicio', complementarios: 'Servicios complementarios',
  infraRecurso: 'Infraestructura del recurso', accesibilidad: 'Visitantes y accesibilidad', saneamiento: 'Campos de saneamiento',
  responsables: 'Campos de responsables', secciones: 'Secciones de la ficha',
};
export const vistasCatalogo = Object.fromEntries(Object.entries(nombresCatalogos).map(([key, titulo]) => [
  'catalogo_' + key, { titulo, catalogoVista: key, alta: false, pk: 'fila', campos: [
    texto('nombre', 'Nombre', { lectura: true, ancho: 420 }),
    texto('detalle', 'Ámbito o clasificación', { lectura: true, ancho: 330 }),
    texto('valor', 'Clave del catálogo', { lectura: true, ancho: 200 }),
  ] },
]));
