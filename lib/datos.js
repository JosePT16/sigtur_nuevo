import { conexion, ErrorDeDatos } from './db.js';
import { tablas, tiposCentro } from './tablas.js';
import { catalogosAnexo, fuentesDeAnexos, regionesDestino } from './fuentes-anexo.js';

const regionesDelDestino = `SELECT string_agg(r.nombre, ' / ' ORDER BY r.nombre) AS nombres,
  coalesce(array_agg(dr.codigo_region ORDER BY dr.codigo_region), '{}'::text[]) AS codigos,
  CASE WHEN count(*) = 1 THEN min(dr.codigo_region) END AS unica
  FROM sigtur.destino_region dr JOIN sigtur.region r USING (codigo_region)
  WHERE dr.id_destino = d.id_destino`;

const vocacionesDelDestino = `SELECT coalesce(array_agg(v.nombre ORDER BY v.nombre), '{}'::text[]) AS nombres,
  coalesce(array_agg(v.id_vocacion::text ORDER BY v.nombre), '{}'::text[]) AS ids
  FROM sigtur.destino_vocacion dv JOIN sigtur.vocacion_turistica v USING (id_vocacion)
  WHERE dv.id_destino = d.id_destino`;

const fuentes = {
  avance: { consulta: `
    SELECT v.entidad || '/' || v.id::text AS fila, v.entidad, v.nombre, v.validado,
      d.nombre AS destino, geo.nombres AS regiones, geo.codigos AS codigos_region
    FROM (
      SELECT 'destinos' AS entidad, id_destino AS id, id_destino, nombre, validado FROM sigtur.destino_turistico
      UNION ALL
      SELECT 'productos', id_producto, id_destino, nombre, validado FROM sigtur.producto_turistico
      UNION ALL
      SELECT 'centros', id_centro, id_destino, nombre, validado FROM sigtur.centro_soporte
      UNION ALL
      SELECT 'principales', ap.id_recurso, ap.id_destino, r.nombre, ap.validado
      FROM sigtur.atractivo_principal ap JOIN sigtur.recursos r USING (id_recurso)
    ) v
    LEFT JOIN sigtur.destino_turistico d ON d.id_destino = v.id_destino
    CROSS JOIN LATERAL (${regionesDelDestino}) geo` },
  regiones: { consulta: 'SELECT r.*, ARRAY[r.codigo_region] AS codigos_region FROM sigtur.region r' },
  destinos: { tabla: 'destino_turistico', catalogos: ['regiones', 'principales', 'macrorregiones', 'alcances', 'vocaciones'], consulta: `
    SELECT d.id_destino, d.nombre, d.alcance, d.macrorregion, d.ppv, d.validado,
      d.xmin::text AS version, geo.codigos AS codigos_region, coalesce(geo.unica, geo.nombres) AS codigo_region, soporte.*,
      coalesce(principal.nombres, '{}'::text[]) AS lista_principales, array_to_string(principal.nombres, ', ') AS id_principal,
      voc.ids AS ids_vocaciones, voc.nombres AS lista_vocaciones, array_to_string(voc.nombres, ', ') AS vocacion_turistica,
      coalesce(productos.nombres, '{}'::text[]) AS lista_productos, array_to_string(productos.nombres, ', ') AS productos,
      coalesce(secundarios.nombres, '{}'::text[]) AS lista_recursos_secundarios, array_to_string(secundarios.nombres, ', ') AS recursos_secundarios
    FROM sigtur.destino_turistico d
    CROSS JOIN LATERAL (${vocacionesDelDestino}) voc
    LEFT JOIN LATERAL (SELECT array_agg(a.nombre ORDER BY a.nombre, a.id_recurso) AS nombres
      FROM sigtur.recursos a WHERE a.id_destino = d.id_destino AND NOT EXISTS
        (SELECT FROM sigtur.atractivo_principal ap WHERE ap.id_recurso = a.id_recurso)) secundarios ON true
    LEFT JOIN LATERAL (SELECT array_agg(p.nombre ORDER BY p.nombre, p.id_producto) AS nombres
      FROM sigtur.producto_turistico p WHERE p.id_destino = d.id_destino) productos ON true
    LEFT JOIN LATERAL (${regionesDelDestino}) geo ON true
    LEFT JOIN LATERAL (SELECT array_agg(r.nombre ORDER BY r.nombre, r.id_recurso) AS nombres
      FROM sigtur.atractivo_principal ap JOIN sigtur.recursos r USING (id_recurso)
      WHERE ap.id_destino = d.id_destino) principal ON true
    LEFT JOIN LATERAL (
      SELECT string_agg(c.nombre || ' (' || c.tipo_centro || ')', ', ' ORDER BY c.tipo_centro, c.nombre) AS centros,
        string_agg(c.nombre, ', ' ORDER BY c.nombre) FILTER (WHERE c.tipo_centro = 'principal') AS centro_principal,
        string_agg(c.nombre, ', ' ORDER BY c.nombre) FILTER (WHERE c.tipo_centro = 'secundario') AS centro_secundario
      FROM sigtur.centro_soporte c WHERE c.id_destino = d.id_destino
    ) soporte ON true` },
  productos: { tabla: 'producto_turistico', catalogos: ['destinos', 'actividades', 'meses'],
    consulta: `SELECT p.*, p.xmin::text AS version, geo.codigos AS codigos_region, geo.nombres AS regiones,
      coalesce(r.nombres, '{}'::text[]) AS lista_recursos, array_to_string(r.nombres, ', ') AS recursos,
      a.ids_actividades, a.actividades, t.meses_visita, t.temporada
      FROM sigtur.producto_turistico p JOIN sigtur.destino_turistico d USING (id_destino)
      LEFT JOIN LATERAL (${regionesDelDestino}) geo ON true
      CROSS JOIN LATERAL (SELECT coalesce(array_agg(pa.id_actividad::text), '{}'::text[]) AS ids_actividades,
        string_agg(c.nombre, ', ' ORDER BY c.nombre) AS actividades
        FROM sigtur.producto_actividad pa JOIN sigtur.catalogo_actividad_producto c USING (id_actividad)
        WHERE pa.id_producto = p.id_producto) a
      CROSS JOIN LATERAL (SELECT array_agg(v.temporada_visita ORDER BY m.numero_mes) AS meses_visita,
        coalesce(string_agg(CASE WHEN v.temporada_visita = 1 THEN m.nombre
          WHEN v.temporada_visita IS NULL THEN m.nombre || ' (sin dato)' END, ', ' ORDER BY m.numero_mes),
          'Sin meses de visita') AS temporada
        FROM sigtur.mes m LEFT JOIN sigtur.producto_temporada_mes v
          ON v.numero_mes = m.numero_mes AND v.id_producto = p.id_producto) t
      LEFT JOIN LATERAL (SELECT array_agg(a.nombre ORDER BY a.nombre, a.id_recurso) AS nombres
        FROM sigtur.recursos a WHERE a.id_producto = p.id_producto) r ON true` },
  recursos: { tabla: 'recursos',
    catalogos: ['destinos', 'productos', 'distritos', 'categorias', 'tipos', 'subtipos', 'jerarquias'],
    consulta: `SELECT r.id_recurso, r.xmin::text AS version, r.nombre, r.codigo_distrito, r.id_destino, r.id_producto,
      array_remove(ARRAY[left(r.codigo_distrito, 2)], NULL) AS codigos_region,
      r.id_categoria, r.id_tipo, r.id_subtipo, r.id_jerarquia, r.fecha_actualizacion, r.latitud, r.longitud,
      p.id_recurso IS NOT NULL AS es_principal FROM sigtur.recursos r LEFT JOIN sigtur.atractivo_principal p USING (id_recurso)` },
  centros: { tabla: 'centro_soporte', catalogos: ['destinos'], consulta: `SELECT c.*, c.xmin::text AS version,
    (SELECT count(p.cantidad) FROM sigtur.centro_soporte_planta_turistica p WHERE p.id_centro=c.id_centro) || ' con cantidad' AS planta,
    (SELECT count(i.descripcion_original) FROM sigtur.centro_soporte_infraestructura i WHERE i.id_centro=c.id_centro) || ' con descripción' AS infraestructura,
    ${regionesDestino('c.id_destino')} AS codigos_region FROM sigtur.centro_soporte c` },
  principales: { tabla: 'atractivo_principal', catalogos: ['destinos', 'principales'], consulta: `
    SELECT ap.*, ap.xmin::text AS version, ${regionesDestino('ap.id_destino')} AS codigos_region,
      (SELECT count(*) || CASE WHEN count(*)=1 THEN ' tramo' ELSE ' tramos' END FROM sigtur.atractivo_principal_conectividad t
        WHERE t.id_recurso=ap.id_recurso) AS conectividad,
      (SELECT count(*) || CASE WHEN count(*)=1 THEN ' medición' ELSE ' mediciones' END FROM sigtur.atractivo_principal_flujo f
        WHERE f.id_recurso=ap.id_recurso) AS flujo,
      a.nombre FROM sigtur.atractivo_principal ap JOIN sigtur.recursos a USING (id_recurso)` },
  destinos_productos: { consulta: `
    SELECT d.id_destino::text || '/' || coalesce(p.id_producto::text, '-') AS fila,
      d.nombre AS nombre, geo.codigos AS codigos_region, geo.nombres AS region, p.nombre AS producto,
      d.ppv, voc.nombres AS lista_vocaciones, array_to_string(voc.nombres, ', ') AS vocacion_turistica,
      (SELECT count(*) FROM sigtur.centro_soporte c WHERE c.id_destino = d.id_destino) AS centros,
      (SELECT count(*) FROM sigtur.atractivo_principal a WHERE a.id_destino = d.id_destino) AS principales,
      (SELECT count(*) FROM sigtur.destino_municipalidad m WHERE m.id_destino = d.id_destino) AS municipalidades,
      (SELECT count(*) FROM sigtur.destino_actor x WHERE x.id_destino = d.id_destino) AS actores
    FROM sigtur.destino_turistico d
    CROSS JOIN LATERAL (${vocacionesDelDestino}) voc
    LEFT JOIN LATERAL (${regionesDelDestino}) geo ON true
    LEFT JOIN sigtur.producto_turistico p ON p.id_destino = d.id_destino` },
  productos_recursos: { consulta: `
    SELECT p.id_producto::text || '/' || coalesce(a.id_recurso::text, '-') AS fila,
      p.nombre AS nombre, ${regionesDestino('p.id_destino')} AS codigos_region, d.nombre AS destino, a.nombre AS recurso,
      (SELECT count(*) FROM sigtur.producto_actividad pa WHERE pa.id_producto = p.id_producto) AS actividades,
      (SELECT count(t.temporada_visita) FROM sigtur.producto_temporada_mes t WHERE t.id_producto = p.id_producto) AS meses_revisados
    FROM sigtur.producto_turistico p
    JOIN sigtur.destino_turistico d ON d.id_destino = p.id_destino
    LEFT JOIN sigtur.recursos a ON a.id_producto = p.id_producto` },
};

