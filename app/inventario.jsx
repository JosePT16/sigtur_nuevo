'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { claveFiltro, coincideFiltros, opciones, tablas } from '../lib/tablas';

const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
const vacio = { filas: [], catalogos: {} };
const normal = (value) => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const pestanasVisibles = Object.entries(tablas).filter(([, item]) => !item.oculta);
const pestanasEdicion = pestanasVisibles.filter(([, item]) => !item.verificacion);
const pestanasVerificacion = pestanasVisibles.filter(([, item]) => item.verificacion);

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
  const item = campo.valores?.find(opcion => opcion.valor === valor) || catalogos[campo.catalogo]?.get(valor);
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
  const filas = buscar && buscarNormal ? posibles.filter(item => item.valor === valor ||
    normal(`${item.etiqueta} ${item.detalle || ''} ${item.valor}`).includes(buscarNormal)) : posibles;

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
    </div>;
  }
  return <input aria-label={campo.label} autoFocus={enfoque} type={campo.tipo === 'fecha' ? 'date' : 'text'}
    inputMode={['entero', 'ubigeo_region'].includes(campo.tipo) ? 'numeric' : undefined}
    placeholder={campo.tipo === 'ubigeo_region' ? 'Ej. 11' : campo.label} value={valor ?? ''}
    onChange={e => cambiar(e.target.value)} />;
}

