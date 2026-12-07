'use client';

import { Fragment, useState } from 'react';
import { tablas } from '../lib/tablas';

export default function DetalleCentro({ id, accion, datos, guardar, cerrar, guardando }) {
  const { filas } = datos;
  const [borrador, setBorrador] = useState({});
  const [, elemento, principal, ...referencias] = tablas[accion].campos;

  const cambios = filas.flatMap(fila => {
    const editados = Object.entries(borrador[fila.clave] || {}).filter(([key, v]) => v.trim() !== String(fila[key] ?? '').trim());
    return editados.length ? [{ clave: fila.clave, version: fila.version, campos: Object.fromEntries(editados) }] : [];
  });

  function control(fila, campo) {
    const props = {
      'aria-label': `${campo.label} · ${fila.etiqueta}`,
      value: borrador[fila.clave]?.[campo.key] ?? fila[campo.key] ?? '',
      onChange: e => {
        const valor = e.target.value;
        setBorrador(actual => ({ ...actual, [fila.clave]: { ...actual[fila.clave], [campo.key]: valor } }));
      },
    };
    if (campo.tipo === 'entero') return <input {...props} type="number" min={campo.min} max="2147483647" step="1" />;
    if (campo.multilinea || campo.key === 'fuente') return <textarea {...props} rows={3} />;
    return <input {...props} type="text" />;
  }

  return <form onSubmit={e => {
    e.preventDefault();
    if (!guardando && cambios.length) guardar(id, cambios, undefined, undefined, accion);
  }}>
    <fieldset className="detalle-centro" disabled={guardando}>
      <div className="lista-relacionada">
        <table aria-label={tablas[accion].titulo}>
          <thead><tr><th scope="col">{elemento.label}</th><th scope="col" data-editable>{principal.label} y fuente</th></tr></thead>
          <tbody>{filas.map((fila, indice) => <Fragment key={fila.clave}>
            {fila.categoria && fila.categoria !== filas[indice - 1]?.categoria &&
              <tr className="categoria-centro"><th colSpan={2}>{fila.categoria}</th></tr>}
            <tr><th scope="row">{fila.etiqueta}</th><td data-editable>
              {control(fila, principal)}
              <details><summary>Fuente y referencia</summary>
                {referencias.map(c => <label key={c.key}>{c.label}{control(fila, c)}</label>)}
              </details>
            </td></tr>
          </Fragment>)}
          {!filas.length && <tr><td colSpan={2}>Sin elementos disponibles para este centro.</td></tr>}</tbody>
        </table>
      </div>
    </fieldset>
    <div className="dialog-actions">
      <button type="button" className="secondary" disabled={guardando} onClick={cerrar}>Cancelar</button>
      <button type="submit" className="primary" disabled={guardando || !cambios.length}>
        {guardando ? 'Guardando…' : 'Guardar cambios'}
      </button>
    </div>
  </form>;
}