const consultasCatalogos = {
  regiones: 'SELECT codigo_region AS valor, nombre AS etiqueta FROM sigtur.region ORDER BY nombre',
  destinos: `SELECT d.id_destino AS valor, d.nombre AS etiqueta, ${regionesDestino('d.id_destino')} AS codigos_region
    FROM sigtur.destino_turistico d ORDER BY d.nombre`,
  macrorregiones: 'SELECT nombre AS valor, nombre AS etiqueta FROM sigtur.catalogo_macrorregion ORDER BY nombre',
  alcances: 'SELECT nombre AS valor, nombre AS etiqueta FROM sigtur.catalogo_alcance ORDER BY nombre',
  productos: `SELECT p.id_producto AS valor, p.nombre AS etiqueta, p.id_destino AS padre, d.nombre AS detalle
    FROM sigtur.producto_turistico p JOIN sigtur.destino_turistico d USING (id_destino) ORDER BY p.nombre`,
  principales: `SELECT a.id_recurso AS valor, a.nombre AS etiqueta,
    concat_ws(' · ', di.nombre, p.nombre, 'ficha ' || a.id_recurso) AS detalle, a.id_destino AS padre,
    (ap.id_recurso IS NULL) AS disponible
    FROM sigtur.recursos a LEFT JOIN sigtur.atractivo_principal ap USING (id_recurso)
    LEFT JOIN sigtur.distrito di ON a.codigo_distrito = di.codigo_distrito
    LEFT JOIN sigtur.provincia p USING (codigo_provincia) ORDER BY a.nombre`,
  distritos: `SELECT d.codigo_distrito AS valor, d.nombre AS etiqueta, r.codigo_region AS padre,
    r.nombre || ' / ' || p.nombre || ' / ' || d.codigo_distrito AS detalle
    FROM sigtur.distrito d JOIN sigtur.provincia p USING (codigo_provincia)
    JOIN sigtur.region r USING (codigo_region) ORDER BY r.nombre, p.nombre, d.nombre`,
  categorias: 'SELECT id_categoria AS valor, nombre AS etiqueta FROM sigtur.categoria_recurso ORDER BY codigo',
  tipos: 'SELECT t.id_tipo AS valor, t.nombre AS etiqueta, t.id_categoria AS padre, c.nombre AS detalle FROM sigtur.tipo_recurso t JOIN sigtur.categoria_recurso c USING (id_categoria) ORDER BY t.nombre',
  subtipos: 'SELECT s.id_subtipo AS valor, s.nombre AS etiqueta, s.id_tipo AS padre, t.nombre AS detalle FROM sigtur.subtipo_recurso s JOIN sigtur.tipo_recurso t USING (id_tipo) ORDER BY s.nombre',
  jerarquias: 'SELECT id_jerarquia AS valor, nombre AS etiqueta FROM sigtur.jerarquia_recurso ORDER BY nombre',
  ...catalogosAnexo,
};
consultasCatalogos.todosProductos = consultasCatalogos.productos;
Object.assign(fuentes, fuentesDeAnexos(consultasCatalogos));

