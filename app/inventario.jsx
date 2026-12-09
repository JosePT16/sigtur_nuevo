'use client';

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import DetalleCentro from './detalle-centro';
import DetallePrincipal from './detalle-principal';
import { claveFiltro, coincideFiltros, columnaEditable, entidadesValidables, opciones, tablas } from '../lib/tablas';

const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
const vacio = { filas: [], catalogos: {} };
const tablaInicial = 'destinos';
const descargaExcelHabilitada = false;
const altoFila = 42;
const filasPorBloque = 32;
const bordeLectura = panel => panel.getBoundingClientRect().top + panel.clientTop + panel.querySelector('thead').offsetHeight;
const normal = (value) => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const pestanasVisibles = Object.entries(tablas).filter(([, item]) => !item.oculta);
const pestanasEdicion = pestanasVisibles.filter(([, item]) => !item.verificacion && !item.catalogoVista && !item.entidad);
const pestanasCatalogo = pestanasVisibles.filter(([, item]) => item.catalogoVista);

async function api(url, config) {
  const respuesta = await fetch(url, config);
  if (respuesta.status === 401) {
    window.location.replace('/ingresar');
    throw new Error('Tu sesión venció.');
  }
  const datos = await respuesta.json();
  if (!respuesta.ok) throw new Error(datos.error || 'No se pudo completar la operación.');
  return datos;
}

function mostrar(campo, valor, catalogos) {
  if (valor == null || valor === '') return '';
  if (campo.tipo === 'booleano') return valor ? 'Sí' : 'No';
  const item = campo.valores?.find(opcion => opcion.valor === String(valor)) || catalogos[campo.catalogo]?.get(valor);
  if (item?.detalle && ['todosProductos', 'centros', 'centrosDelPrincipal', 'atractivos', 'actores', 'municipalidades'].includes(campo.catalogo)) {
    return `${item.etiqueta} · ${item.detalle}`;
  }
  return item ? item.etiqueta : String(valor);
}

function celdaExcel(campo, valor, catalogos) {
  const texto = mostrar(campo, valor, catalogos);
  if (texto === '') return null;
  // Excel conserva hasta 15 dígitos de precisión en una celda numérica.
  if (campo.tipo === 'entero' && /^-?\d{1,15}$/.test(texto)) return Number(texto);
  if (campo.tipo === 'fecha' && /^\d{4}-\d{2}-\d{2}$/.test(texto) && texto >= '1900-03-01') {
    return new Date(`${texto}T00:00:00Z`);
  }
  return texto;
}

function LeyendaColumnas() {
  return <aside className="leyenda-columnas" aria-label="Leyenda de colores de las columnas">
    <strong>Leyenda de columnas</strong>
    <span><i className="muestra-verde" aria-hidden="true" /><b>Verde</b> · No editar</span>
    <span><i className="muestra-roja" aria-hidden="true" /><b>Rojo</b> · Validar y, si corresponde, editar aquí</span>
    <span><i className="muestra-amarilla" aria-hidden="true" /><b>Amarillo</b> · Validar y, si corresponde, editar en otra tabla</span>
  </aside>;
}

function ResumenAvance({ filas }) {
  const validadas = filas.filter(fila => fila.validado).length;
  return <section className="resumen-avance" aria-labelledby="titulo-resumen">
    <h2 id="titulo-resumen">Resumen de la región seleccionada</h2>
    <p>Validadas <strong>{validadas} de {filas.length}</strong> · Pendientes <strong>{filas.length - validadas}</strong></p>
    <ul>{entidadesValidables.map(({ valor, etiqueta }) => {
      const registros = filas.filter(fila => fila.entidad === valor);
      const completas = registros.filter(fila => fila.validado).length;
      return <li key={valor}><strong>{etiqueta}</strong>
        <span>Validadas {completas} · Pendientes {registros.length - completas}</span></li>;
    })}</ul>
  </section>;
}

