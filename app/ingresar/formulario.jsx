'use client';

import { useState } from 'react';

export default function FormularioAcceso({ configurado }) {
  const [clave, setClave] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function ingresar(evento) {
    evento.preventDefault();
    if (enviando) return;
    setEnviando(true);
    setMensaje('');
    try {
      const respuesta = await fetch('/api/sesion', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clave }),
      });
      const datos = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) throw new Error(datos.error || 'No se pudo iniciar sesión.');
      window.location.replace('/');
    } catch (error) {
      setClave('');
      setMensaje(error.message || 'No se pudo iniciar sesión.');
      setEnviando(false);
    }
  }

  if (!configurado) return <p role="status">El acceso está pendiente de configuración.</p>;

  return <form className="form-acceso" method="post" onSubmit={ingresar}>
    <label htmlFor="clave-sigtur">Contraseña compartida</label>
    <input id="clave-sigtur" type="password" autoComplete="current-password" maxLength={256}
      value={clave} onChange={evento => setClave(evento.target.value)} required />
    {mensaje && <p className="error-acceso" role="alert">{mensaje}</p>}
    <button type="submit" className="primary" disabled={enviando}>{enviando ? 'Ingresando…' : 'Ingresar'}</button>
  </form>;
}