export function comprobarTabla(tabla) {
  if (typeof tabla !== 'string' || !Object.hasOwn(fuentes, tabla)) {
    throw new ErrorDeDatos('La tabla seleccionada no existe.', 404);
  }
}

export async function leerTabla(tabla) {
  comprobarTabla(tabla);
  const fuente = fuentes[tabla];
  const pool = conexion();
  const orden = fuente.orden || (tabla === 'destinos' ? 'd.nombre, d.id_destino' : `nombre, ${tablas[tabla].pk}`);
  const [resultado, ...catalogos] = await Promise.all([
    pool.query(`${fuente.consulta} ORDER BY ${orden}`),
    ...Array.from(new Set(['regiones', ...(fuente.catalogos || [])]), async (nombre) =>
      [nombre, (await pool.query(consultasCatalogos[nombre])).rows]),
  ]);
  return { filas: resultado.rows, catalogos: Object.fromEntries(catalogos) };
}

export async function leerDetalleCentro(tabla, id) {
  if (!['planta', 'infraestructura'].includes(tabla)) throw new ErrorDeDatos('Elige un detalle del centro de soporte.');
  if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id)) throw new ErrorDeDatos('Centro de soporte inválido.');
  const ficha = tablas[tabla];
  const [, elemento, ...campos] = ficha.campos;
  const { rows } = await conexion().query(`SELECT cat.valor AS clave, cat.etiqueta,
    to_jsonb(cat)->>'detalle' AS categoria, d.xmin::text AS version, ${campos.map(c => 'd.' + c.key).join(', ')}
    FROM sigtur.centro_soporte centro CROSS JOIN (${consultasCatalogos[elemento.catalogo]}) cat
    LEFT JOIN sigtur.${ficha.tabla} d ON d.id_centro=centro.id_centro AND d.${elemento.key}=cat.valor
    WHERE centro.id_centro=$1 ORDER BY categoria, cat.etiqueta`, [id]);
  return { filas: rows };
}