function DialogoLista({ titulo, cerrar, children, amplio = false }) {
  const dialogo = useRef(null);
  useLayoutEffect(() => {
    const panel = dialogo.current;
    const activador = document.activeElement;
    panel.showModal();
    return () => {
      panel.close();
      if (activador instanceof HTMLElement && activador.isConnected) activador.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(<dialog ref={dialogo} className={`observation-dialog${amplio ? ' dialogo-amplio' : ''}`} aria-labelledby="titulo-lista-relacionada"
    onCancel={e => { e.preventDefault(); cerrar(); }}>
    <h2 id="titulo-lista-relacionada">{titulo}</h2>
    <LeyendaColumnas />
    {children}
  </dialog>, document.body);
}

function ListaRelacionada({ fila, campo, cerrar }) {
  const nombres = fila[campo.lista.datos];
  return <DialogoLista titulo={`${campo.label} de ${fila.nombre}`} cerrar={cerrar}>
    {campo.tablaAsignacion && <p className="aviso-asignacion">
      Si encuentras errores aquí, cambia la asignación en la tabla <strong>{tablas[campo.tablaAsignacion].titulo}</strong>.
      {campo.lista.indicacion && ` ${campo.lista.indicacion}`}
    </p>}
    <div className="lista-relacionada">
      <table aria-labelledby="titulo-lista-relacionada">
        <thead><tr><th scope="col" data-asignacion={campo.tablaAsignacion}>{campo.lista.encabezado}</th></tr></thead>
        <tbody>{nombres.length
          ? nombres.map((nombre, indice) => <tr key={indice}><td data-asignacion={campo.tablaAsignacion}>{nombre}</td></tr>)
          : <tr><td>{campo.lista.vacia}</td></tr>}</tbody>
      </table>
    </div>
    <div className="dialog-actions">
      <button type="button" className="secondary" onClick={cerrar}>Cerrar</button>
    </div>
  </DialogoLista>;
}

function EditorDetalle({ fila, campo, id, guardar, guardando, cerrar, mensaje }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [intento, setIntento] = useState(0);
  const principal = campo.detallePopup === 'principal';
  useEffect(() => {
    const solicitud = new AbortController();
    setError('');
    const params = new URLSearchParams({ tabla: campo.key, [campo.detallePopup]: id });
    api('/api/tabla?' + params, { signal: solicitud.signal })
      .then(datos => { if (!solicitud.signal.aborted) setDatos(datos); })
      .catch(e => { if (!solicitud.signal.aborted) setError(e.message); });
    return () => solicitud.abort();
  }, [id, campo, intento]);

  const props = { id, accion: campo.key, datos, guardar, cerrar, guardando };
  return <DialogoLista titulo={`${campo.label} de ${fila.nombre}`} amplio={principal} cerrar={() => { if (!guardando) cerrar(); }}>
    {mensaje?.error && <p role="alert" className="form-error">{mensaje.texto}</p>}
    {datos ? (principal ? <DetallePrincipal {...props} EditorCampo={Editor} /> : <DetalleCentro {...props} />) : <>
      {error ? <p role="alert" className="form-error">{error} <button type="button" className="secondary"
        onClick={() => setIntento(i => i + 1)}>Reintentar</button></p> : <p role="status">Cargando detalle…</p>}
      <div className="dialog-actions"><button type="button" className="secondary" onClick={cerrar}>Cancelar</button></div>
    </>}
  </DialogoLista>;
}

const estadosVisita = [[1, 'Mes de visita'], [0, 'Fuera de temporada'], [null, 'Sin dato']];
const listasDeAsignacion = {
  actividades: { ids: 'ids_actividades', singular: 'Actividad', encabezado: 'Actividad turística principal',
    titulo: 'Actividades asignadas', vacia: 'Sin actividades asignadas.' },
  vocaciones: { ids: 'ids_vocaciones', singular: 'Vocación', encabezado: 'Vocación turística',
    titulo: 'Vocaciones asignadas', vacia: 'Sin vocaciones asignadas.' },
};

function EditorLista({ id, fila, campo, catalogos, cerrar, guardar, guardando, mensaje }) {
  const accion = campo.editorLista;
  const lista = listasDeAsignacion[accion];
  const opciones = lista ? catalogos[accion] : catalogos.meses;
  const originales = Object.fromEntries(opciones.map(({ valor }) => [valor, lista
    ? fila[lista.ids].includes(String(valor)) : fila.meses_visita[Number(valor) - 1]]));
  const [valores, setValores] = useState(originales);
  const [elegida, setElegida] = useState('');
  const cambiar = (clave, valor) => setValores(actual => ({ ...actual, [clave]: valor }));
  const cambios = Object.entries(valores).filter(([clave, valor]) => valor !== originales[clave])
    .map(([clave, valor]) => ({ clave, valor, anterior: originales[clave] }));
  const asignadas = lista ? opciones.filter(a => valores[a.valor]) : [];
  return <DialogoLista titulo={`${campo.label} de ${fila.nombre}`} cerrar={() => { if (!guardando) cerrar(); }}>
    {mensaje?.error && <p role="alert" className="form-error">{mensaje.texto}</p>}
    {lista && <div className="agregar-asignacion">
      <select aria-label={`${lista.singular} del catálogo`} value={elegida} disabled={guardando} onChange={e => setElegida(e.target.value)}>
        <option value="">Seleccionar {lista.singular.toLowerCase()}…</option>
        {opciones.filter(a => !valores[a.valor]).map(a => <option key={a.valor} value={a.valor}>{a.etiqueta}</option>)}
      </select>
      <button type="button" className="secondary" disabled={guardando || !elegida}
        onClick={() => { cambiar(elegida, true); setElegida(''); }}>Agregar</button>
    </div>}
    <div className="lista-relacionada">
      {lista ? <table aria-label={lista.titulo} className="tabla-asignaciones">
        <thead><tr><th scope="col">{lista.encabezado}</th><th scope="col" data-editable>Acción</th></tr></thead>
        <tbody>{asignadas.length ? asignadas.map(a => <tr key={a.valor}>
          <td>{a.etiqueta}</td><td data-editable><button type="button" className="secondary" disabled={guardando}
            aria-label={`Quitar ${a.etiqueta}`} onClick={() => cambiar(a.valor, false)}>Quitar</button></td>
        </tr>) : <tr><td colSpan={2}>{lista.vacia}</td></tr>}</tbody>
      </table> : <table aria-label="Calendario de visita" className="temporada-producto">
        <thead><tr><th scope="col">Mes</th>{estadosVisita.map(([v, texto]) => <th key={texto} scope="col" data-editable>{texto}</th>)}</tr></thead>
        <tbody>{opciones.map(m => <tr key={m.valor}>
          <th scope="row">{m.etiqueta}</th>
          {estadosVisita.map(([v, texto]) => <td key={texto} data-editable><label>
            <input type="radio" name={`visita-${m.valor}`} aria-label={`${m.etiqueta}, ${texto}`}
              checked={valores[m.valor] === v} disabled={guardando} onChange={() => cambiar(m.valor, v)} />
          </label></td>)}
        </tr>)}</tbody>
      </table>}
    </div>
    {!lista && Object.values(valores).includes(null) && <button type="button" className="secondary completar-meses"
      disabled={guardando} onClick={() => setValores(Object.fromEntries(Object.entries(valores).map(([mes, v]) => [mes, v ?? 0])))}>
      Marcar meses sin dato como fuera de temporada
    </button>}
    <div className="dialog-actions">
      <button type="button" className="secondary" disabled={guardando} onClick={cerrar}>Cancelar</button>
      <button type="button" className="primary" disabled={guardando || !cambios.length}
        onClick={() => guardar(id, cambios, undefined, undefined, accion)}>
        {guardando ? 'Guardando…' : 'Guardar cambios'}
      </button>
    </div>
  </DialogoLista>;
}

function FuentesColumna({ campo }) {
  const boton = useRef(null);
  const panel = useRef(null);
  const id = useId();

  function mostrar() {
    const ayuda = panel.current;
    ayuda.showPopover();
    const ancla = boton.current.getBoundingClientRect();
    const { width, height } = ayuda.getBoundingClientRect();
    ayuda.style.left = `${Math.max(8, Math.min(ancla.left, window.innerWidth - width - 8))}px`;
    ayuda.style.top = `${ancla.bottom + height <= window.innerHeight - 8 ? ancla.bottom : Math.max(8, ancla.top - height)}px`;
  }

  useEffect(() => {
    const ayuda = panel.current;
    const cerrar = () => ayuda.hidePopover();
    window.addEventListener('scroll', cerrar, true);
    window.addEventListener('resize', cerrar);
    return () => {
      window.removeEventListener('scroll', cerrar, true);
      window.removeEventListener('resize', cerrar);
    };
  }, []);

  return <span className="fuente-columna"
    onPointerEnter={e => { if (e.pointerType === 'mouse') mostrar(); }}
    onPointerLeave={e => { if (e.pointerType === 'mouse') panel.current.hidePopover(); }}>
    <button type="button" ref={boton} aria-label={`Fuentes de ${campo.label}`} aria-describedby={id}
      onFocus={mostrar} onClick={mostrar} onBlur={() => panel.current.hidePopover()}>i</button>
    <span ref={panel} id={id} popover="auto" role="tooltip" className="fuente-ayuda">
      {Object.entries(campo.fuentesPdf).map(([numero, lugar]) => <span key={numero}>
        <strong>Anexo {numero}</strong> · {lugar}
      </span>)}
    </span>
  </span>;
}

function FiltroColumna({ campo, ancla, valores, filtro, cerrar, aplicar }) {
  const dialogo = useRef(null);
  const [busqueda, setBusqueda] = useState('');
  const [seleccion, setSeleccion] = useState(() => new Set(filtro ?? valores.map(v => v.clave)));
  const consulta = normal(busqueda.trim());
  const visibles = valores.filter(v => normal(`${v.etiqueta} ${v.detalle || ''} ${v.clave}`).includes(consulta));

  useEffect(() => {
    const panel = dialogo.current;
    if (!panel.open) panel.showModal();
    function situar() {
      const boton = ancla.getBoundingClientRect();
      const { width, height } = panel.getBoundingClientRect();
      panel.style.left = `${Math.max(12, Math.min(boton.left, window.innerWidth - width - 12))}px`;
      panel.style.top = `${Math.max(12, Math.min(boton.bottom + 6, window.innerHeight - height - 12))}px`;
    }
    situar();
    window.addEventListener('resize', situar);
    return () => {
      window.removeEventListener('resize', situar);
      if (panel.open) panel.close();
    };
  }, [ancla]);

  function seleccionar(clave, marcado) {
    setSeleccion(prev => {
      const cambios = new Set(prev);
      if (marcado) cambios.add(clave);
      else cambios.delete(clave);
      return cambios;
    });
  }

  return createPortal(<dialog ref={dialogo} className="filter-dialog" aria-labelledby="filter-title"
    onCancel={e => { e.preventDefault(); cerrar(); }}>
    <h2 id="filter-title">Filtrar por {campo.label.toLowerCase()}</h2>
    <input type="search" aria-label="Buscar valores de la columna" placeholder="Buscar valores…" autoFocus
      value={busqueda} onChange={e => setBusqueda(e.target.value)} />
    <div className="filter-actions">
      <button type="button" onClick={() => setSeleccion(new Set(valores.map(v => v.clave)))}>Marcar todo</button>
      <button type="button" onClick={() => setSeleccion(new Set())}>Desmarcar todo</button>
    </div>
    <div className="filter-values" role="group" aria-label="Valores de la columna">
      {visibles.map(v => <label key={v.clave}>
        <input type="checkbox" checked={seleccion.has(v.clave)} onChange={e => seleccionar(v.clave, e.target.checked)} />
        <span>{v.etiqueta}{v.detalle && <small>{v.detalle}</small>}</span>
      </label>)}
      {!visibles.length && <p>Sin valores para esta búsqueda.</p>}
    </div>
    {consulta && visibles.length > 0 && <button type="button" className="filter-matches"
      onClick={() => aplicar(new Set(visibles.map(v => v.clave)))}>Mostrar solo coincidencias</button>}
    <div className="filter-footer">
      <button type="button" className="secondary" onClick={filtro ? () => aplicar(null) : cerrar}>
        {filtro ? 'Quitar filtro' : 'Cancelar'}
      </button>
      <button type="button" className="primary" onClick={() => aplicar(seleccion)}>Aplicar</button>
    </div>
  </dialog>, document.body);
}

function Editor({ campo, valor, fila, catalogos, cambiar, enfoque = false, creando = false }) {
  const [busqueda, setBusqueda] = useState('');
  const posibles = opciones(campo, fila, catalogos, creando);
  const buscar = campo.catalogo && posibles.length > 45;
  const buscarNormal = normal(busqueda);
  const coincidencias = buscar && buscarNormal ? posibles.filter(item =>
    normal(`${item.etiqueta} ${item.detalle || ''} ${item.valor}`).includes(buscarNormal)) : posibles;
  const filas = coincidencias.slice(0, 100);
  const elegido = posibles.find(item => String(item.valor) === String(valor));
  if (elegido && !filas.includes(elegido)) filas.unshift(elegido);

  if (campo.catalogo || campo.valores || campo.tipo === 'booleano') {
    return <div className="pick">
      {buscar && <input type="search" aria-label={`Buscar ${campo.label.toLowerCase()}`} placeholder="Buscar en catálogo…"
        autoFocus={enfoque} value={busqueda} onChange={e => setBusqueda(e.target.value)} />}
      <select aria-label={campo.label} autoFocus={enfoque && !buscar} value={valor == null ? '' : String(valor)}
        onChange={e => cambiar(e.target.value === '' ? null : campo.tipo === 'booleano' ? e.target.value === 'true' : e.target.value)}>
        <option value="">{campo.obligatorio ? 'Seleccionar…' : 'Sin dato'}</option>
        {campo.tipo === 'booleano' && <><option value="true">Sí</option><option value="false">No</option></>}
        {filas.map(item => <option key={item.valor} value={item.valor}>
          {item.detalle ? `${item.etiqueta} · ${item.detalle}` : item.etiqueta}
        </option>)}
      </select>
      {coincidencias.length > 100 && <small>Escribe para acotar las {coincidencias.length} opciones.</small>}
    </div>;
  }
  if (campo.multilinea) return <textarea aria-label={campo.label} autoFocus={enfoque} rows={4}
    value={valor ?? ''} onChange={e => cambiar(e.target.value)} />;
  return <input aria-label={campo.label} autoFocus={enfoque} type={campo.tipo === 'fecha' ? 'date' : 'text'}
    inputMode={['entero', 'ubigeo_region'].includes(campo.tipo) ? 'numeric' : undefined}
    placeholder={campo.tipo === 'ubigeo_region' ? 'Ej. 11' : campo.label} value={valor ?? ''}
    onChange={e => cambiar(e.target.value)} />;
}

function CeldaEnEdicion({ campo, fila, catalogos, valor, cambiar, guardar, acciones }) {
  return <div className="cell-editor" onKeyDown={e => {
    if (e.key === 'Tab' && !e.shiftKey) {
      const controles = e.currentTarget.querySelectorAll('input, select, textarea');
      if (e.target === controles[controles.length - 1]) {
        e.preventDefault();
        acciones.current?.querySelector('button')?.focus();
      }
    }
    if (e.key === 'Enter' && !['SELECT', 'TEXTAREA'].includes(e.target.tagName) && e.target.type !== 'search') {
      e.preventDefault(); guardar();
    }
  }}>
    <Editor campo={campo} valor={valor} fila={fila} catalogos={catalogos} cambiar={cambiar} enfoque />
  </div>;
}

function CeldaNueva({ campo, fila, catalogos, cambiar }) {
  if (campo.lectura && !campo.crear) return <span className="empty">—</span>;
  return <Editor campo={campo} fila={fila} catalogos={catalogos} creando enfoque={campo.key === 'nombre'}
    valor={fila[campo.key]} cambiar={valor => cambiar(campo.key, valor)} />;
}

function GrupoPestanas({ titulo, pestanas, activa, ocupado, elegir }) {
  return <div className="tab-group">
    <p className="tab-group-label">{titulo}</p>
    <nav className="tabs" aria-label={titulo}>
      {pestanas.map(([key, item]) => <button key={key} type="button" disabled={ocupado}
        aria-current={key === activa ? 'page' : undefined} onClick={() => elegir(key)}>
        {item.titulo}
      </button>)}
    </nav>
  </div>;
}

function SelectorTabla({ entidad, tabla, ocupado, elegir }) {
  const detalles = pestanasVisibles.filter(([, item]) => item.entidad === entidad);
  if (!detalles.length) return null;
  return <label>Tabla
    <select aria-label="Tabla" disabled={ocupado} value={tabla} onChange={e => elegir(e.target.value)}>
      <option value={entidad}>Datos principales</option>
      {detalles.map(([key, item]) => <option key={key} value={key}>{item.titulo}</option>)}
    </select>
  </label>;
}

function FormularioObservacion({ tabla, original, inicial, catalogos, guardando, mensaje, cerrar, guardar }) {
  const dialogo = useRef(null);
  const ficha = tablas[tabla];
  const [fila, setFila] = useState(original || inicial || {});
  const [confirmar, setConfirmar] = useState(false);
  const campos = ficha.campos.filter(c => !c.lectura || (!original && c.crear));
  const comparar = v => String(v ?? '').trim();
  const cambios = Object.fromEntries(campos.filter(c => comparar(fila[c.key]) !== comparar(original?.[c.key]))
    .map(c => [c.key, comparar(fila[c.key]) === '' ? null : fila[c.key]]));
  const falta = campos.some(c => c.obligatorio && comparar(fila[c.key]) === '');
  const identificador = original?.[ficha.pk] ?? null;
  useEffect(() => {
    const panel = dialogo.current;
    panel.showModal();
    return () => panel.close();
  }, []);

  function cambiar(key, valor) {
    setFila(actual => {
      const nueva = { ...actual, [key]: valor };
      if (tabla === 'recursos' && key === 'id_destino' && actual.id_destino !== valor) nueva.id_producto = null;
      if (tabla === 'principales' && !original && key === 'id_destino' &&
          !opciones(campos.find(c => c.key === 'id_recurso'), nueva, catalogos, true).some(r => r.valor === actual.id_recurso)) nueva.id_recurso = null;
      if (tabla === 'actores_destino' && key === 'grupo' &&
          !catalogos.actores.find(a => a.valor === actual.id_actor)?.grupos.includes(valor)) nueva.id_actor = null;
      if (tabla === 'conectividad' && key === 'id_recurso' &&
          !opciones(campos.find(c => c.key === 'id_centro'), nueva, catalogos).some(c => c.valor === actual.id_centro)) nueva.id_centro = null;
      return nueva;
    });
  }
  return createPortal(<dialog ref={dialogo} className="observation-dialog" aria-labelledby="observacion-titulo"
    onCancel={e => { e.preventDefault(); if (!guardando) cerrar(); }}>
    <h2 id="observacion-titulo">{tabla === 'recursos' ? 'Asignar destino y producto' : ficha.titulo}</h2>
    {original?.nombre && <p>{original.nombre}</p>}
    {mensaje?.error && <p role="alert" className="form-error">{mensaje.texto}</p>}
    <form onSubmit={e => { e.preventDefault(); if (!confirmar && !falta && !guardando && Object.keys(cambios).length) guardar(identificador, cambios, undefined, original?.version); }}>
      <fieldset disabled={guardando || confirmar} className="observation-fields">
        {campos.map(c => <div key={c.key} className={c.multilinea ? 'wide' : ''}>
          <span>{c.label}{c.obligatorio && ' *'}</span>
          <Editor campo={c} fila={fila} valor={fila[c.key]} catalogos={catalogos}
            cambiar={v => cambiar(c.key, v)} creando={!original} />
        </div>)}
      </fieldset>
      {confirmar && <p role="alert">¿Quitar esta observación de {ficha.titulo.toLowerCase()}?</p>}
      <div className="dialog-actions">
        {original && ficha.desvincular && <button type="button" disabled={guardando} className="secondary remove"
          onClick={() => confirmar ? guardar(identificador, {}, undefined, original.version, 'quitar') : setConfirmar(true)}>
          {confirmar ? 'Confirmar que se quite' : 'Quitar observación'}
        </button>}
        <button type="button" className="secondary" disabled={guardando} onClick={() => confirmar ? setConfirmar(false) : cerrar()}>Cancelar</button>
        {!confirmar && <button type="submit" className="primary" disabled={guardando || falta || !Object.keys(cambios).length}>
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </button>}
      </div>
    </form>
  </dialog>, document.body);
}

// Cada bloque fuera de pantalla conserva su altura al sustituir sus filas por un espaciador.
function FilasContinuas({ filas, columnas, cuadricula, ajustarTexto, editandoEnLinea, children }) {
  const virtual = filas.length > 150 && !editandoEnLinea;
  const [visibles, setVisibles] = useState(() => new Set([0]));
  const alturas = useMemo(() => new Map(), [filas, columnas, ajustarTexto]);
  useLayoutEffect(() => {
    if (!virtual) return;
    const panel = cuadricula.current;
    const observador = new IntersectionObserver(entradas => {
      for (const entrada of entradas) {
        if (!entrada.isIntersecting && entrada.target.firstElementChild?.hasAttribute('aria-rowindex')) {
          alturas.set(Number(entrada.target.dataset.desde), entrada.boundingClientRect.height);
        }
      }
      setVisibles(actual => {
        const nuevos = new Set(actual);
        for (const entrada of entradas) {
          const desde = Number(entrada.target.dataset.desde);
          if (entrada.isIntersecting) nuevos.add(desde);
          else nuevos.delete(desde);
        }
        return nuevos;
      });
    }, { root: panel, rootMargin: '500px 0px' });
    panel.querySelectorAll('tbody[data-desde]').forEach(bloque => observador.observe(bloque));
    return () => observador.disconnect();
  }, [virtual, cuadricula, alturas]);
  if (!virtual) return <tbody>{filas.map(children)}</tbody>;
  return Array.from({ length: Math.ceil(filas.length / filasPorBloque) }, (_, bloque) => {
    const desde = bloque * filasPorBloque;
    const hasta = Math.min(desde + filasPorBloque, filas.length);
    return <tbody key={desde} data-desde={desde}>{visibles.has(desde)
      ? filas.slice(desde, hasta).map((fila, i) => children(fila, desde + i))
      : <tr aria-hidden="true" className="espacio-scroll"><td colSpan={columnas}
        style={{ height: alturas.get(desde) ?? (hasta - desde) * altoFila }} /></tr>}</tbody>;
  });
}

export default function Inventario({ instrucciones }) {
  const [tabla, setTabla] = useState(tablaInicial);
  const ultimaTablaEdicion = useRef(tablaInicial);
  const [instruccionesAbiertas, setInstruccionesAbiertas] = useState(false);
  const [region, setRegion] = useState('');
  const [estado, setEstado] = useState('cargando');
  const [datos, setDatos] = useState(vacio);
  const [mensaje, setMensaje] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [pendientes, setPendientes] = useState(false);
  const [orden, setOrden] = useState({ campo: 'nombre', inverso: false });
  const [ocultas, setOcultas] = useState({});
  const [ajustarTexto, setAjustarTexto] = useState(false);
  const [filtros, setFiltros] = useState({});
  const [foco, setFoco] = useState('');
  const [menu, setMenu] = useState(null);
  const [edicion, setEdicion] = useState(null);
  const [observacion, setObservacion] = useState(null);
  const [listaAbierta, setListaAbierta] = useState(null);
  const Popup = listaAbierta?.campo.detallePopup ? EditorDetalle : listaAbierta?.campo.editorLista ? EditorLista : ListaRelacionada;
  const [borrador, setBorrador] = useState(null);
  const [cambioPendiente, setCambioPendiente] = useState(null);
  const guardando = cambioPendiente !== null;
  const [saliendo, setSaliendo] = useState(false);
  const [exportando, setExportando] = useState(false);
  const solicitud = useRef(0);
  const cuadricula = useRef(null);
  const anclaLectura = useRef(null);
  const celdaActiva = useRef(null);
  const accionesCelda = useRef(null);
  const editandoCelda = edicion !== null;
  const tablaActual = tablas[tabla];
  const soloLectura = !tablaActual.campos.some(columnaEditable);
  const seccionTabla = tabla === 'avance' ? 'avance' : tablaActual.catalogoVista ? 'catalogos' : 'edicion';
  const seccion = instruccionesAbiertas ? 'instrucciones' : seccionTabla;
  const entidad = tablaActual.entidad || tabla;
  const propietario = tablaActual.entidad && tablaActual.campos[0];
  const usaFormulario = tabla === 'recursos' || tabla === 'principales' || !!tablaActual.entidad;

  async function cargar(nombre, inicial = false) {
    const actual = ++solicitud.current;
    if (inicial) setEstado('cargando');
    try {
      const nuevos = await api(`/api/tabla?tabla=${nombre}`);
      if (solicitud.current !== actual) return;
      setDatos(nuevos);
      setEstado('conectado');
    } catch (error) {
      if (solicitud.current !== actual) return;
      setEstado('error');
      setMensaje({ error: true, texto: error.message });
    }
  }

  useEffect(() => { cargar(tabla, true); }, [tabla]);

  useEffect(() => {
    if (!editandoCelda || guardando) return;
    function cancelarFuera(e) {
      if (celdaActiva.current?.contains(e.target) || accionesCelda.current?.contains(e.target)) return;
      setEdicion(null);
    }
    function cancelarConEscape(e) {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      const celda = celdaActiva.current;
      setEdicion(null);
      requestAnimationFrame(() => celda?.querySelector('.edit-cell')?.focus({ preventScroll: true }));
    }
    // Esperar al clic completo permite activar otra celda aunque al cerrar cambie la altura de la barra.
    document.addEventListener('click', cancelarFuera, true);
    document.addEventListener('input', cancelarFuera, true);
    document.addEventListener('keydown', cancelarConEscape, true);
    document.addEventListener('keyup', cancelarConEscape, true);
    return () => {
      document.removeEventListener('click', cancelarFuera, true);
      document.removeEventListener('input', cancelarFuera, true);
      document.removeEventListener('keydown', cancelarConEscape, true);
      document.removeEventListener('keyup', cancelarConEscape, true);
    };
  }, [editandoCelda, guardando]);

  useLayoutEffect(() => {
    if (cuadricula.current) cuadricula.current.scrollTop = 0;
  }, [tabla, region, busqueda, pendientes, orden, filtros, foco]);

  function alternarAjusteTexto() {
    const panel = cuadricula.current;
    const borde = bordeLectura(panel);
    const fila = Array.from(panel.querySelectorAll('tr[aria-rowindex]')).find(tr => tr.getBoundingClientRect().bottom > borde);
    if (fila) anclaLectura.current = { fila, desplazamiento: Math.max(0, borde - fila.getBoundingClientRect().top) };
    setAjustarTexto(actual => !actual);
  }

  useLayoutEffect(() => {
    const ancla = anclaLectura.current;
    anclaLectura.current = null;
    if (!ancla?.fila.isConnected) return;
    const panel = cuadricula.current;
    const fila = ancla.fila.getBoundingClientRect();
    const borde = bordeLectura(panel);
    panel.scrollTop += fila.top - borde + Math.min(ancla.desplazamiento, fila.height - 1);
  }, [ajustarTexto]);

  const catalogos = useMemo(() => Object.fromEntries(Object.entries(datos.catalogos)
    .map(([key, items]) => [key, new Map(items.map(item => [item.valor, item]))])), [datos.catalogos]);
  const visibles = tablaActual.campos.filter(campo => !ocultas[tabla]?.[campo.key] ||
    (borrador && (campo.obligatorio || campo.crear)));
  const filasRegion = useMemo(() => region ? datos.filas.filter(fila => fila.codigos_region.includes(region)) : datos.filas,
    [region, datos.filas]);
  const propietariosRegion = useMemo(() => {
    if (!propietario) return [];
    const opciones = datos.catalogos[propietario.catalogo] || [];
    if (!region) return opciones;
    if (propietario.catalogo === 'destinos') return opciones.filter(d => d.codigos_region.includes(region));
    const usados = new Set(filasRegion.map(fila => fila[propietario.key]));
    return opciones.filter(item => usados.has(item.valor));
  }, [propietario, region, datos.catalogos, filasRegion]);
  const opcionesFiltro = useMemo(() => {
    if (!menu) return [];
    const { campo } = menu;
    const unicos = new Map();
    for (const fila of filasRegion) {
      const valor = fila[campo.key];
      const clave = claveFiltro(valor);
      if (unicos.has(clave)) continue;
      const item = catalogos[campo.catalogo]?.get(valor);
      const detalle = item?.detalle || (campo.catalogo === 'tipos' ? catalogos.categorias?.get(item?.padre)?.etiqueta
        : campo.catalogo === 'subtipos' ? catalogos.tipos?.get(item?.padre)?.etiqueta : null);
      unicos.set(clave, { clave, etiqueta: mostrar(campo, valor, catalogos) || '(Vacío)', detalle });
    }
    return [...unicos.values()].sort((a, b) => collator.compare(a.etiqueta, b.etiqueta));
  }, [menu, filasRegion, catalogos]);
  const filas = useMemo(() => {
    const campos = tablaActual.campos;
    const criterio = normal(busqueda.trim());
    const campoOrden = campos.find(campo => campo.key === orden.campo) || campos[0];
    const valor = (campo, fila) => {
      const dato = mostrar(campo, fila[campo.key], catalogos);
      return campo.key === 'codigo_distrito' ? `${dato} ${catalogos.distritos?.get(fila.codigo_distrito)?.detalle || ''}` : dato;
    };
    return filasRegion.filter(fila => (!propietario || !foco || String(fila[propietario.key]) === foco) &&
      (!pendientes || fila.id_producto == null) && coincideFiltros(fila, filtros) &&
      (!criterio || campos.some(campo => normal(valor(campo, fila)).includes(criterio))))
      .sort((a, b) => collator.compare(valor(campoOrden, a), valor(campoOrden, b)) * (orden.inverso ? -1 : 1));
  }, [filasRegion, tablaActual, catalogos, pendientes, propietario, foco, busqueda, orden, filtros]);
  const ocupado = guardando || saliendo || !!borrador || !!observacion;
  const numeroFiltros = Object.keys(filtros).length;
  const recuento = filas.length === datos.filas.length
    ? `${filas.length} ${filas.length === 1 ? 'fila' : 'filas'}`
    : `${filas.length} de ${datos.filas.length} filas`;

  function elegirSeccion(nombre) {
    if (nombre === seccion) return;
    setMenu(null);
    setEdicion(null);
    setInstruccionesAbiertas(nombre === 'instrucciones');
    if (nombre === 'instrucciones') return;
    if (nombre !== seccionTabla) {
      elegirTabla(nombre === 'avance' ? 'avance' : nombre === 'catalogos' ? 'catalogo_regiones' : ultimaTablaEdicion.current);
    } else if (nombre === 'avance') cargar('avance', true);
  }

  function elegirTabla(nombre) {
    if (nombre === tabla || guardando) return;
    if (nombre !== 'avance' && !tablas[nombre].catalogoVista) ultimaTablaEdicion.current = nombre;
    ++solicitud.current;
    if (cuadricula.current) cuadricula.current.scrollLeft = 0;
    setTabla(nombre);
    if (entidad !== (tablas[nombre].entidad || nombre)) setFoco('');
    setDatos(vacio);
    setEstado('cargando');
    setBusqueda('');
    setPendientes(false);
    setFiltros({});
    setMenu(null);
    setOrden({ campo: 'nombre', inverso: false });
    setEdicion(null);
    setBorrador(null);
    setMensaje(null);
  }

  async function descargarExcel() {
    setExportando(true);
    try {
      const { default: escribirExcel } = await import('write-excel-file/browser');
      const encabezados = visibles.map(campo => ({ value: campo.label, fontWeight: 'bold' }));
      const registros = filas.map(fila => visibles.map(campo => celdaExcel(campo, fila[campo.key], catalogos)));
      await escribirExcel([encabezados, ...registros], {
        fileName: `sigtur-${tabla.replaceAll('_', '-')}.xlsx`,
        sheet: tablaActual.titulo.slice(0, 31),
        columns: visibles.map(campo => ({ width: Math.max(Math.ceil(campo.ancho / 7), campo.label.length + 2) })),
        dateFormat: 'yyyy-mm-dd',
        stickyRowsCount: 1,
      });
    } catch {
      setMensaje({ error: true, texto: `No se pudo descargar la vista de ${tablaActual.titulo} en Excel.` });
    } finally {
      setExportando(false);
    }
  }

  function cambiarBorrador(key, valor) {
    setBorrador(actual => ({ ...actual, [key]: valor,
      ...(key === 'id_categoria' ? { id_tipo: null, id_subtipo: null } : {}),
      ...(key === 'id_tipo' ? { id_subtipo: null } : {}),
      ...(tabla === 'recursos' && key === 'id_destino' ? { id_producto: null } : {}),
    }));
  }

  function aplicarFiltro(valores) {
    const campo = menu.campo.key;
    const todos = valores && opcionesFiltro.every(v => valores.has(v.clave));
    setFiltros(actual => {
      const nuevos = { ...actual };
      if (valores && !todos) nuevos[campo] = valores;
      else delete nuevos[campo];
      return nuevos;
    });
    setMenu(null);
  }

  function guardarCelda() {
    if (edicion) guardar(edicion.id, { [edicion.campo]: edicion.valor }, edicion.anterior, edicion.version);
  }

  async function guardar(id, cambios, anterior, version, accion = 'guardar') {
    if (guardando) return;
    setCambioPendiente({ id, cambios });
    setMensaje(null);
    try {
      await api('/api/tabla', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tabla, id, cambios, anterior, version, accion }),
      });
      setEdicion(null);
      setBorrador(null);
      setObservacion(null);
      setListaAbierta(null);
      setMensaje({ error: false, texto: accion === 'quitar' ? 'Observación retirada.' : id == null ? 'Fila agregada.' : 'Cambio guardado.' });
      await cargar(tabla);
    } catch (error) {
      setMensaje({ error: true, texto: error.message });
    } finally {
      setCambioPendiente(null);
    }
  }

  async function salir() {
    if (ocupado) return;
    setSaliendo(true);
    try {
      await api('/api/sesion', { method: 'DELETE' });
      window.location.replace('/ingresar');
    } catch (error) {
      setMensaje({ error: true, texto: error.message });
      setSaliendo(false);
    }
  }

  return <>
    <header className="topbar">
      <div className="top-content">
        <div className="wordmark"><strong>SIGTUR</strong><span>Inventario turístico</span></div>
        <div className="acciones-cabecera">
          <span className="connection">
            {estado === 'conectado' ? 'PostgreSQL conectado' : estado === 'cargando' ? 'Conectando' : 'Conexión pendiente'}</span>
          <button type="button" className="cerrar-sesion" disabled={ocupado} onClick={salir}>
            {saliendo ? 'Cerrando…' : 'Cerrar sesión'}
          </button>
        </div>
      </div>
    </header>
    <main>
      <nav className="section-nav" aria-label="Secciones del inventario">
        {[
          ['edicion', 'Edición'],
          ['avance', 'Avance'],
          ['instrucciones', 'Instrucciones'],
          // ['catalogos', 'Catálogos de validación'],
        ].map(([key, titulo]) =>
          <button key={key} type="button" disabled={ocupado} aria-current={seccion === key ? 'page' : undefined}
            onClick={() => elegirSeccion(key)}>{titulo}</button>)}
      </nav>
      {seccion === 'edicion' && <div className="table-navigation">
        <GrupoPestanas titulo="Entidad" pestanas={pestanasEdicion} activa={entidad} ocupado={ocupado} elegir={elegirTabla} />
        {/* <SelectorTabla entidad={entidad} tabla={tabla} ocupado={ocupado} elegir={elegirTabla} /> */}
        {propietario && <label>{propietario.label}
          <select aria-label={`Filtrar por ${propietario.label.toLowerCase()}`} value={foco} disabled={ocupado || estado !== 'conectado'} onChange={e => setFoco(e.target.value)}>
            <option value="">Todos</option>
            {propietariosRegion.map(item => <option key={item.valor} value={item.valor}>
              {item.etiqueta}{item.detalle && ` · ${item.detalle}`}
            </option>)}
          </select>
        </label>}
      </div>}
      {seccion === 'catalogos' && <div className="table-navigation"><label>Catálogo
        <select aria-label="Catálogo" disabled={ocupado} value={tabla} onChange={e => elegirTabla(e.target.value)}>
          {pestanasCatalogo.map(([key, item]) => <option key={key} value={key}>{item.titulo}</option>)}
        </select>
      </label></div>}
      <LeyendaColumnas />
      {instruccionesAbiertas ? instrucciones : <section aria-labelledby="titulo-tabla">
        <div className="heading">
          <div>
            <h1 id="titulo-tabla">{tablaActual.titulo}</h1>
            {tabla === 'destinos' && <p>Para validar esta tabla las fuentes son Anexo 2 y Anexo 4</p>}
            {tabla === 'recursos' && <p>Las filas de esta tabla no necesitan ser validadas. Solo actualízalas si necesitas cambiar la asignación de Producto o Destino.</p>}
            {tabla === 'avance' ? <p>Consulta el estado de revisión de cada registro.</p> :
              <p>{estado === 'conectado' ? recuento : 'Inventario SIGTUR'}</p>}
          </div>
          {borrador ? <div className="row-actions">
            <button type="button" className="secondary" disabled={guardando} onClick={() => setBorrador(null)}>Cancelar</button>
            <button type="button" className="primary" disabled={guardando} onClick={() => guardar(null, borrador)}>
              {guardando ? 'Guardando…' : 'Guardar fila'}
            </button>
          </div> : tablaActual.alta !== false && <button type="button" className="primary" disabled={estado !== 'conectado' || ocupado}
            onClick={() => { setMensaje(null); if (usaFormulario) setObservacion({ fila: null,
              inicial: propietario && foco ? { [propietario.key]: foco } : {} }); else setBorrador({}); }}>Agregar fila</button>}
        </div>
        <div className="grid-card">
          <div className="toolbar">
            <label className="region-filter">Región
              <select aria-label="Región del filtro" value={region} disabled={estado !== 'conectado' || ocupado}
                onChange={e => { setRegion(e.target.value); setFoco(''); }}>
                <option value="">Todas las regiones</option>
                {(datos.catalogos.regiones || []).map(r => <option key={r.valor} value={r.valor}>{r.etiqueta}</option>)}
              </select>
            </label>
            <label className="search">
              <input type="search" aria-label="Buscar registros" placeholder="Buscar en la tabla…" value={busqueda}
                disabled={ocupado} onChange={e => setBusqueda(e.target.value)} />
            </label>
            {tabla === 'recursos' && <button type="button" className="secondary" aria-pressed={pendientes} disabled={ocupado}
              onClick={() => setPendientes(!pendientes)}>Sin producto</button>}
            <button type="button" className="secondary" disabled={ocupado || estado === 'cargando'}
              onClick={() => { setMensaje(null); cargar(tabla, true); }}>Actualizar</button>
            {numeroFiltros > 0 && <button type="button" className="secondary" disabled={ocupado}
              onClick={() => setFiltros({})}>Quitar filtros de columna ({numeroFiltros})</button>}
            {edicion && <div ref={accionesCelda} className="row-actions">
              <button type="button" className="primary" disabled={guardando} onClick={guardarCelda}>
                {guardando ? 'Guardando…' : 'Guardar celda'}
              </button>
              <button type="button" className="secondary" disabled={guardando} onClick={() => setEdicion(null)}>Cancelar</button>
            </div>}
            <button type="button" className="secondary" onClick={descargarExcel}
              disabled={!descargaExcelHabilitada || estado !== 'conectado' || ocupado || exportando}>
              {exportando ? 'Preparando Excel…' : 'Descargar Excel'}
            </button>
            <button type="button" className="secondary" aria-pressed={ajustarTexto}
              onClick={alternarAjusteTexto}>Ajustar texto</button>
            <details className="column-menu">
              <summary className="secondary">Columnas</summary>
              <div className="columns-panel">
                {tablaActual.campos.map(campo => <label key={campo.key}>
                  <input type="checkbox" checked={visibles.includes(campo)}
                    disabled={campo.key === 'nombre' || edicion?.campo === campo.key || (borrador && (campo.obligatorio || campo.crear))}
                    onChange={e => setOcultas(prev => ({ ...prev, [tabla]: { ...prev[tabla], [campo.key]: !e.target.checked } }))} />
                  {campo.label}
                </label>)}
              </div>
            </details>
          </div>
          {mensaje && <div className={`notice ${mensaje.error ? 'error' : 'success'}`} role={mensaje.error ? 'alert' : 'status'}>
            {mensaje.texto}
            <button type="button" onClick={() => setMensaje(null)} aria-label="Cerrar aviso">Cerrar</button>
          </div>}
          {tabla === 'avance' && estado === 'conectado' && <>
            <ResumenAvance filas={filasRegion} />
            <h2 className="titulo-detalle-avance">Detalle por registro</h2>
          </>}
          <div ref={cuadricula} className="scroll-grid" data-texto-ajustado={ajustarTexto || undefined}
            tabIndex={0} aria-label={`Cuadrícula de ${tablaActual.titulo}`}>
            <table aria-label={tablaActual.titulo} aria-rowcount={filas.length + (borrador ? 2 : 1)}
              style={{ width: `${visibles.reduce((ancho, campo) => ancho + campo.ancho, 0)}px` }}>
              <colgroup>{visibles.map(campo => <col key={campo.key} style={{ width: `${campo.ancho}px` }} />)}</colgroup>
              <thead><tr>{visibles.map(campo => <th key={campo.key} scope="col" data-editable={columnaEditable(campo) || undefined}
                data-asignacion={campo.tablaAsignacion} data-validacion={campo.casillaValidacion}
                aria-description={campo.tablaAsignacion ? `Asignación en ${tablas[campo.tablaAsignacion].titulo}` :
                  columnaEditable(campo) ? 'Columna editable' : undefined} aria-sort={orden.campo === campo.key
                ? orden.inverso ? 'descending' : 'ascending' : 'none'}>
                <button type="button" className="sort-column" disabled={ocupado}
                  aria-describedby={campo.notaAsignacion ? 'nota-asignacion-destino' : undefined}
                  onClick={() => setOrden({ campo: campo.key, inverso: orden.campo === campo.key && !orden.inverso })}>
                  {columnaEditable(campo) && <span className="marca-editable" aria-hidden="true">✎</span>}
                  {campo.label}{campo.notaAsignacion && <sup aria-hidden="true">*</sup>}
                  {orden.campo === campo.key && <span className="sort" aria-hidden="true">{orden.inverso ? 'Z–A' : 'A–Z'}</span>}
                </button>
                <div className="controles-columna">
                  <button type="button" className="filter-column" aria-label={`Filtrar por ${campo.label.toLowerCase()}`}
                    aria-haspopup="dialog" aria-expanded={menu?.campo.key === campo.key} data-active={Object.hasOwn(filtros, campo.key)}
                    disabled={estado !== 'conectado' || ocupado}
                    onClick={e => setMenu({ campo, ancla: e.currentTarget })}>
                    {Object.hasOwn(filtros, campo.key) ? 'Filtrado' : 'Filtrar'}
                  </button>
                  {campo.fuentesPdf && <FuentesColumna campo={campo} />}
                </div>
              </th>)}</tr></thead>
                {borrador && <tbody><tr className="draft" key="nueva" onKeyDown={e => {
                  if (e.key === 'Escape' && !guardando) setBorrador(null);
                }}>{visibles.map(campo => <td key={campo.key} data-editable={!campo.lectura || campo.crear || undefined}
                  data-asignacion={campo.crear ? undefined : campo.tablaAsignacion} data-validacion={campo.casillaValidacion}>
                  <CeldaNueva campo={campo} fila={borrador} catalogos={datos.catalogos} cambiar={cambiarBorrador} />
                </td>)}</tr></tbody>}
                <FilasContinuas filas={filas} columnas={visibles.length} cuadricula={cuadricula} ajustarTexto={ajustarTexto} editandoEnLinea={!!edicion || !!borrador}>
                  {(fila, indice) => <tr key={fila[tablaActual.pk]} aria-rowindex={indice + (borrador ? 3 : 2)}>{visibles.map(campo => {
                  const id = fila[tablaActual.pk];
                  if (campo.casillaValidacion) {
                    const pendiente = cambioPendiente?.id === id ? cambioPendiente.cambios.validado : undefined;
                    return <td key={campo.key} data-validacion><label className="casilla-validacion">
                      <input type="checkbox" aria-label={`Validado para ${fila.nombre}`} checked={pendiente ?? (fila.validado === true)}
                        disabled={ocupado || estado !== 'conectado'}
                        onChange={e => guardar(id, { validado: e.target.checked }, fila.validado, fila.version)} />
                    </label></td>;
                  }
                  if (campo.lista || campo.editorLista || campo.detallePopup) {
                    const accion = campo.lista || campo.detallePopup ? 'Ver' : 'Editar';
                    return <td key={campo.key} data-editable={columnaEditable(campo) || undefined} data-asignacion={campo.tablaAsignacion}>
                      <button type="button" className="secondary ver-lista"
                      aria-label={`${accion} ${campo.label.toLowerCase()} de ${fila.nombre}`} aria-haspopup="dialog"
                      disabled={ocupado} onClick={() => { setMensaje(null); setListaAbierta({ fila, campo }); }}>{accion}</button>
                      {campo.detallePopup && <span className="resumen-centro">{fila[campo.key]}</span>}</td>;
                  }
                  const valor = mostrar(campo, fila[campo.key], catalogos);
                  const editando = edicion?.id === id && edicion?.campo === campo.key;
                  const etiqueta = campo.key === 'es_principal' && fila[campo.key]
                    ? <span className="principal">Sí</span> : valor || <span className="empty">—</span>;
                  return <td key={campo.key} ref={editando ? celdaActiva : null} data-editable={columnaEditable(campo) || undefined} data-asignacion={campo.tablaAsignacion}
                    className={`${campo.key === 'nombre' ? 'name-cell' : ''} ${editando ? 'editing' : ''}`}>
                    {editando ? <CeldaEnEdicion campo={campo} fila={fila} catalogos={datos.catalogos} valor={edicion.valor}
                      acciones={accionesCelda}
                      cambiar={valor => setEdicion(actual => ({ ...actual, valor }))} guardar={guardarCelda} /> : campo.lectura ?
                      <span className="static-cell" title={valor}>{etiqueta}</span> :
                      <button type="button" className="edit-cell" disabled={ocupado} title={valor || 'Editar celda'}
                        aria-label={`Editar ${campo.label.toLowerCase()} de ${fila.nombre || tablaActual.titulo}`} onClick={() => {
                          setMensaje(null);
                          if (usaFormulario) setObservacion({ fila });
                          else setEdicion({ id, campo: campo.key, valor: fila[campo.key], anterior: fila[campo.key], version: fila.version });
                        }}>{etiqueta}</button>}
                  </td>;
                })}</tr>}</FilasContinuas>
                {!borrador && !filas.length && <tbody><tr><td colSpan={visibles.length} className="empty-state">
                  <span>{estado === 'cargando' ? 'Cargando registros…' : estado === 'error' ? 'La tabla está pendiente de conexión.' : 'No hay registros para mostrar.'}</span>
                  {estado === 'error' && <button type="button" className="secondary" onClick={() => { setMensaje(null); cargar(tabla, true); }}>Reintentar</button>}
                </td></tr></tbody>}
            </table>
          </div>
          {tabla === 'destinos' && <p id="nota-asignacion-destino" className="nota-asignacion">
            * Si la asignación es incorrecta, corrige el atractivo principal en <strong>{tablas.principales.titulo}</strong> o el centro de soporte en <strong>{tablas.centros.titulo}</strong>.
          </p>}
          <footer className="grid-footer">
            {soloLectura && <span>Solo lectura</span>}
            {estado === 'conectado' && <span aria-live="polite">{recuento}</span>}
          </footer>
        </div>
      </section>}
    </main>
    {listaAbierta && <Popup {...listaAbierta} id={listaAbierta.fila[tablaActual.pk]} catalogos={datos.catalogos}
      guardar={guardar} guardando={guardando} mensaje={mensaje} cerrar={() => setListaAbierta(null)} />}
    {menu && <FiltroColumna campo={menu.campo} ancla={menu.ancla} valores={opcionesFiltro}
      filtro={filtros[menu.campo.key]} cerrar={() => setMenu(null)} aplicar={aplicarFiltro} />}
    {observacion && <FormularioObservacion tabla={tabla} original={observacion.fila} inicial={observacion.inicial} catalogos={datos.catalogos}
      guardando={guardando} mensaje={mensaje} cerrar={() => setObservacion(null)} guardar={guardar} />}
  </>;
}
