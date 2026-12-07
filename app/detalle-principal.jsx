'use client';

import { Fragment, useRef, useState } from 'react';
import { tablas } from '../lib/tablas';

const texto = v => String(v ?? '').trim();

export default function DetallePrincipal({ id, accion, datos, guardar, cerrar, guardando, EditorCampo }) {
  const [filas, setFilas] = useState(() => datos.filas.map(fila =>
    ({ key: fila.fila, original: fila, valores: fila, quitar: false })));
  const [abierta, setAbierta] = useState(null);
  const siguiente = useRef(0);
  const panel = useRef(null);
  const tramos = accion === 'conectividad';
  const ficha = tablas[accion];
  const campos = ficha.campos.slice(1); // El atractivo se fija al abrir el popup.
  const centros = new Map(datos.centros.map(c => [c.valor, c]));
  const falta = fila => !fila.quitar && campos.some(c => c.obligatorio && !texto(fila.valores[c.key]));
  const cambios = filas.flatMap(({ original, valores, quitar }) => {
    const editados = quitar ? {} : Object.fromEntries(campos
      .filter(c => texto(valores[c.key]) !== texto(original?.[c.key]))
      .map(c => [c.key, texto(valores[c.key]) || null]));
    if (original && !quitar && !Object.keys(editados).length) return [];
    return [{ clave: original?.fila ?? null, version: original?.version ?? null, campos: editados, quitar }];
  });

  function agregar() {
    const key = `nueva-${++siguiente.current}`;
    setFilas(actual => [{ key, original: null, valores: {}, quitar: false }, ...actual]);
    setAbierta(key);
    panel.current.scrollTop = 0;
  }
  function cambiar(key, campo, valor) {
    setFilas(actual => actual.map(fila => fila.key === key
      ? { ...fila, valores: { ...fila.valores, [campo]: valor } } : fila));
  }
  function quitarFila(fila) {
    setFilas(actual => fila.original
      ? actual.map(f => f.key === fila.key ? { ...f, quitar: !f.quitar } : f)
      : actual.filter(f => f.key !== fila.key));
    setAbierta(null);
  }

  return <form onSubmit={e => {
    e.preventDefault();
    if (!guardando && cambios.length && !filas.some(falta)) guardar(id, cambios, undefined, undefined, accion);
  }}>
    <fieldset className="detalle-principal" disabled={guardando}>
      <button type="button" className="secondary agregar-observacion" onClick={agregar}
        disabled={tramos && !centros.size}>{tramos ? 'Agregar tramo' : 'Agregar medición'}</button>
      {tramos && !centros.size && <p>Este destino aún no tiene centros de soporte asignados.</p>}
      <div className="lista-relacionada" ref={panel}>
        <table aria-label={ficha.titulo}>
          <thead><tr>{(tramos ? ['Centro de soporte', 'Tramo', 'Acceso'] : ['Año y tipo de visitante', 'Indicador y ámbito', 'Visitantes'])
            .map(t => <th key={t} scope="col">{t}</th>)}<th scope="col" data-editable>Acción</th></tr></thead>
          <tbody>{filas.map(fila => {
            const v = fila.valores;
            const centro = centros.get(v.id_centro);
            const editando = abierta === fila.key;
            return <Fragment key={fila.key}>
              <tr>
                {tramos ? <>
                  <td>{centro?.etiqueta || '—'}<small>{centro?.detalle}</small></td>
                  <td>{[v.orden_tramo, v.tramo].filter(Boolean).join(' · ') || '—'}</td>
                  <td>{v.tipo_acceso || '—'}<small>{v.tipo_via}</small></td>
                </> : <>
                  <td>{v.anio || '—'}<small>{v.tipo_visitante}</small></td>
                  <td>{v.indicador || '—'}<small>{[v.ambito, v.tipo_medicion?.replaceAll('_', ' ')].filter(Boolean).join(' · ')}</small></td>
                  <td>{v.cantidad ?? '—'}</td>
                </>}
                <td data-editable>{fila.quitar ? <>
                  <small>Se quitará al guardar</small>
                  <button type="button" className="secondary" onClick={() => quitarFila(fila)}>Deshacer</button>
                </> : <>
                  <button type="button" className="secondary" aria-expanded={editando}
                    onClick={() => setAbierta(editando ? null : fila.key)}>{editando ? 'Ocultar' : 'Editar'}</button>
                  {falta(fila) && <small>Faltan datos obligatorios</small>}
                </>}</td>
              </tr>
              {editando && <tr><td colSpan={4}>
                <div className="observation-fields">
                  {campos.map(c => <div key={c.key}>
                    <span>{c.label}{c.obligatorio && ' *'}</span>
                    <EditorCampo campo={c.key === 'id_centro' ? { ...c, valores: datos.centros } : c}
                      fila={v} valor={v[c.key]} catalogos={{}} cambiar={valor => cambiar(fila.key, c.key, valor)} />
                  </div>)}
                </div>
                <button type="button" className="secondary" onClick={() => quitarFila(fila)}>
                  {tramos ? 'Quitar tramo' : 'Quitar medición'}
                </button>
              </td></tr>}
            </Fragment>;
          })}
          {!filas.length && <tr><td colSpan={4}>{tramos ? 'Sin tramos registrados.' : 'Sin mediciones registradas.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </fieldset>
    <div className="dialog-actions">
      <button type="button" className="secondary" disabled={guardando} onClick={cerrar}>Cancelar</button>
      <button type="submit" className="primary" disabled={guardando || !cambios.length || filas.some(falta)}>
        {guardando ? 'Guardando…' : 'Guardar cambios'}
      </button>
    </div>
  </form>;
}