export async function leerDetallePrincipal(tabla, id) {
  if (!['conectividad', 'flujo'].includes(tabla)) throw new ErrorDeDatos('Elige un detalle del atractivo principal.');
  if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id)) throw new ErrorDeDatos('Atractivo principal inválido.');
  const tramos = tabla === 'conectividad';
  const orden = tramos ? 'x.id_centro, x.orden_tramo' : 'x.anio DESC, x.tipo_visitante, x.indicador, x.tipo_medicion, x.ambito';
  const pool = conexion();
  const [registros, centros] = await Promise.all([
    pool.query(`${fuentes[tabla].consulta} WHERE x.id_recurso=$1 ORDER BY ${orden}`, [id]),
    tramos ? pool.query(`SELECT c.id_centro AS valor, c.nombre AS etiqueta, c.tipo_centro AS detalle
      FROM sigtur.centro_soporte c JOIN sigtur.atractivo_principal a USING (id_destino)
      WHERE a.id_recurso=$1 ORDER BY c.tipo_centro, c.nombre, c.id_centro`, [id]) : null,
  ]);
  return { filas: registros.rows, centros: centros?.rows ?? [] };
}

function normalizar(valor, campo) {
  if (valor === null || (typeof valor === 'string' && !valor.trim())) {
    if (campo.obligatorio) throw new ErrorDeDatos(`Completa ${campo.label.toLowerCase()}.`);
    return null;
  }
  if (campo.tipo === 'booleano') {
    if (typeof valor !== 'boolean') throw new ErrorDeDatos(`${campo.label} debe ser Sí o No.`);
    return valor;
  }
  if (typeof valor !== 'string') throw new ErrorDeDatos(`Revisa ${campo.label.toLowerCase()}.`);
  const limpio = valor.trim();
  if (campo.valores) {
    if (!campo.valores.some(opcion => opcion.valor === limpio)) throw new ErrorDeDatos(`Elige un valor válido para ${campo.label.toLowerCase()}.`);
  } else if (campo.tipo === 'ubigeo_region' || campo.catalogo === 'regiones') {
    if (!/^\d{2}$/.test(limpio)) throw new ErrorDeDatos('El código de región debe tener dos dígitos.');
  } else if (campo.catalogo === 'distritos') {
    if (!/^\d{6}$/.test(limpio)) throw new ErrorDeDatos('Elige un distrito del catálogo de Ubigeo.');
  } else if ((campo.catalogo && !campo.catalogoTexto) || campo.tipo === 'entero') {
    if (!(campo.catalogo ? /^[1-9]\d*$/ : /^-?\d+$/).test(limpio)) {
      throw new ErrorDeDatos(campo.catalogo ? `Elige un valor válido para ${campo.label.toLowerCase()}.` : `${campo.label} debe ser un entero.`);
    }
    if (campo.min != null && (Number(limpio) < campo.min || (campo.max != null && Number(limpio) > campo.max))) {
      const rango = campo.max == null ? `de ${campo.min} en adelante` : `de ${campo.min} a ${campo.max}`;
      throw new ErrorDeDatos(`${campo.label} admite valores ${rango}.`);
    }
  } else if (campo.tipo === 'decimal') {
    if (!/^\d+(?:[.,]\d+)?$/.test(limpio)) throw new ErrorDeDatos(`Revisa ${campo.label.toLowerCase()}. Ingresa un número igual o mayor que cero.`);
    return limpio.replace(',', '.');
  } else if (campo.tipo === 'fecha' && !/^\d{4}-\d{2}-\d{2}$/.test(limpio)) {
    throw new ErrorDeDatos(`Revisa ${campo.label.toLowerCase()}.`);
  }
  return limpio;
}

