import { conexion, ErrorDeDatos } from './db';
import { tablas, tiposCentro } from './tablas';

const fuentes = {
  regiones: { tabla: 'region', consulta: 'SELECT * FROM sigtur.region' },
  destinos: { tabla: 'destino_turistico', catalogos: ['regiones', 'principales'], consulta: `
    SELECT d.*, ap.id_atractivo AS id_principal, soporte.*, (
      SELECT string_agg(p.nombre, ', ' ORDER BY p.nombre)
      FROM sigtur.producto_turistico p WHERE p.id_destino = d.id_destino
    ) AS productos, (
      SELECT string_agg(a.nombre, ', ' ORDER BY a.nombre)
      FROM sigtur.atractivo a JOIN sigtur.producto_turistico p USING (id_producto)
      WHERE p.id_destino = d.id_destino AND a.id_atractivo IS DISTINCT FROM ap.id_atractivo
    ) AS atractivos_secundarios
    FROM sigtur.destino_turistico d
    LEFT JOIN sigtur.atractivo_principal ap ON ap.id_destino = d.id_destino
    LEFT JOIN LATERAL (
      SELECT string_agg(c.nombre || ' (' || c.tipo_centro || ')', ', ' ORDER BY c.tipo_centro, c.nombre) AS centros,
        string_agg(c.nombre, ', ' ORDER BY c.nombre) FILTER (WHERE c.tipo_centro = 'principal') AS centro_principal,
        string_agg(c.nombre, ', ' ORDER BY c.nombre) FILTER (WHERE c.tipo_centro = 'secundario') AS centro_secundario
      FROM sigtur.centro_soporte c WHERE c.id_destino = d.id_destino
    ) soporte ON true` },
  productos: { tabla: 'producto_turistico', catalogos: ['destinos', 'regiones'],
    consulta: 'SELECT * FROM sigtur.producto_turistico_detalle' },
  atractivos: { tabla: 'atractivo',
    catalogos: ['destinos', 'productos', 'distritos', 'categorias', 'tipos', 'subtipos', 'jerarquias', 'visitantes'],
    consulta: 'SELECT * FROM sigtur.atractivo_detalle' },
  centros: { tabla: 'centro_soporte', catalogos: ['destinos'], consulta: 'SELECT * FROM sigtur.centro_soporte' },
  principales: { tabla: 'atractivo_principal', catalogos: ['destinos'], consulta: `
    SELECT ap.*, a.nombre FROM sigtur.atractivo_principal ap JOIN sigtur.atractivo a USING (id_atractivo)` },
  destinos_productos: { consulta: `
    SELECT d.id_destino::text || '/' || coalesce(p.id_producto::text, '-') AS fila,
      d.nombre AS nombre, r.nombre AS region, p.nombre AS producto
    FROM sigtur.destino_turistico d
    JOIN sigtur.region r ON r.codigo_region = d.codigo_region
    LEFT JOIN sigtur.producto_turistico p ON p.id_destino = d.id_destino` },
  productos_atractivos: { consulta: `
    SELECT p.id_producto::text || '/' || coalesce(a.id_atractivo::text, '-') AS fila,
      p.nombre AS nombre, d.nombre AS destino, a.nombre AS atractivo
    FROM sigtur.producto_turistico p
    JOIN sigtur.destino_turistico d ON d.id_destino = p.id_destino
    LEFT JOIN sigtur.atractivo a ON a.id_producto = p.id_producto` },
};

