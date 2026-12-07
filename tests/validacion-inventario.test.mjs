import assert from 'node:assert/strict';
import test from 'node:test';
import { guardarFila, leerDetalleCentro, leerDetallePrincipal } from '../lib/datos.js';
import { columnaEditable, opciones, tablas } from '../lib/tablas.js';

test('solo las cuatro entidades revisables admiten una marca de validación booleana después del alta', async () => {
  const entidades = Object.keys(tablas).filter(k => tablas[k].campos.some(c => c.casillaValidacion));
  assert.deepEqual(entidades, ['destinos', 'productos', 'centros', 'principales']);
  for (const tabla of entidades) {
    const campo = tablas[tabla].campos.find(c => c.casillaValidacion);
    assert.equal(campo.key, 'validado');
    assert.equal(campo.tipo, 'booleano');
    for (const valor of [null, 1, 'false']) {
      await assert.rejects(guardarFila({ tabla, id: '7', cambios: { validado: valor } }), { status: 400 });
    }
    await assert.rejects(guardarFila({ tabla, id: null, cambios: { validado: true } }),
      { status: 400, message: 'El campo elegido es de solo lectura.' });
  }
  await assert.rejects(guardarFila({ tabla: 'recursos', id: '7', cambios: { validado: true } }), { status: 400 });
});

test('el marcado de columnas incluye edición directa y ventanas editables en registros existentes', () => {
  const editables = ficha => ficha.campos.filter(columnaEditable).map(c => c.key);
  assert.deepEqual(editables(tablas.recursos), ['id_destino', 'id_producto']);
  assert.deepEqual(editables(tablas.productos), ['id_destino', 'actividades', 'temporada']);
  assert.deepEqual(editables(tablas.destinos), ['alcance', 'ppv', 'vocacion_turistica']);
  assert.deepEqual(editables(tablas.centros), ['nombre', 'id_destino', 'tipo_centro', 'planta', 'infraestructura']);
  assert.deepEqual(editables(tablas.principales), ['id_destino', 'conectividad', 'flujo']);
  for (const ficha of Object.values(tablas).filter(t => t.catalogoVista || t.verificacion)) {
    assert.deepEqual(editables(ficha), []);
  }
});

test('cada columna roja o amarilla de las cinco entidades remite a sus PDF de verificación', () => {
  const soloAnexo4 = {
    destinos: ['ppv', 'vocacion_turistica'], productos: ['actividades', 'temporada'],
    centros: ['planta', 'infraestructura'], principales: ['conectividad', 'flujo'], recursos: [],
  };
  for (const [tabla, exclusivas] of Object.entries(soloAnexo4)) {
    const campos = tablas[tabla].campos;
    const conFuentes = campos.filter(c => c.fuentesPdf);
    assert.deepEqual(conFuentes.map(c => c.key), campos.filter(c => columnaEditable(c) || c.tablaAsignacion).map(c => c.key), tabla);
    for (const c of conFuentes) {
      assert.deepEqual(Object.keys(c.fuentesPdf), exclusivas.includes(c.key) ? ['4'] : ['2', '4'], `${tabla}.${c.key}`);
    }
  }
});

test('Destinos conserva el nombre y la macrorregión al editar y remite las listas a su tabla de asignación', async () => {
  const campos = tablas.destinos.campos;
  for (const [clave, valor] of [['nombre', 'Otro'], ['macrorregion', 'SUR']]) {
    assert.equal(campos.find(c => c.key === clave).crear, true);
    await assert.rejects(guardarFila({ tabla: 'destinos', id: '7', cambios: { [clave]: valor } }),
      { status: 400, message: 'El campo elegido es de solo lectura.' });
  }
  assert.deepEqual(campos.filter(c => c.tablaAsignacion).map(c => [c.label, c.lista?.datos, c.tablaAsignacion]), [
    ['Atractivo Principal', undefined, 'principales'],
    ['Centro de soporte principal', undefined, 'centros'],
    ['Centro de soporte secundario', undefined, 'centros'],
    ['Productos Turísticos', 'lista_productos', 'productos'],
    ['Atractivos turísticos', 'lista_recursos_secundarios', 'recursos'],
  ]);
  assert.deepEqual(campos.filter(c => c.notaAsignacion).map(c => c.key), ['id_principal', 'centro_principal', 'centro_secundario']);
});

test('Avance, los catálogos y las vistas de confirmación rechazan escrituras antes de abrir una conexión', async () => {
  for (const [tabla, ficha] of Object.entries(tablas)) {
    if (!ficha.catalogoVista && !ficha.verificacion && tabla !== 'regiones' && tabla !== 'avance') continue;
    for (const id of [null, '1']) {
      await assert.rejects(guardarFila({ tabla, id, cambios: { nombre: 'Cambio' } }), { status: 405 });
    }
    await assert.rejects(guardarFila({ tabla, id: '1', accion: 'quitar', version: '1' }), { status: 405 });
  }
});

test('en Recursos solo se editan los dos vínculos y se rechazan las altas', async () => {
  const cambios = tablas.recursos.campos.filter(c => !c.lectura).map(c => c.key);
  assert.deepEqual(cambios, ['id_destino', 'id_producto']);
  for (const campo of tablas.recursos.campos.filter(c => c.lectura)) {
    await assert.rejects(guardarFila({ tabla: 'recursos', id: '1', cambios: { [campo.key]: 'otro' } }), { status: 400 });
  }
  await assert.rejects(guardarFila({ tabla: 'recursos', id: null, cambios: {} }), { status: 405 });
  await assert.rejects(guardarFila({ tabla: 'recursos', id: '1', accion: 'quitar', version: '1' }), { status: 405 });
});