function valoresEditables(tabla, entrada, nuevo) {
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) throw new ErrorDeDatos('Envía valores válidos.');
  const campos = tablas[tabla].campos.filter(c => !c.lectura || (nuevo ? c.crear : c.casillaValidacion));
  const vigentes = new Map(campos.map(c => [c.key, c]));
  if (tabla === 'destinos' && nuevo) {
    vigentes.set('centro_nombre', { label: 'Nombre del centro de soporte' });
    vigentes.set('centro_tipo', { label: 'Tipo de centro de soporte', valores: tiposCentro });
  }
  const editables = Object.fromEntries(Object.entries(entrada).map(([key, value]) => {
    const campo = vigentes.get(key);
    if (!campo) throw new ErrorDeDatos('El campo elegido es de solo lectura.');
    return [key, normalizar(value, campo)];
  }));
  if (nuevo) {
    for (const [key, campo] of vigentes) {
      if (campo.obligatorio && !Object.hasOwn(editables, key)) normalizar(null, campo);
    }
  }
  return editables;
}

async function insertarPrincipal(client, valores) {
  const { rowCount } = await client.query(`UPDATE sigtur.recursos SET id_destino = $2
    WHERE id_recurso = $1 AND (id_destino IS NULL OR id_destino = $2)`, [valores.id_recurso, valores.id_destino]);
  if (!rowCount) throw new ErrorDeDatos('Elige un recurso disponible para ese destino.');
  return insertar(client, 'atractivo_principal', 'id_recurso', valores);
}

async function insertarDestino(client, nombreTabla, pk, valores) {
  const { id_principal, codigo_region, centro_principal, centro_secundario, centro_nombre, centro_tipo, ...datos } = valores;
  const centros = [['principal', centro_principal], ['secundario', centro_secundario]].filter(([, nombre]) => nombre);
  if (centro_nombre || centro_tipo) {
    if (!centro_nombre || !centro_tipo) throw new ErrorDeDatos('Completa el nombre y tipo del centro de soporte.');
    centros.push([centro_tipo, centro_nombre]);
  }
  if (!centros.length) throw new ErrorDeDatos('Agrega al menos un centro de soporte principal o secundario.');
  const id = await insertar(client, nombreTabla, pk, datos);
  await client.query('INSERT INTO sigtur.destino_region (id_destino, codigo_region) VALUES ($1, $2)', [id, codigo_region]);
  if (id_principal) await insertarPrincipal(client, { id_recurso: id_principal, id_destino: id });
  for (const [tipo, nombre] of centros) {
    await client.query('INSERT INTO sigtur.centro_soporte (id_destino, nombre, tipo_centro) VALUES ($1, $2, $3)', [id, nombre, tipo]);
  }
  return id;
}

async function insertar(client, nombreTabla, pk, valores) {
  const campos = Object.keys(valores);
  const parametros = campos.map((_, i) => `$${i + 1}`);
  const { rows } = await client.query(`INSERT INTO sigtur.${nombreTabla} (${campos.join(', ')})
    VALUES (${parametros.join(', ')}) RETURNING ${pk}`, Object.values(valores));
  return rows[0][pk];
}

function claveDeFila(ficha, id) {
  if (!ficha.claves) {
    if (!/^[1-9]\d*$/.test(id)) throw new ErrorDeDatos('Identificador inválido.');
    return [id];
  }
  let partes;
  try { partes = JSON.parse(id); } catch { /* Se valida el formato a continuación. */ }
  if (!Array.isArray(partes) || partes.length !== ficha.claves.length || partes.some(v => typeof v !== 'string')) {
    throw new ErrorDeDatos('La clave de la observación no es válida.');
  }
  return partes;
}

async function asignarRecurso(client, fila, valores) {
  const destino = Object.hasOwn(valores, 'id_destino') ? valores.id_destino : fila.id_destino;
  const producto = Object.hasOwn(valores, 'id_producto') ? valores.id_producto : fila.id_producto;
  if (producto) {
    const valido = await client.query('SELECT 1 FROM sigtur.producto_turistico WHERE id_producto = $1 AND id_destino = $2 FOR KEY SHARE', [producto, destino]);
    if (!valido.rowCount) throw new ErrorDeDatos('Selecciona un producto del destino elegido o deja el producto sin asignar.');
  }
  if (destino !== fila.id_destino) {
    const principal = await client.query('SELECT 1 FROM sigtur.atractivo_principal WHERE id_recurso = $1 FOR UPDATE', [fila.id_recurso]);
    if (principal.rowCount) {
      if (!destino) throw new ErrorDeDatos('Este recurso es un atractivo principal. Revisa ese vínculo antes de quitarle el destino.');
      const tramos = await client.query('SELECT 1 FROM sigtur.atractivo_principal_conectividad WHERE id_recurso = $1 LIMIT 1', [fila.id_recurso]);
      if (tramos.rowCount) throw new ErrorDeDatos('El atractivo tiene tramos con centros del destino actual. Revisa su conectividad antes de cambiarlo de destino.');
      // Las dos claves foráneas deben coincidir al final de la misma sentencia.
      await client.query(`WITH movido AS (UPDATE sigtur.recursos SET id_destino=$2, id_producto=$3
        WHERE id_recurso=$1 RETURNING id_recurso, id_destino)
        UPDATE sigtur.atractivo_principal ap SET id_destino=m.id_destino FROM movido m WHERE ap.id_recurso=m.id_recurso`,
      [fila.id_recurso, destino, producto]);
      return;
    }
  }
  await client.query('UPDATE sigtur.recursos SET id_destino=$2, id_producto=$3 WHERE id_recurso=$1', [fila.id_recurso, destino, producto]);
}