const consultasCatalogos = {
  regiones: 'SELECT codigo_region AS valor, nombre AS etiqueta FROM sigtur.region ORDER BY nombre',
  destinos: 'SELECT id_destino AS valor, nombre AS etiqueta, codigo_region AS padre FROM sigtur.destino_turistico ORDER BY nombre',
  productos: `SELECT p.id_producto AS valor, p.nombre AS etiqueta, p.id_destino AS padre, d.nombre AS detalle
    FROM sigtur.producto_turistico p JOIN sigtur.destino_turistico d USING (id_destino) ORDER BY p.nombre`,
  principales: `SELECT a.id_atractivo AS valor, a.nombre AS etiqueta, a.codigo_distrito AS detalle,
    (a.id_producto IS NULL AND ap.id_atractivo IS NULL) AS disponible
    FROM sigtur.atractivo a LEFT JOIN sigtur.atractivo_principal ap USING (id_atractivo) ORDER BY a.nombre`,
  distritos: `SELECT d.codigo_distrito AS valor, d.nombre AS etiqueta, r.codigo_region AS padre,
    r.nombre || ' / ' || p.nombre || ' / ' || d.codigo_distrito AS detalle
    FROM sigtur.distrito d JOIN sigtur.provincia p USING (codigo_provincia)
    JOIN sigtur.region r USING (codigo_region) ORDER BY r.nombre, p.nombre, d.nombre`,
  categorias: 'SELECT id_categoria AS valor, nombre AS etiqueta FROM sigtur.categoria_atractivo ORDER BY codigo NULLS LAST, nombre',
  tipos: 'SELECT id_tipo AS valor, nombre AS etiqueta, id_categoria AS padre FROM sigtur.tipo_atractivo ORDER BY nombre',
  subtipos: 'SELECT id_subtipo AS valor, nombre AS etiqueta, id_tipo AS padre FROM sigtur.subtipo_atractivo ORDER BY nombre',
  jerarquias: 'SELECT id_jerarquia AS valor, coalesce(nivel::text, estado) AS etiqueta FROM sigtur.jerarquia_atractivo ORDER BY nivel NULLS LAST, estado',
  visitantes: 'SELECT id_tipo_visitante AS valor, nombre AS etiqueta FROM sigtur.tipo_visitante ORDER BY nombre',
};

export function comprobarTabla(tabla) {
  if (typeof tabla !== 'string' || !Object.hasOwn(fuentes, tabla)) {
    throw new ErrorDeDatos('La tabla seleccionada no existe.', 404);
  }
}

