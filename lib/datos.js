import { conexion, ErrorDeDatos } from './db.js';
import { tablas, tiposCentro } from './tablas.js';
import { catalogosAnexo, fuentesDeAnexos, regionesDestino } from './fuentes-anexo.js';

const regionesDelDestino = `SELECT string_agg(r.nombre, ' / ' ORDER BY r.nombre) AS nombres,
  coalesce(array_agg(dr.codigo_region ORDER BY dr.codigo_region), '{}'::text[]) AS codigos,
  CASE WHEN count(*) = 1 THEN min(dr.codigo_region) END AS unica
  FROM sigtur.destino_region dr JOIN sigtur.region r USING (codigo_region)
  WHERE dr.id_destino = d.id_destino`;

const fuentes = {
  regiones: { consulta: 'SELECT r.*, ARRAY[r.codigo_region] AS codigos_region FROM sigtur.region r' },
  destinos: { tabla: 'destino_turistico', catalogos: ['regiones', 'principales', 'macrorregiones', 'alcances'], consulta: `
    SELECT d.*, d.xmin::text AS version, geo.codigos AS codigos_region, coalesce(geo.unica, geo.nombres) AS codigo_region, principal.nombres AS id_principal, soporte.*, (
      SELECT string_agg(p.nombre, ', ' ORDER BY p.nombre)
      FROM sigtur.producto_turistico p WHERE p.id_destino = d.id_destino
    ) AS productos, (
      SELECT string_agg(a.nombre, ', ' ORDER BY a.nombre)
      FROM sigtur.recursos a
      WHERE a.id_destino = d.id_destino AND NOT EXISTS
        (SELECT FROM sigtur.atractivo_principal ap WHERE ap.id_recurso = a.id_recurso)
    ) AS recursos_secundarios
    FROM sigtur.destino_turistico d
    LEFT JOIN LATERAL (${regionesDelDestino}) geo ON true
    LEFT JOIN LATERAL (SELECT string_agg(r.nombre, ', ' ORDER BY r.nombre) AS nombres
      FROM sigtur.atractivo_principal ap JOIN sigtur.recursos r USING (id_recurso)
      WHERE ap.id_destino = d.id_destino) principal ON true
    LEFT JOIN LATERAL (
      SELECT string_agg(c.nombre || ' (' || c.tipo_centro || ')', ', ' ORDER BY c.tipo_centro, c.nombre) AS centros,
        string_agg(c.nombre, ', ' ORDER BY c.nombre) FILTER (WHERE c.tipo_centro = 'principal') AS centro_principal,
        string_agg(c.nombre, ', ' ORDER BY c.nombre) FILTER (WHERE c.tipo_centro = 'secundario') AS centro_secundario
      FROM sigtur.centro_soporte c WHERE c.id_destino = d.id_destino
    ) soporte ON true` },
  productos: { tabla: 'producto_turistico', catalogos: ['destinos'],
    consulta: `SELECT p.*, p.xmin::text AS version, geo.codigos AS codigos_region, geo.nombres AS regiones FROM sigtur.producto_turistico p
      JOIN sigtur.destino_turistico d USING (id_destino) LEFT JOIN LATERAL (${regionesDelDestino}) geo ON true` },
  recursos: { tabla: 'recursos',
    catalogos: ['destinos', 'productos', 'distritos', 'categorias', 'tipos', 'subtipos', 'jerarquias'],
    consulta: `SELECT r.id_recurso, r.xmin::text AS version, r.nombre, r.codigo_distrito, r.id_destino, r.id_producto,
      array_remove(ARRAY[left(r.codigo_distrito, 2)], NULL) AS codigos_region,
      r.id_categoria, r.id_tipo, r.id_subtipo, r.id_jerarquia, r.fecha_actualizacion, r.latitud, r.longitud,
      p.id_recurso IS NOT NULL AS es_principal FROM sigtur.recursos r LEFT JOIN sigtur.atractivo_principal p USING (id_recurso)` },
  centros: { tabla: 'centro_soporte', catalogos: ['destinos'], consulta: `SELECT c.*, c.xmin::text AS version,
    ${regionesDestino('c.id_destino')} AS codigos_region FROM sigtur.centro_soporte c` },
  principales: { tabla: 'atractivo_principal', catalogos: ['destinos', 'principales'], consulta: `
    SELECT ap.*, ap.xmin::text AS version, ${regionesDestino('ap.id_destino')} AS codigos_region,
      a.nombre FROM sigtur.atractivo_principal ap JOIN sigtur.recursos a USING (id_recurso)` },
  destinos_productos: { consulta: `
    SELECT d.id_destino::text || '/' || coalesce(p.id_producto::text, '-') AS fila,
      d.nombre AS nombre, geo.codigos AS codigos_region, geo.nombres AS region, p.nombre AS producto,
      d.ppv, d.vocacion_turistica,
      (SELECT count(*) FROM sigtur.centro_soporte c WHERE c.id_destino = d.id_destino) AS centros,
      (SELECT count(*) FROM sigtur.atractivo_principal a WHERE a.id_destino = d.id_destino) AS principales,
      (SELECT count(*) FROM sigtur.destino_municipalidad m WHERE m.id_destino = d.id_destino) AS municipalidades,
      (SELECT count(*) FROM sigtur.destino_actor x WHERE x.id_destino = d.id_destino) AS actores
    FROM sigtur.destino_turistico d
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
  destinos: 'SELECT id_destino AS valor, nombre AS etiqueta FROM sigtur.destino_turistico ORDER BY nombre',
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
  const campos = tablas[tabla].campos.filter(c => !c.lectura || (nuevo && c.crear));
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

export async function guardarFila({ tabla, id, cambios, anterior, version, accion = 'guardar' }) {
  comprobarTabla(tabla);
  const ficha = tablas[tabla];
  const fuente = fuentes[tabla].tabla;
  if (!fuente) throw new ErrorDeDatos('Esta tabla es de solo lectura.', 405);
  const nuevo = id == null;
  const quitar = accion === 'quitar';
  if (accion !== 'guardar' && !quitar) throw new ErrorDeDatos('Acción desconocida.');
  if (quitar && (!ficha.desvincular || nuevo || !version)) throw new ErrorDeDatos('Esta operación no está disponible.', 405);
  if (nuevo && ficha.alta === false) throw new ErrorDeDatos('Esta tabla no admite altas.', 405);
  const valores = quitar ? {} : valoresEditables(tabla, cambios, nuevo);
  if (!quitar && !Object.keys(valores).length) throw new ErrorDeDatos('La fila no tiene cambios.');
  const claves = ficha.claves || [ficha.pk];
  const clave = nuevo ? [] : claveDeFila(ficha, id);
  const condicion = claves.map((k, i) => `${k} = $${i + 1}`).join(' AND ');
  const client = await conexion().connect();
  try {
    await client.query('BEGIN');
    if (nuevo) {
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