async function destinoDeConectividad(client, valores, fila) {
  const recurso = valores.id_recurso ?? fila?.id_recurso;
  const centro = valores.id_centro ?? fila?.id_centro;
  const { rows } = await client.query(`SELECT a.id_destino FROM sigtur.atractivo_principal a
    JOIN sigtur.centro_soporte c USING (id_destino) WHERE a.id_recurso=$1 AND c.id_centro=$2 FOR KEY SHARE OF a,c`, [recurso, centro]);
  if (!rows.length) throw new ErrorDeDatos('El centro y el atractivo principal deben pertenecer al mismo destino.');
  valores.id_destino = rows[0].id_destino;
}

async function quitarVinculo(client, tabla, fuente, condicion, clave) {
  if (tabla === 'principales') {
    const dependientes = await client.query(`SELECT EXISTS(SELECT FROM sigtur.atractivo_principal_conectividad WHERE id_recurso=$1)
      OR EXISTS(SELECT FROM sigtur.atractivo_principal_flujo WHERE id_recurso=$1)
      OR EXISTS(SELECT FROM sigtur.principal_origen_region WHERE id_recurso=$1)
      OR EXISTS(SELECT FROM sigtur.principal_origen_pais WHERE id_recurso=$1) AS tiene`, clave);
    if (dependientes.rows[0].tiene) throw new ErrorDeDatos('El atractivo principal tiene detalles asociados. Revisa sus observaciones antes de quitar el vínculo.');
  }
  await client.query(`DELETE FROM sigtur.${fuente} WHERE ${condicion}`, clave);
}

const detallesDeLista = {
  vocaciones: tablas.vocaciones_destino,
  actividades: tablas.actividades_producto,
  temporada: tablas.temporada,
  planta: tablas.planta,
  infraestructura: tablas.infraestructura,
  conectividad: tablas.conectividad,
  flujo: tablas.flujo,
};

function validarCambiosLista(accion, cambios, id) {
  if (!Array.isArray(cambios) || !cambios.length) throw new ErrorDeDatos('La lista no tiene cambios.');
  const claves = new Set();
  const ficha = detallesDeLista[accion];
  if (ficha.entidad === 'principales') {
    return cambios.map(cambio => {
      const { clave, version, campos, quitar = false } = cambio || {};
      const nueva = clave === null;
      if ((nueva ? version !== null || quitar : typeof clave !== 'string' || typeof version !== 'string' || !/^\d+$/.test(version)) ||
          typeof quitar !== 'boolean') throw new ErrorDeDatos('Revisa la identificación del registro.');
      const partes = nueva ? null : claveDeFila(ficha, clave);
      if (partes && (partes[0] !== id || claves.has(JSON.stringify(partes)))) {
        throw new ErrorDeDatos('La fila está repetida o pertenece a otro atractivo.');
      }
      if (partes) claves.add(JSON.stringify(partes));
      if (!campos || typeof campos !== 'object' || Array.isArray(campos) || Object.hasOwn(campos, 'id_recurso') ||
          (quitar ? Object.keys(campos).length !== 0 : Object.keys(campos).length === 0)) {
        throw new ErrorDeDatos('Revisa los campos de la observación.');
      }
      const valores = valoresEditables(accion, nueva ? { ...campos, id_recurso: id } : campos, nueva);
      return { partes, version, quitar, valores };
    });
  }
  if (ficha.entidad === 'centros') {
    return cambios.map(cambio => {
      const { clave, version, campos } = cambio || {};
      if (typeof clave !== 'string' || !clave.trim() || claves.has(clave) ||
          !(version === null || (typeof version === 'string' && /^\d+$/.test(version)))) {
        throw new ErrorDeDatos('Revisa las filas seleccionadas del centro.');
      }
      claves.add(clave);
      const valores = valoresEditables(accion, campos, false);
      if (!Object.keys(valores).length || ficha.claves.some(k => Object.hasOwn(valores, k))) {
        throw new ErrorDeDatos('Solo puedes modificar los datos del servicio o componente.');
      }
      if (version === null && Object.values(valores).every(v => v === null)) throw new ErrorDeDatos('Completa un dato antes de agregar la observación.');
      return { clave, version, valores };
    });
  }
  const mensual = accion === 'temporada';
  const formato = mensual ? /^(?:[1-9]|1[0-2])$/ : /^[1-9]\d{0,18}$/;
  const permitidos = mensual ? [1, 0, null] : [true, false];
  for (const cambio of cambios) {
    const { clave, anterior, valor } = cambio || {};
    if (typeof clave !== 'string' || !formato.test(clave) || claves.has(clave) ||
        !permitidos.includes(anterior) || !permitidos.includes(valor) || anterior === valor) {
      throw new ErrorDeDatos('Revisa los valores seleccionados en la lista.');
    }
    claves.add(clave);
  }
  return cambios;
}

