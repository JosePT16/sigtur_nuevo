import { comprobarClave, LONGITUD_MAXIMA } from '../../../lib/clave.mjs';
import {
  cerrarSesion, claveOrigen, configuracionAcceso, iniciarSesion, limpiarIntentos,
  mismoOrigen, reservarIntento, sinCache, VENTANA_INTENTOS,
} from '../../../lib/sesion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function respuesta(datos, status = 200, headers = {}) {
  return Response.json(datos, { status, headers: { ...sinCache, ...headers } });
}

export async function POST(request) {
  if (!mismoOrigen(request)) return respuesta({ error: 'Origen de la solicitud inválido.' }, 403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return respuesta({ error: 'Formato de solicitud inválido.' }, 400);
  }
  const config = configuracionAcceso();
  if (!config) return respuesta({ error: 'El acceso está pendiente de configuración.' }, 503);
  const datos = await request.json().catch(() => null);
  const clave = datos?.clave;
  if (typeof clave !== 'string' || !clave.length || clave.length > LONGITUD_MAXIMA) {
    return respuesta({ error: 'Ingresa una contraseña válida.' }, 400);
  }

  try {
    const origen = claveOrigen(request, config);
    if (!await reservarIntento(origen)) {
      return respuesta({ error: 'Demasiados intentos. Vuelve a intentar dentro de 10 minutos.' }, 429,
        { 'Retry-After': String(VENTANA_INTENTOS) });
    }
    if (!await comprobarClave(clave, config.hash)) return respuesta({ error: 'Contraseña incorrecta.' }, 401);
    await limpiarIntentos(origen);
    await iniciarSesion(config);
    return respuesta({ ok: true });
  } catch (error) {
    console.error('Error de acceso SIGTUR', error.code || error.name);
    return respuesta({ error: 'El acceso no está disponible en este momento.' }, 503);
  }
}

export async function DELETE(request) {
  if (!mismoOrigen(request)) return respuesta({ error: 'Origen de la solicitud inválido.' }, 403);
  await cerrarSesion();
  return respuesta({ ok: true });
}
