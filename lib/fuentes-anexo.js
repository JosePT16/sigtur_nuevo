import { anexos, nombresCatalogos } from './anexos.js';

const listaTexto = (tabla, clave = 'nombre') =>
  `SELECT ${clave} AS valor, ${clave} AS etiqueta FROM sigtur.${tabla} ORDER BY etiqueta`;
const centros = `SELECT c.id_centro AS valor, c.nombre AS etiqueta, c.id_destino AS padre,
  d.nombre || ' · ' || c.tipo_centro AS detalle FROM sigtur.centro_soporte c
  JOIN sigtur.destino_turistico d USING (id_destino) ORDER BY c.nombre, detalle`;

export const catalogosAnexo = {
  vocaciones: 'SELECT id_vocacion AS valor, nombre AS etiqueta FROM sigtur.vocacion_turistica ORDER BY nombre',
  centros, centrosDelPrincipal: centros,
  atractivos: `SELECT a.id_recurso AS valor, r.nombre AS etiqueta, a.id_destino AS padre,
    d.nombre || ' · ficha ' || a.id_recurso AS detalle FROM sigtur.atractivo_principal a
    JOIN sigtur.recursos r USING (id_recurso) JOIN sigtur.destino_turistico d ON d.id_destino = a.id_destino
    ORDER BY r.nombre, a.id_recurso`,
  provincias: `SELECT p.codigo_provincia AS valor, p.nombre AS etiqueta, r.nombre AS detalle
    FROM sigtur.provincia p JOIN sigtur.region r USING (codigo_region) ORDER BY r.nombre, p.nombre`,
  municipalidades: `SELECT m.ubigeo AS valor, 'Municipalidad ' || m.tipo_municipalidad || ' de ' ||
    CASE WHEN m.tipo_municipalidad = 'Provincial' THEN CASE WHEN r.codigo_region = '07' THEN 'Callao' ELSE p.nombre END ELSE di.nombre END AS etiqueta,
    r.nombre || ' / ' || p.nombre || ' · ' || m.ubigeo AS detalle FROM sigtur.municipalidad m
    JOIN sigtur.distrito di ON di.codigo_distrito = m.ubigeo JOIN sigtur.provincia p USING (codigo_provincia)
    JOIN sigtur.region r USING (codigo_region) ORDER BY etiqueta, m.ubigeo`,
  actores: `SELECT a.id_actor AS valor, a.nombre AS etiqueta, array_agg(g.grupo ORDER BY g.grupo) AS grupos,
    concat_ws(' · ', a.ambito, string_agg(g.grupo, ', ' ORDER BY g.grupo)) AS detalle
    FROM sigtur.catalogo_actor a JOIN sigtur.actor_grupo g USING (id_actor) GROUP BY a.id_actor ORDER BY a.nombre, a.ambito`,
  actividades: 'SELECT id_actividad AS valor, nombre AS etiqueta FROM sigtur.catalogo_actividad_producto ORDER BY nombre',
  meses: 'SELECT numero_mes AS valor, nombre AS etiqueta FROM sigtur.mes ORDER BY numero_mes',
  serviciosCentro: listaTexto('catalogo_servicio_centro_soporte', 'tipo_servicio'),
  componentes: 'SELECT componente AS valor, componente AS etiqueta, categoria AS detalle FROM sigtur.catalogo_componente_centro_soporte ORDER BY categoria, componente',
  visitantes: listaTexto('catalogo_visitante'), accesos: listaTexto('catalogo_tipo_acceso'), transportes: listaTexto('catalogo_transporte'),
  vias: listaTexto('catalogo_via_terrestre'), ingresos: listaTexto('catalogo_tipo_ingreso'), epocas: listaTexto('catalogo_epoca_visita'),
  gruposActividad: listaTexto('catalogo_grupo_actividad'),
  actividadesRecurso: 'SELECT nombre AS valor, nombre AS etiqueta, grupo AS detalle FROM sigtur.catalogo_actividad ORDER BY grupo, nombre',
  instalaciones: listaTexto('catalogo_instalacion'), serviciosRecurso: listaTexto('catalogo_servicio'),
  tiposServicio: 'SELECT nombre AS valor, nombre AS etiqueta, servicio AS detalle FROM sigtur.catalogo_tipo_servicio ORDER BY servicio, nombre',
  complementarios: listaTexto('catalogo_servicio_complementario'), infraRecurso: listaTexto('catalogo_infraestructura'),
  accesibilidad: listaTexto('catalogo_visitante_accesibilidad'), saneamiento: listaTexto('catalogo_campo_saneamiento'),
  responsables: listaTexto('catalogo_campo_responsable'),
  secciones: 'SELECT clave AS valor, titulo AS etiqueta FROM sigtur.catalogo_seccion ORDER BY titulo',
};

export const regionesDestino = idDestino =>
  `ARRAY(SELECT dr.codigo_region FROM sigtur.destino_region dr WHERE dr.id_destino = ${idDestino} ORDER BY dr.codigo_region)`;

function regionesDetalle(key, ficha) {
  if (key === 'regiones_destino') return 'ARRAY[x.codigo_region]';
  if (ficha.entidad === 'destinos' || key === 'conectividad') return regionesDestino('x.id_destino');
  const propietarios = {
    productos: ['producto_turistico', 'id_producto'],
    centros: ['centro_soporte', 'id_centro'],
    principales: ['atractivo_principal', 'id_recurso'],
  };
  const [tabla, id] = propietarios[ficha.entidad];
  return regionesDestino(`(SELECT p.id_destino FROM sigtur.${tabla} p WHERE p.${id} = x.${id})`);
}

