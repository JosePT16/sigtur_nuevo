import { anexos, vistasCatalogo } from './anexos.js';

const campo = (key, label, extras = {}) => ({ key, label, tipo: 'texto', ...extras });
const id = (key) => campo(key, 'ID', { lectura: true, ancho: 66 });
const nombre = campo('nombre', 'Nombre', { obligatorio: true, ancho: 295 });
const region = campo('codigo_region', 'Región', { catalogo: 'regiones', obligatorio: true, ancho: 150 });
const referencia = (key, label, catalogo, extras = {}) => campo(key, label, { catalogo, ...extras });
const booleano = (key, label, extras = {}) => campo(key, label, { tipo: 'booleano', ancho: 132, ...extras });
const vocacion = campo('vocacion_turistica', 'Vocación turística', { lectura: true, ancho: 245,
  lista: { datos: 'lista_vocaciones', encabezado: 'Vocación turística', vacia: 'Sin vocaciones asignadas.' } });
export const tiposCentro = [
  { valor: 'principal', etiqueta: 'Principal' }, { valor: 'secundario', etiqueta: 'Secundario' },
];

export const tablas = {
  regiones: { titulo: 'Regiones', singular: 'región', oculta: true, alta: false, pk: 'codigo_region', campos: [
    campo('codigo_region', 'Código', { lectura: true, ancho: 100 }), { ...nombre, lectura: true },
  ] },
  destinos: { titulo: 'Destinos', singular: 'destino', pk: 'id_destino', campos: [
    id('id_destino'), { ...nombre, ancho: 208 }, { ...region, lectura: true, crear: true, ancho: 165 },
    referencia('macrorregion', 'Macrorregión', 'macrorregiones', { catalogoTexto: true, ancho: 150 }),
    referencia('alcance', 'Alcance', 'alcances', { catalogoTexto: true, ancho: 115 }),
    campo('ppv', 'Propuesta principal de venta', { multilinea: true, ancho: 380 }),
    { ...vocacion, editorLista: 'vocaciones' },
    referencia('id_principal', 'Recurso principal', 'principales', { lectura: true, crear: true, ancho: 260 }),
    campo('centro_principal', 'Centro de soporte principal', { lectura: true, crear: true, ancho: 236 }),
    campo('centro_secundario', 'Centro de soporte secundario', { lectura: true, crear: true, ancho: 240 }),
    campo('productos', 'Productos turísticos', { lectura: true, ancho: 260,
      lista: { datos: 'lista_productos', encabezado: 'Producto turístico', vacia: 'Sin productos asignados.' } }),
    campo('recursos_secundarios', 'Recursos secundarios', { lectura: true, ancho: 310,
      lista: { datos: 'lista_recursos_secundarios', encabezado: 'Recurso secundario', vacia: 'Sin recursos secundarios asignados.' } }),
  ] },
  productos: { titulo: 'Productos', singular: 'producto', pk: 'id_producto', campos: [
    id('id_producto'), { ...nombre, lectura: true, crear: true },
    referencia('id_destino', 'Destino', 'destinos', { obligatorio: true, ancho: 230 }),
    campo('regiones', 'Regiones', { lectura: true, ancho: 175 }),
    campo('recursos', 'Recursos', { lectura: true, ancho: 180,
      lista: { datos: 'lista_recursos', encabezado: 'Recurso', vacia: 'Sin recursos asignados.' } }),
    campo('actividades', 'Actividades turísticas principales', { lectura: true, editorLista: 'actividades', ancho: 265 }),
    campo('temporada', 'Temporada de visita', { lectura: true, editorLista: 'temporada', ancho: 195 }),
  ] },
  recursos: { titulo: 'Recursos', singular: 'recurso', alta: false, pk: 'id_recurso', campos: [
    campo('id_recurso', 'Código MINCETUR', { tipo: 'entero', lectura: true, ancho: 150 }), nombre,
    referencia('codigo_distrito', 'Ubicación', 'distritos', { ancho: 250 }),
    referencia('id_destino', 'Destino', 'destinos', { ancho: 175 }),
    referencia('id_producto', 'Producto', 'productos', { ancho: 190 }),
    referencia('id_categoria', 'Categoría', 'categorias', { obligatorio: true, ancho: 220 }),
    referencia('id_tipo', 'Tipo', 'tipos', { ancho: 190 }),
    referencia('id_subtipo', 'Subtipo', 'subtipos', { ancho: 220 }),
    referencia('id_jerarquia', 'Jerarquía', 'jerarquias', { ancho: 145 }),
    campo('fecha_actualizacion', 'Fecha de actualización', { tipo: 'fecha', obligatorio: true, ancho: 180 }),
    campo('latitud', 'Latitud', { ancho: 145 }),
    campo('longitud', 'Longitud', { ancho: 145 }),
    booleano('es_principal', 'Principal', { lectura: true, ancho: 102 }),
  ].map(c => ['id_destino', 'id_producto'].includes(c.key) ? c : { ...c, lectura: true }) },
  centros: { titulo: 'Centros de soporte', singular: 'centro de soporte', pk: 'id_centro', campos: [
    id('id_centro'), nombre,
    referencia('id_destino', 'Destino', 'destinos', { obligatorio: true, ancho: 230 }),
    campo('tipo_centro', 'Tipo de centro', { valores: tiposCentro, obligatorio: true, ancho: 175 }),
    campo('planta', 'Planta turística', { lectura: true, detallePopup: 'centro', ancho: 200 }),
    campo('infraestructura', 'Infraestructura y servicios', { lectura: true, detallePopup: 'centro', ancho: 235 }),
  ] },
  principales: { titulo: 'Atractivos principales', singular: 'atractivo principal', desvincular: true, pk: 'id_recurso', campos: [
    referencia('id_recurso', 'Recurso', 'principales', { lectura: true, crear: true, obligatorio: true, ancho: 310 }),
    campo('nombre', 'Nombre', { lectura: true, ancho: 310 }),
    referencia('id_destino', 'Destino', 'destinos', { obligatorio: true, ancho: 225 }),
    campo('cantidad_visitantes', 'Total de visitantes registrado', { lectura: true, tipo: 'entero', ancho: 215 }),
    campo('conectividad', 'Conectividad con centros', { lectura: true, detallePopup: 'principal', ancho: 220 }),
    campo('flujo', 'Flujo de visitantes', { lectura: true, detallePopup: 'principal', ancho: 200 }),
  ] },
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