async function guardarFilasCentro(client, id, ficha, cambios) {
  const [, elemento] = ficha.claves;
  for (const { clave, version, valores } of cambios) {
    const campos = Object.keys(valores);
    const parametros = [id, clave, ...Object.values(valores)];
    const posiciones = campos.map((_, i) => '$' + (i + 3));
    let sql;
    if (version === null) {
      sql = `INSERT INTO sigtur.${ficha.tabla} (id_centro, ${elemento}, ${campos.join(', ')})
        VALUES ($1, $2, ${posiciones.join(', ')}) ON CONFLICT (id_centro, ${elemento}) DO NOTHING`;
    } else {
      const asignaciones = campos.map((c, i) => `${c}=${posiciones[i]}`);
      parametros.push(version);
      sql = `UPDATE sigtur.${ficha.tabla} SET ${asignaciones.join(', ')}
        WHERE id_centro=$1 AND ${elemento}=$2 AND xmin::text=$${parametros.length}`;
    }
    const { rowCount } = await client.query(sql, parametros);
    if (!rowCount) throw new ErrorDeDatos(`Cambió la fila «${clave}». Cierra y vuelve a abrir el detalle para revisarla.`, 409);
  }
}

async function guardarObservacionesPrincipal(client, ficha, cambios) {
  const condicion = ficha.claves.map((k, i) => `${k}=$${i + 1}`).join(' AND ') + ` AND xmin::text=$${ficha.claves.length + 1}`;
  const pendientes = [];
  for (const { partes, version, quitar, valores } of cambios) {
    if (!partes) { pendientes.push(valores); continue; }
    const parametros = [...partes, version];
    // Liberar primero las claves que cambian permite intercambiar el orden de dos tramos en un solo guardado.
    const cambiaClave = ficha.claves.some((k, i) => Object.hasOwn(valores, k) && valores[k] !== partes[i]);
    let resultado;
    if (quitar || cambiaClave) {
      resultado = await client.query(`DELETE FROM sigtur.${ficha.tabla} WHERE ${condicion} RETURNING *`, parametros);
      if (!quitar && resultado.rowCount) pendientes.push({ ...resultado.rows[0], ...valores });
    } else {
      const asignaciones = Object.keys(valores).map((k, i) => `${k}=$${parametros.length + i + 1}`);
      resultado = await client.query(`UPDATE sigtur.${ficha.tabla} SET ${asignaciones.join(', ')} WHERE ${condicion}`,
        [...parametros, ...Object.values(valores)]);
    }
    if (!resultado.rowCount) throw new ErrorDeDatos('Otra edición cambió esta observación. Cierra y vuelve a abrir el detalle.', 409);
  }
  for (const valores of pendientes) {
    if (ficha === tablas.conectividad) await destinoDeConectividad(client, valores);
    await insertar(client, ficha.tabla, 'id_recurso', valores);
  }
}

async function guardarLista(client, id, detalle, cambios) {
  const [padre, elemento] = detalle.claves;
  const tablaPadre = fuentes[detalle.entidad].tabla;
  const registro = await client.query(`SELECT 1 FROM sigtur.${tablaPadre} WHERE ${padre} = $1 FOR UPDATE`, [id]);
  if (!registro.rowCount) throw new ErrorDeDatos('El registro ya no está disponible. Actualiza la tabla.', 409);
  if (detalle.entidad === 'principales') return guardarObservacionesPrincipal(client, detalle, cambios);
  if (detalle.entidad === 'centros') return guardarFilasCentro(client, id, detalle, cambios);
  if (detalle !== detallesDeLista.temporada) {
    const quitar = cambios.filter(c => !c.valor).map(c => c.clave);
    const agregar = cambios.filter(c => c.valor).map(c => c.clave);
    if (quitar.length) await client.query(`DELETE FROM sigtur.${detalle.tabla}
      WHERE ${padre} = $1 AND ${elemento} = ANY($2::bigint[])`, [id, quitar]);
    if (agregar.length) await client.query(`INSERT INTO sigtur.${detalle.tabla} (${padre}, ${elemento})
      SELECT $1, unnest($2::bigint[]) ON CONFLICT DO NOTHING`, [id, agregar]);
    return;
  }
  const meses = cambios.map(c => c.clave);
  const { rows } = await client.query(`SELECT numero_mes, temporada_visita FROM sigtur.producto_temporada_mes
    WHERE id_producto = $1 AND numero_mes = ANY($2::smallint[]) FOR UPDATE`, [id, meses]);
  const actuales = new Map(rows.map(m => [String(m.numero_mes), m.temporada_visita]));
  for (const { clave, anterior, valor } of cambios) {
    const actual = actuales.get(clave) ?? null;
    if (actual !== anterior && actual !== valor) {
      throw new ErrorDeDatos('Otra edición cambió la temporada. Actualiza la tabla y revisa los meses.', 409);
    }
  }
  await client.query(`INSERT INTO sigtur.producto_temporada_mes AS t (id_producto, numero_mes, temporada_visita)
    SELECT $1, m.numero, m.visita FROM unnest($2::smallint[], $3::smallint[]) AS m(numero, visita)
    ON CONFLICT (id_producto, numero_mes) DO UPDATE SET temporada_visita = excluded.temporada_visita
    WHERE t.temporada_visita IS DISTINCT FROM excluded.temporada_visita`, [id, meses, cambios.map(c => c.valor)]);
}