test('cada selector dependiente conserva el identificador de la opción compatible', () => {
  const opcionesHomonimas = [{ etiqueta: 'Circuito', valor: '7', padre: '1' }, { etiqueta: 'Circuito', valor: '8', padre: '2' }];
  assert.deepEqual(opciones({ catalogo: 'productos' }, { id_destino: '2' }, { productos: opcionesHomonimas }), [opcionesHomonimas[1]]);
  const catalogos = { centrosDelPrincipal: opcionesHomonimas, atractivos: [{ valor: '21', padre: '1' }] };
  assert.deepEqual(opciones({ catalogo: 'centrosDelPrincipal' }, { id_recurso: '21' }, catalogos), [opcionesHomonimas[0]]);
  const actores = [{ valor: '3', grupos: ['Sector privado'] }, { valor: '9', grupos: ['Sector público-privado'] }];
  assert.deepEqual(opciones({ catalogo: 'actores' }, { grupo: 'Sector privado' }, { actores }), [actores[0]]);
});

test('el nombre del producto queda fijo y los editores validan cada cambio antes de guardar', async () => {
  const producto = { tabla: 'productos', id: '7' };
  await assert.rejects(guardarFila({ ...producto, cambios: { nombre: 'Otro nombre' } }), { status: 400 });
  const cambio = { clave: '1', anterior: null, valor: 1 };
  for (const cambios of [[{ ...cambio, clave: '13' }], [{ ...cambio, valor: false }], [cambio, cambio], []]) {
    await assert.rejects(guardarFila({ ...producto, accion: 'temporada', cambios }), { status: 400 });
  }
  await assert.rejects(guardarFila({ ...producto, accion: 'actividades', cambios: [cambio] }), { status: 400 });
  await assert.rejects(guardarFila({ ...producto, tabla: 'destinos', accion: 'temporada', cambios: [cambio] }), { status: 400 });
});

test('las asignaciones de vocaciones se editan desde un destino existente y se consultan en confirmación', async () => {
  const campo = ficha => ficha.campos.find(c => c.key === 'vocacion_turistica');
  assert.equal(campo(tablas.destinos).editorLista, 'vocaciones');
  assert.equal(campo(tablas.destinos_productos).editorLista, undefined);
  const cambio = { clave: '1', anterior: false, valor: true };
  const base = { tabla: 'destinos', id: '1', accion: 'vocaciones', cambios: [cambio] };
  for (const cambios of [[], [cambio, cambio], [{ ...cambio, clave: 'Cultura' }], [{ ...cambio, valor: 1 }]]) {
    await assert.rejects(guardarFila({ ...base, cambios }), { status: 400 });
  }
  await assert.rejects(guardarFila({ ...base, id: null }), { status: 400 });
  await assert.rejects(guardarFila({ ...base, tabla: 'productos' }), { status: 400 });
  await assert.rejects(guardarFila({ ...base, tabla: 'destinos_productos' }), { status: 405 });
  await assert.rejects(guardarFila({ ...base, tabla: 'catalogo_vocaciones' }), { status: 405 });
});

test('los popups de centro aceptan solo campos del detalle y protegen las claves y cantidades', async () => {
  const solicitud = { tabla: 'centros', id: '2', accion: 'planta' };
  const fila = { clave: 'Restaurantes', version: '123', campos: { cantidad: '0' } };
  for (const cambios of [[null], [fila, fila], [{ ...fila, version: undefined }],
    [{ ...fila, campos: { id_centro: '1' } }], [{ ...fila, campos: { tipo_servicio: 'Otro' } }],
    [{ ...fila, campos: { cantidad: '-1' } }], [{ ...fila, campos: { cantidad: '1.5' } }],
    [{ ...fila, version: null, campos: { cantidad: '' } }]]) {
    await assert.rejects(guardarFila({ ...solicitud, cambios }), { status: 400 });
  }
  await assert.rejects(guardarFila({ ...solicitud, accion: 'infraestructura', cambios: [fila] }), { status: 400 });
  await assert.rejects(guardarFila({ ...solicitud, tabla: 'destinos', cambios: [fila] }), { status: 400 });
  await assert.rejects(leerDetalleCentro('planta', ''), { status: 400 });
  await assert.rejects(leerDetalleCentro('recursos', '1'), { status: 400 });
});

test('los detalles del atractivo validan propietario, claves compuestas, versiones y valores', async () => {
  const peticion = { tabla: 'principales', id: '7', accion: 'flujo' };
  const fila = { clave: JSON.stringify(['7', '2024', 'Nacional', 'Llegadas', 'atractivo', 'Lugar']), version: '14', campos: { cantidad: '0' } };
  for (const cambios of [[null], [fila, fila], [{ ...fila, version: null }], [{ ...fila, clave: '["7"]' }],
    [{ ...fila, campos: { id_recurso: '8' } }], [{ ...fila, campos: { cantidad: '-1' } }],
    [{ ...fila, campos: { tipo_medicion: 'Sin clasificar' } }], [{ ...fila, campos: { anio: '2300' } }],
    [{ ...fila, clave: null, version: null }], [{ ...fila, quitar: true }]]) {
    await assert.rejects(guardarFila({ ...peticion, cambios }), { status: 400 });
  }
  await assert.rejects(guardarFila({ ...peticion, id: '8', cambios: [fila] }), { status: 400 });
  await assert.rejects(guardarFila({ ...peticion, tabla: 'centros', cambios: [fila] }), { status: 400 });
  await assert.rejects(guardarFila({ ...peticion, accion: 'conectividad', cambios: [fila] }), { status: 400 });
  await assert.rejects(leerDetallePrincipal('planta', '7'), { status: 400 });
  await assert.rejects(leerDetallePrincipal('flujo', '0'), { status: 400 });
});
