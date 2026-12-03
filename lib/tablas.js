const campo = (key, label, extras = {}) => ({ key, label, tipo: 'texto', ...extras });
const id = (key) => campo(key, 'ID', { lectura: true, ancho: 66 });
const nombre = campo('nombre', 'Nombre', { obligatorio: true, ancho: 295 });
const region = campo('codigo_region', 'Región', { catalogo: 'regiones', obligatorio: true, ancho: 150 });
const referencia = (key, label, catalogo, extras = {}) => campo(key, label, { catalogo, ...extras });
const booleano = (key, label, extras = {}) => campo(key, label, { tipo: 'booleano', ancho: 132, ...extras });
export const tiposCentro = [
  { valor: 'principal', etiqueta: 'Principal' }, { valor: 'secundario', etiqueta: 'Secundario' },
];

export const tablas = {
  regiones: { titulo: 'Regiones', singular: 'región', oculta: true, pk: 'codigo_region', campos: [
    campo('codigo_region', 'Código', { tipo: 'ubigeo_region', lectura: true, crear: true, obligatorio: true, ancho: 100 }), nombre,
  ] },
  destinos: { titulo: 'Destinos', singular: 'destino', pk: 'id_destino', campos: [
    id('id_destino'), { ...nombre, ancho: 208 }, { ...region, ancho: 114 }, campo('alcance', 'Alcance', { ancho: 115 }),
    referencia('id_principal', 'Atractivo principal', 'principales', { lectura: true, crear: true, obligatorio: true, ancho: 260 }),
    campo('centro_principal', 'Centro de soporte principal', { lectura: true, crear: true, ancho: 236 }),
    campo('centro_secundario', 'Centro de soporte secundario', { lectura: true, crear: true, ancho: 240 }),
    campo('productos', 'Productos turísticos', { lectura: true, ancho: 260 }),
    campo('atractivos_secundarios', 'Atractivos secundarios', { lectura: true, ancho: 310 }),
  ] },
  productos: { titulo: 'Productos', singular: 'producto', pk: 'id_producto', campos: [
    id('id_producto'), nombre,
    referencia('id_destino', 'Destino', 'destinos', { obligatorio: true, ancho: 230 }),
    { ...region, lectura: true },
  ] },
  atractivos: { titulo: 'Atractivos', singular: 'atractivo', pk: 'id_atractivo', campos: [
    id('id_atractivo'), nombre,
    campo('codigo', 'Código', { tipo: 'entero', ancho: 95 }),
    referencia('codigo_distrito', 'Ubicación', 'distritos', { ancho: 250 }),
    referencia('id_destino', 'Destino', 'destinos', { lectura: true, ancho: 175 }),
    referencia('id_producto', 'Producto', 'productos', { ancho: 190 }),
    referencia('id_categoria', 'Categoría', 'categorias', { ancho: 220 }),
    referencia('id_tipo', 'Tipo', 'tipos', { ancho: 190 }),
    referencia('id_subtipo', 'Subtipo', 'subtipos', { ancho: 220, adicional: true }),
    referencia('id_jerarquia', 'Jerarquía', 'jerarquias', { ancho: 145, adicional: true }),
    referencia('id_tipo_visitante', 'Tipo de visitante', 'visitantes', { ancho: 165, adicional: true }),
    campo('puntaje', 'Puntaje', { tipo: 'entero', min: 1, max: 6, ancho: 92 }),
    booleano('es_atractivo_principal', 'Principal', { lectura: true, ancho: 102 }),
    booleano('registro_sigmincetur', 'Registro SIGMINCETUR', { ancho: 190, adicional: true }),
    booleano('despublicado', 'Despublicado', { adicional: true }),
    campo('fecha_creacion', 'Fecha de creación', { tipo: 'fecha', ancho: 165, adicional: true }),
    campo('fecha_ficha', 'Fecha de ficha', { tipo: 'fecha', ancho: 155, adicional: true }),
    booleano('acceso_al_atractivo', 'Acceso', { adicional: true }),
    booleano('senalizacion', 'Señalización', { adicional: true }),
    booleano('servicios_higienicos', 'Servicios higiénicos', { ancho: 180, adicional: true }),
    booleano('instalaciones_turisticas', 'Instalaciones turísticas', { ancho: 195, adicional: true }),
    booleano('comercializacion', 'Comercialización', { ancho: 165, adicional: true }),
    booleano('jerarquizacion', 'Jerarquización', { ancho: 150, adicional: true }),
    campo('fuente_flujo_turistico', 'Fuente del flujo turístico', { ancho: 220, adicional: true }),
    campo('fuente_comercializacion', 'Fuente de comercialización', { ancho: 240, adicional: true }),
    campo('zdt_pertur', 'ZDT PERTUR', { ancho: 220, adicional: true }),
    campo('destinos_enrst', 'Destinos ENRST', { ancho: 200, adicional: true }),
    campo('declaratoria_uso_turistico', 'Declaratoria de uso turístico', { ancho: 245, adicional: true }),
    campo('observaciones', 'Observaciones', { ancho: 280, adicional: true }),
    campo('link_ficha', 'Enlace de la ficha', { ancho: 250, adicional: true }),
  ] },
  centros: { titulo: 'Centros de soporte', singular: 'centro de soporte', pk: 'id_centro', campos: [
    id('id_centro'), nombre,
    referencia('id_destino', 'Destino', 'destinos', { obligatorio: true, ancho: 230 }),
    campo('tipo_centro', 'Tipo de centro', { valores: tiposCentro, obligatorio: true, ancho: 175 }),
  ] },
  principales: { titulo: 'Atractivos principales', singular: 'atractivo principal', alta: false, pk: 'id_atractivo', campos: [
    id('id_atractivo'), campo('nombre', 'Atractivo principal', { lectura: true, ancho: 310 }),
    referencia('id_destino', 'Destino', 'destinos', { lectura: true, ancho: 225 }),
    campo('cantidad_visitantes', 'Total de visitantes', { tipo: 'entero', min: 0, ancho: 185 }),
  ] },
  destinos_productos: { titulo: 'Destinos y productos', verificacion: true, alta: false, pk: 'fila', campos: [
    campo('nombre', 'Destino', { lectura: true, ancho: 300 }),
    campo('region', 'Región', { lectura: true, ancho: 160 }),
    campo('producto', 'Producto', { lectura: true, ancho: 450 }),
  ] },
  productos_atractivos: { titulo: 'Productos y atractivos', verificacion: true, alta: false, pk: 'fila', campos: [
    campo('nombre', 'Producto', { lectura: true, ancho: 355 }),
    campo('destino', 'Destino', { lectura: true, ancho: 230 }),
    campo('atractivo', 'Atractivo', { lectura: true, ancho: 395 }),
  ] },
};

export const claveFiltro = (valor) => String(valor ?? '');

export function coincideFiltros(fila, filtros) {
  return Object.entries(filtros).every(([campo, valores]) => valores.has(claveFiltro(fila[campo])));
}

export function opciones(campo, fila, catalogos, creando) {
  if (campo.valores) return campo.valores;
  const valores = catalogos[campo.catalogo] || [];
  switch (campo.catalogo) {
    case 'tipos': return valores.filter(v => v.padre === fila.id_categoria);
    case 'subtipos': return valores.filter(v => v.padre === fila.id_tipo);
    case 'principales': return creando ? valores.filter(v => v.disponible) : valores;
    case 'productos': return fila.es_atractivo_principal
      ? valores.filter(v => v.padre === fila.id_destino) : valores;
    default: return valores;
  }
}