export async function guardarFila({ tabla, id, cambios, anterior, version, accion = 'guardar' }) {
  comprobarTabla(tabla);
  const ficha = tablas[tabla];
  const fuente = fuentes[tabla].tabla;
  if (!fuente) throw new ErrorDeDatos('Esta tabla es de solo lectura.', 405);
  const nuevo = id == null;
  const quitar = accion === 'quitar';
  const detalle = typeof accion === 'string' && Object.hasOwn(detallesDeLista, accion) ? detallesDeLista[accion] : null;
  const editarLista = !nuevo && detalle?.entidad === tabla;
  if (accion !== 'guardar' && !quitar && !editarLista) throw new ErrorDeDatos('Acción desconocida.');
  if (quitar && (!ficha.desvincular || nuevo || !version)) throw new ErrorDeDatos('Esta operación no está disponible.', 405);
  if (nuevo && ficha.alta === false) throw new ErrorDeDatos('Esta tabla no admite altas.', 405);
  const valores = quitar || editarLista ? {} : valoresEditables(tabla, cambios, nuevo);
  const cambiosLista = editarLista ? validarCambiosLista(accion, cambios, id) : null;
  if (!editarLista && !quitar && !Object.keys(valores).length) throw new ErrorDeDatos('La fila no tiene cambios.');
  const claves = ficha.claves || [ficha.pk];
  const clave = nuevo ? [] : claveDeFila(ficha, id);
  const condicion = claves.map((k, i) => `${k} = $${i + 1}`).join(' AND ');
  const client = await conexion().connect();
  try {
    await client.query('BEGIN');
    if (editarLista) {
      await guardarLista(client, id, detalle, cambiosLista);
    } else if (nuevo) {
      if (tabla === 'conectividad') await destinoDeConectividad(client, valores);
      if (tabla === 'destinos') id = await insertarDestino(client, fuente, ficha.pk, valores);
      else if (tabla === 'principales') id = await insertarPrincipal(client, valores);
      else {
        id = await insertar(client, fuente, claves[0], valores);
        if (ficha.claves) id = JSON.stringify(claves.map(k => String(valores[k])));
        if (tabla === 'productos') await client.query('INSERT INTO sigtur.producto_temporada_mes (id_producto, numero_mes) SELECT $1, numero_mes FROM sigtur.mes', [id]);
      }
    } else {
      const { rows } = await client.query(`SELECT *, xmin::text AS version FROM sigtur.${fuente} WHERE ${condicion} FOR UPDATE`, clave);
      const fila = rows[0];
      if (!fila) throw new ErrorDeDatos('La observación ya no está disponible. Actualiza la tabla.', 409);
      const campos = Object.keys(valores);
      if ((version !== undefined && version !== fila.version) ||
          (anterior !== undefined && campos.length === 1 && fila[campos[0]] !== anterior)) {
        throw new ErrorDeDatos('Otra edición cambió esta observación. Actualiza la tabla para revisar la versión guardada.', 409);
      }
      if (quitar) await quitarVinculo(client, tabla, fuente, condicion, clave);
      else if (tabla === 'recursos') await asignarRecurso(client, fila, valores);
      else if (tabla === 'principales' && Object.hasOwn(valores, 'id_destino') && valores.id_destino !== fila.id_destino) {
        const recurso = await client.query('SELECT * FROM sigtur.recursos WHERE id_recurso=$1 FOR UPDATE', clave);
        await asignarRecurso(client, recurso.rows[0], { id_destino: valores.id_destino });
        delete valores.id_destino;
      }
      if (!quitar && tabla !== 'recursos' && Object.keys(valores).length) {
        if (tabla === 'conectividad') await destinoDeConectividad(client, valores, fila);
        const asignaciones = Object.keys(valores).map((k, i) => `${k} = $${clave.length + i + 1}`);
        await client.query(`UPDATE sigtur.${fuente} SET ${asignaciones.join(', ')} WHERE ${condicion}`, [...clave, ...Object.values(valores)]);
      }
    }
    await client.query('COMMIT');
    return id;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
