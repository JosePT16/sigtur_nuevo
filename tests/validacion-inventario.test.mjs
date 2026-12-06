import assert from 'node:assert/strict';
import test from 'node:test';
import { guardarFila } from '../lib/datos.js';
import { opciones, tablas } from '../lib/tablas.js';

test('los catálogos y las vistas de confirmación rechazan escrituras antes de abrir una conexión', async () => {
  for (const [tabla, ficha] of Object.entries(tablas)) {
    if (!ficha.catalogoVista && !ficha.verificacion && tabla !== 'regiones') continue;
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