// Cada consulta identifica el valor del catálogo, su posible clave compuesta y la región de uso.
function usoEnDestino(tabla, columna, padre) {
  const enlace = padre ? `JOIN sigtur.${padre[0]} p USING (${padre[1]})` : '';
  return `SELECT x.${columna} AS valor, dr.codigo_region FROM sigtur.${tabla} x ${enlace}
    JOIN sigtur.destino_region dr USING (id_destino)`;
}

function usoEnRecurso(tabla, columna, grupo) {
  const enlace = tabla === 'recursos' ? '' : 'JOIN sigtur.recursos r USING (id_recurso)';
  return `SELECT x.${columna} AS valor, ${grupo ? `x.${grupo} AS grupo,` : ''} left(codigo_distrito, 2) AS codigo_region
    FROM sigtur.${tabla} x ${enlace} WHERE codigo_distrito IS NOT NULL`;
}

const producto = ['producto_turistico', 'id_producto'];
const centro = ['centro_soporte', 'id_centro'];
const usosCatalogo = {
  vocaciones: usoEnDestino('destino_vocacion', 'id_vocacion'),
  macrorregiones: usoEnDestino('destino_turistico', 'macrorregion'),
  alcances: usoEnDestino('destino_turistico', 'alcance'),
  actores: usoEnDestino('destino_actor', 'id_actor'),
  actividades: usoEnDestino('producto_actividad', 'id_actividad', producto),
  meses: usoEnDestino('producto_temporada_mes', 'numero_mes', producto),
  serviciosCentro: usoEnDestino('centro_soporte_planta_turistica', 'tipo_servicio', centro),
  componentes: usoEnDestino('centro_soporte_infraestructura', 'componente', centro),
  categorias: usoEnRecurso('recursos', 'id_categoria'),
  tipos: usoEnRecurso('recursos', 'id_tipo'),
  subtipos: usoEnRecurso('recursos', 'id_subtipo'),
  jerarquias: usoEnRecurso('recursos', 'id_jerarquia'),
  visitantes: usoEnRecurso('recurso_visita', 'tipo_visitante'),
  accesos: usoEnRecurso('recurso_ruta_acceso', 'tipo_acceso'),
  transportes: usoEnRecurso('recurso_ruta_acceso', 'medio_transporte'),
  vias: usoEnRecurso('recurso_ruta_acceso', 'tipo_via'),
  ingresos: usoEnRecurso('recurso_ingreso', 'tipo_ingreso'),
  epocas: usoEnRecurso('recurso_epoca_visita', 'epoca'),
  gruposActividad: usoEnRecurso('recurso_actividad', 'grupo'),
  actividadesRecurso: usoEnRecurso('recurso_actividad', 'actividad', 'grupo'),
  instalaciones: usoEnRecurso('recurso_servicio', 'instalacion'),
  serviciosRecurso: usoEnRecurso('recurso_servicio', 'servicio'),
  tiposServicio: usoEnRecurso('recurso_servicio', 'tipo_servicio', 'servicio'),
  complementarios: usoEnRecurso('recurso_servicio_complementario', 'servicio'),
  infraRecurso: usoEnRecurso('recurso_infraestructura', 'infraestructura'),
  accesibilidad: usoEnRecurso('recurso_accesibilidad', 'visitante'),
  saneamiento: usoEnRecurso('recurso_saneamiento', 'campo'),
  responsables: usoEnRecurso('recurso_responsable', 'campo'),
  secciones: usoEnRecurso('recurso_seccion', 'seccion'),
};

function vistaCatalogo(key, consulta) {
  const compuesto = key === 'actividadesRecurso' || key === 'tiposServicio';
  const geografico = ['regiones', 'provincias', 'distritos', 'municipalidades'].includes(key);
  const enlace = geografico ? '' : `LEFT JOIN (
    SELECT valor, ${compuesto ? 'grupo,' : ''} array_agg(DISTINCT codigo_region ORDER BY codigo_region) AS regiones
    FROM (${usosCatalogo[key]}) usos GROUP BY valor${compuesto ? ', grupo' : ''}
  ) u ON u.valor = c.valor ${compuesto ? 'AND u.grupo = c.detalle' : ''}`;
  return `SELECT c.etiqueta AS nombre, c.valor, to_jsonb(c)->>'detalle' AS detalle,
    ${geografico ? 'ARRAY[left(c.valor, 2)]' : "coalesce(u.regiones, '{}'::text[])"} AS codigos_region,
    json_build_array(c.valor, to_jsonb(c)->>'detalle')::text AS fila FROM (${consulta}) c ${enlace}`;
}

export function fuentesDeAnexos(consultas) {
  const fuentes = {};
  for (const [key, ficha] of Object.entries(anexos)) {
    const claves = ficha.claves.map(k => `x.${k}::text`).join(', ');
    fuentes[key] = {
      tabla: ficha.tabla, catalogos: [...new Set(ficha.campos.map(c => c.catalogo).filter(Boolean))],
      consulta: `SELECT x.*, x.xmin::text AS version, ${regionesDetalle(key, ficha)} AS codigos_region,
        json_build_array(${claves})::text AS fila FROM sigtur.${ficha.tabla} x`, orden: 'fila',
    };
  }
  for (const key of Object.keys(nombresCatalogos)) {
    fuentes['catalogo_' + key] = {
      consulta: vistaCatalogo(key, consultas[key]),
      orden: 'nombre, detalle, valor',
    };
  }
  return fuentes;
}