export async function leerTabla(tabla) {
  comprobarTabla(tabla);
  const fuente = fuentes[tabla];
  const pool = conexion();
  const orden = tabla === 'destinos' ? 'd.nombre, d.id_destino' : `nombre, ${tablas[tabla].pk}`;
  const [resultado, ...catalogos] = await Promise.all([
    pool.query(`${fuente.consulta} ORDER BY ${orden}`),
    ...(fuente.catalogos || []).map(async (nombre) => [nombre, (await pool.query(consultasCatalogos[nombre])).rows]),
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
  } else if (campo.catalogo || campo.tipo === 'entero') {
    if (!(campo.catalogo ? /^[1-9]\d*$/ : /^-?\d+$/).test(limpio)) {
      throw new ErrorDeDatos(campo.catalogo ? `Elige un valor válido para ${campo.label.toLowerCase()}.` : `${campo.label} debe ser un entero.`);
    }
    if (campo.min != null && (Number(limpio) < campo.min || (campo.max != null && Number(limpio) > campo.max))) {
      const rango = campo.max == null ? `de ${campo.min} en adelante` : `de ${campo.min} a ${campo.max}`;
      throw new ErrorDeDatos(`${campo.label} admite valores ${rango}.`);
    }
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

async function sincronizarClasificacion(client, valores, anterior) {
  const cambioCategoria = Object.hasOwn(valores, 'id_categoria') && anterior.id_categoria !== valores.id_categoria;
  if (cambioCategoria && !Object.hasOwn(valores, 'id_tipo')) valores.id_tipo = null;
  const cambioTipo = Object.hasOwn(valores, 'id_tipo') && anterior.id_tipo !== valores.id_tipo;
  if ((cambioTipo || cambioCategoria) && !Object.hasOwn(valores, 'id_subtipo')) valores.id_subtipo = null;
  for (const [key, catalogo, pk] of [['tipo', 'tipo_atractivo', 'id_tipo'], ['subtipo', 'subtipo_atractivo', 'id_subtipo']]) {
    if (!Object.hasOwn(valores, pk)) continue;
    const valor = valores[pk];
    if (valor === null) {
      valores[key] = null;
      continue;
    }
    const { rows } = await client.query(`SELECT nombre FROM sigtur.${catalogo} WHERE ${pk} = $1`, [valor]);
    if (!rows.length) throw new ErrorDeDatos(`El ${key} elegido ya no está en el catálogo.`);
    valores[key] = rows[0].nombre;
  }
}

async function insertarDestino(client, nombreTabla, pk, valores) {
  const { id_principal, centro_principal, centro_secundario, centro_nombre, centro_tipo, ...datos } = valores;
  const centros = [['principal', centro_principal], ['secundario', centro_secundario]].filter(([, nombre]) => nombre);
  if (centro_nombre || centro_tipo) {
    if (!centro_nombre || !centro_tipo) throw new ErrorDeDatos('Completa el nombre y tipo del centro de soporte.');
    centros.push([centro_tipo, centro_nombre]);
  }
  if (!centros.length) throw new ErrorDeDatos('Agrega al menos un centro de soporte principal o secundario.');
  const { rows } = await client.query(`SELECT a.id_atractivo FROM sigtur.atractivo a
    WHERE a.id_atractivo = $1 AND a.id_producto IS NULL
      AND NOT EXISTS (SELECT 1 FROM sigtur.atractivo_principal ap WHERE ap.id_atractivo = a.id_atractivo)
    FOR UPDATE`, [id_principal]);
  if (!rows.length) throw new ErrorDeDatos('Elige un atractivo disponible para ser principal.');
  const id = await insertar(client, nombreTabla, pk, datos);
  await client.query('INSERT INTO sigtur.atractivo_principal (id_atractivo, id_destino) VALUES ($1, $2)', [id_principal, id]);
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

export async function guardarFila({ tabla, id, cambios, anterior }) {
  comprobarTabla(tabla);
  const nombreTabla = fuentes[tabla].tabla;
  if (!nombreTabla) throw new ErrorDeDatos('Esta tabla es de solo lectura.', 405);
  const nuevo = id == null;
  if (nuevo && tablas[tabla].alta === false) throw new ErrorDeDatos('Asigna el atractivo principal al crear el destino.');
  const valores = valoresEditables(tabla, cambios, nuevo);
  const { pk } = tablas[tabla];
  if (!nuevo && !(tabla === 'regiones' ? /^\d{2}$/ : /^[1-9]\d*$/).test(id)) throw new ErrorDeDatos('Identificador inválido.');
  if (!Object.keys(valores).length) throw new ErrorDeDatos('La fila no tiene cambios.');

  const client = await conexion().connect();
  try {
    await client.query('BEGIN');
    if (nuevo) {
      if (tabla === 'atractivos') await sincronizarClasificacion(client, valores, {});
      id = tabla === 'destinos'
        ? await insertarDestino(client, nombreTabla, pk, valores)
        : await insertar(client, nombreTabla, pk, valores);
    } else {
      const { rows } = await client.query(`SELECT * FROM sigtur.${nombreTabla} WHERE ${pk} = $1 FOR UPDATE`, [id]);
      const fila = rows[0];
      if (!fila) throw new ErrorDeDatos('La fila ya no está disponible.', 404);
      const campos = Object.keys(valores);
      if (anterior !== undefined && campos.length === 1 && fila[campos[0]] !== anterior) {
        throw new ErrorDeDatos('El valor cambió desde que abriste la tabla. Recarga e intenta de nuevo.', 409);
      }
      if (tabla === 'atractivos') await sincronizarClasificacion(client, valores, fila);
      const asignaciones = Object.keys(valores).map((key, i) => `${key} = $${i + 2}`);
      await client.query(`UPDATE sigtur.${nombreTabla} SET ${asignaciones.join(', ')} WHERE ${pk} = $1`, [id, ...Object.values(valores)]);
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