function CeldaEnEdicion({ campo, fila, catalogos, valor, cambiar, guardar, cancelar }) {
  return <div className="cell-editor" onKeyDown={e => {
    if (e.key === 'Escape') { e.stopPropagation(); cancelar(); }
    if (e.key === 'Enter' && e.target.tagName !== 'SELECT' && e.target.type !== 'search') {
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

function GrupoPestanas({ titulo, pestanas, activa, ocupado, elegir, verificacion = false }) {
  return <div className={`tab-group${verificacion ? ' verification-group' : ''}`}>
    <p className="tab-group-label">{titulo}</p>
    <nav className="tabs" aria-label={titulo}>
      {pestanas.map(([key, item]) => <button key={key} type="button" disabled={ocupado}
        aria-current={key === activa ? 'page' : undefined} onClick={() => elegir(key)}>
        {item.titulo}
      </button>)}
    </nav>
  </div>;
}

export default function Inventario() {
  const [tabla, setTabla] = useState('atractivos');
  const [estado, setEstado] = useState('cargando');
  const [datos, setDatos] = useState(vacio);
  const [mensaje, setMensaje] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [pendientes, setPendientes] = useState(false);
  const [orden, setOrden] = useState({ campo: 'nombre', inverso: false });
  const [ocultas, setOcultas] = useState({});
  const [filtros, setFiltros] = useState({});
  const [menu, setMenu] = useState(null);
  const [edicion, setEdicion] = useState(null);
  const [borrador, setBorrador] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const [exportando, setExportando] = useState(false);
  const solicitud = useRef(0);
  const cuadricula = useRef(null);
  const tablaActual = tablas[tabla];
  const soloLectura = tablaActual.campos.every(campo => campo.lectura);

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
    if (cuadricula.current) cuadricula.current.scrollTop = 0;
  }, [tabla, busqueda, pendientes, orden, filtros]);

  const catalogos = useMemo(() => Object.fromEntries(Object.entries(datos.catalogos)
    .map(([key, items]) => [key, new Map(items.map(item => [item.valor, item]))])), [datos.catalogos]);
  const visibles = tablaActual.campos.filter(campo => !ocultas[tabla]?.[campo.key] ||
    (borrador && (campo.obligatorio || campo.crear)));
  const opcionesFiltro = useMemo(() => {
    if (!menu) return [];
    const { campo } = menu;
    const unicos = new Map();
    for (const fila of datos.filas) {
      const valor = fila[campo.key];
      const clave = claveFiltro(valor);
      if (unicos.has(clave)) continue;
      const item = catalogos[campo.catalogo]?.get(valor);
      const detalle = item?.detalle || (campo.catalogo === 'tipos' ? catalogos.categorias?.get(item?.padre)?.etiqueta
        : campo.catalogo === 'subtipos' ? catalogos.tipos?.get(item?.padre)?.etiqueta : null);
      unicos.set(clave, { clave, etiqueta: mostrar(campo, valor, catalogos) || '(Vacío)', detalle });
    }
    return [...unicos.values()].sort((a, b) => collator.compare(a.etiqueta, b.etiqueta));
  }, [menu, datos.filas, catalogos]);
  const filas = useMemo(() => {
    const campos = tablaActual.campos;
    const criterio = normal(busqueda.trim());
    const campoOrden = campos.find(campo => campo.key === orden.campo) || campos[1];
    const valor = (campo, fila) => {
      const dato = mostrar(campo, fila[campo.key], catalogos);
      return campo.key === 'codigo_distrito' ? `${dato} ${catalogos.distritos?.get(fila.codigo_distrito)?.detalle || ''}` : dato;
    };
    return datos.filas.filter(fila => (!pendientes || fila.id_producto == null) && coincideFiltros(fila, filtros) &&
      (!criterio || campos.some(campo => normal(valor(campo, fila)).includes(criterio))))
      .sort((a, b) => collator.compare(valor(campoOrden, a), valor(campoOrden, b)) * (orden.inverso ? -1 : 1));
  }, [datos.filas, tablaActual, catalogos, pendientes, busqueda, orden, filtros]);
  const ocupado = guardando || saliendo || !!edicion || !!borrador;
  const numeroFiltros = Object.keys(filtros).length;
  const recuento = filas.length === datos.filas.length
    ? `${filas.length} ${filas.length === 1 ? 'fila' : 'filas'}`
    : `${filas.length} de ${datos.filas.length} filas`;

  function elegirTabla(nombre) {
    if (nombre === tabla || guardando) return;
    ++solicitud.current;
    if (cuadricula.current) cuadricula.current.scrollLeft = 0;
    setTabla(nombre);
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
        sheet: tablaActual.titulo,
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
    if (edicion) guardar(edicion.id, { [edicion.campo]: edicion.valor }, edicion.anterior);
  }

  async function guardar(id, cambios, anterior) {
    if (guardando) return;
    setGuardando(true);
    setMensaje(null);
    try {
      await api('/api/tabla', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tabla, id, cambios, anterior }),
      });
      setEdicion(null);
      setBorrador(null);
      setMensaje({ error: false, texto: id == null ? 'Fila agregada.' : 'Cambio guardado.' });
      await cargar(tabla);
    } catch (error) {
      setMensaje({ error: true, texto: error.message });
    } finally {
      setGuardando(false);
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
      <div className="tab-groups">
        <GrupoPestanas titulo="Edición" pestanas={pestanasEdicion} activa={tabla} ocupado={ocupado} elegir={elegirTabla} />
        <GrupoPestanas titulo="Verificación" pestanas={pestanasVerificacion} activa={tabla} ocupado={ocupado}
          elegir={elegirTabla} verificacion />
      </div>
      <section aria-labelledby="titulo-tabla">
        <div className="heading">
          <div>
            <h1 id="titulo-tabla">{tablaActual.titulo}</h1>
            <p>{estado === 'conectado' ? `${datos.filas.length.toLocaleString('es-PE')} registros` : 'Inventario SIGTUR'}</p>
          </div>
          {borrador ? <div className="row-actions">
            <button type="button" className="secondary" disabled={guardando} onClick={() => setBorrador(null)}>Cancelar</button>
            <button type="button" className="primary" disabled={guardando} onClick={() => guardar(null, borrador)}>
              {guardando ? 'Guardando…' : 'Guardar fila'}
            </button>
          </div> : tablaActual.alta !== false && <button type="button" className="primary" disabled={estado !== 'conectado' || ocupado}
            onClick={() => { setMensaje(null); setBorrador({}); }}>Agregar fila</button>}
        </div>
        <div className="grid-card">
          <div className="toolbar">
            <label className="search">
              <input type="search" aria-label="Buscar registros" placeholder="Buscar en la tabla…" value={busqueda}
                disabled={ocupado} onChange={e => setBusqueda(e.target.value)} />
            </label>
            {tabla === 'atractivos' && <button type="button" className="secondary" aria-pressed={pendientes} disabled={ocupado}
              onClick={() => setPendientes(!pendientes)}>Sin producto</button>}
            {numeroFiltros > 0 && <button type="button" className="secondary" disabled={ocupado}
              onClick={() => setFiltros({})}>Quitar filtros de columna ({numeroFiltros})</button>}
            {edicion && <div className="row-actions">
              <button type="button" className="primary" disabled={guardando} onClick={guardarCelda}>
                {guardando ? 'Guardando…' : 'Guardar celda'}
              </button>
              <button type="button" className="secondary" disabled={guardando} onClick={() => setEdicion(null)}>Cancelar</button>
            </div>}
            <button type="button" className="secondary" onClick={descargarExcel}
              disabled={estado !== 'conectado' || ocupado || exportando}>
              {exportando ? 'Preparando Excel…' : 'Descargar Excel'}
            </button>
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
          <div ref={cuadricula} className="scroll-grid" tabIndex={0} aria-label={`Cuadrícula de ${tablaActual.titulo}`}>
            <table aria-label={tablaActual.titulo} style={{ width: `${visibles.reduce((ancho, campo) => ancho + campo.ancho, 0)}px` }}>
              <colgroup>{visibles.map(campo => <col key={campo.key} style={{ width: `${campo.ancho}px` }} />)}</colgroup>
              <thead><tr>{visibles.map(campo => <th key={campo.key} scope="col" aria-sort={orden.campo === campo.key
                ? orden.inverso ? 'descending' : 'ascending' : 'none'}>
                <button type="button" className="sort-column" disabled={ocupado}
                  onClick={() => setOrden({ campo: campo.key, inverso: orden.campo === campo.key && !orden.inverso })}>
                  {campo.label}{orden.campo === campo.key && <span className="sort" aria-hidden="true">{orden.inverso ? 'Z–A' : 'A–Z'}</span>}
                </button>
                <button type="button" className="filter-column" aria-label={`Filtrar por ${campo.label.toLowerCase()}`}
                  aria-haspopup="dialog" aria-expanded={menu?.campo.key === campo.key} data-active={Object.hasOwn(filtros, campo.key)}
                  disabled={estado !== 'conectado' || ocupado}
                  onClick={e => setMenu({ campo, ancla: e.currentTarget })}>
                  {Object.hasOwn(filtros, campo.key) ? 'Filtrado' : 'Filtrar'}
                </button>
              </th>)}</tr></thead>
              <tbody>
                {borrador && <tr className="draft" key="nueva" onKeyDown={e => {
                  if (e.key === 'Escape' && !guardando) setBorrador(null);
                }}>{visibles.map(campo => <td key={campo.key}>
                  <CeldaNueva campo={campo} fila={borrador} catalogos={datos.catalogos} cambiar={cambiarBorrador} />
                </td>)}</tr>}
                {filas.map(fila => <tr key={fila[tablaActual.pk]}>{visibles.map(campo => {
                  const id = fila[tablaActual.pk];
                  const valor = mostrar(campo, fila[campo.key], catalogos);
                  const editando = edicion?.id === id && edicion?.campo === campo.key;
                  const etiqueta = campo.key === 'es_atractivo_principal' && fila[campo.key]
                    ? <span className="principal">Sí</span> : valor || <span className="empty">—</span>;
                  return <td key={campo.key} className={`${campo.key === 'nombre' ? 'name-cell' : ''} ${editando ? 'editing' : ''}`}>
                    {editando ? <CeldaEnEdicion campo={campo} fila={fila} catalogos={datos.catalogos} valor={edicion.valor}
                      cancelar={() => { if (!guardando) setEdicion(null); }}
                      cambiar={valor => setEdicion(actual => ({ ...actual, valor }))} guardar={guardarCelda} /> : campo.lectura ?
                      <span className="static-cell" title={valor}>{etiqueta}</span> :
                      <button type="button" className="edit-cell" disabled={ocupado} title={valor || 'Editar celda'}
                        aria-label={`Editar ${campo.label.toLowerCase()} de ${fila.nombre}`} onClick={() => {
                          setMensaje(null); setEdicion({ id, campo: campo.key, valor: fila[campo.key], anterior: fila[campo.key] });
                        }}>{etiqueta}</button>}
                  </td>;
                })}</tr>)}
                {!borrador && !filas.length && <tr><td colSpan={visibles.length} className="empty-state">
                  <span>{estado === 'cargando' ? 'Cargando registros…' : estado === 'error' ? 'La tabla está pendiente de conexión.' : 'No hay registros para mostrar.'}</span>
                  {estado === 'error' && <button type="button" className="secondary" onClick={() => { setMensaje(null); cargar(tabla, true); }}>Reintentar</button>}
                </td></tr>}
              </tbody>
            </table>
          </div>
          <footer className="grid-footer">
            <span>{soloLectura ? 'Solo lectura' : 'Selecciona una celda para editar.'}</span>
            {estado === 'conectado' && <span aria-live="polite">{recuento}</span>}
          </footer>
        </div>
      </section>
    </main>
    {menu && <FiltroColumna campo={menu.campo} ancla={menu.ancla} valores={opcionesFiltro}
      filtro={filtros[menu.campo.key]} cerrar={() => setMenu(null)} aplicar={aplicarFiltro} />}
  </>;
}
