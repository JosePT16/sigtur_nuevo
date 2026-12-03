import { ErrorDeDatos } from '../../../lib/db';
import { guardarFila, leerTabla } from '../../../lib/datos';
import { mismoOrigen, sesionValida, sinCache } from '../../../lib/sesion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function respuesta(datos, status = 200) {
  return Response.json(datos, { status, headers: sinCache });
}

function respuestaError(error) {
  if (error instanceof ErrorDeDatos) return respuesta({ error: error.message }, error.status);
  switch (error.code) {
    case '28P01': case '3D000': case 'ECONNREFUSED': case 'ETIMEDOUT':
      return respuesta({ error: 'No se pudo conectar a PostgreSQL.' }, 503);
    case '23503':
      return respuesta({ error: 'Revisa los valores del catálogo. El tipo, subtipo o destino no coincide con la relación elegida.' }, 422);
    case '23505':
      return respuesta({ error: 'Ya existe un registro con ese código o relación.' }, 409);
    case '23514':
      return respuesta({ error: error.message.startsWith('Los productos del atractivo principal')
        ? 'El producto del atractivo principal debe pertenecer a su destino.' : 'Los valores no cumplen las reglas de la tabla.' }, 422);
    case '22003': case '22007': case '22008': case '22P02':
      return respuesta({ error: 'Revisa el formato de la fecha o el número ingresado.' }, 422);
    default:
      console.error('Error de datos SIGTUR', error.code || error.name);
      return respuesta({ error: 'No se pudo completar la operación con PostgreSQL.' }, 500);
  }
}

export async function GET(request) {
  try {
    if (!await sesionValida()) return respuesta({ error: 'Inicia sesión para acceder a SIGTUR.' }, 401);
    return respuesta(await leerTabla(new URL(request.url).searchParams.get('tabla')));
  } catch (error) {
    return respuestaError(error);
  }
}

export async function POST(request) {
  try {
    if (!await sesionValida()) return respuesta({ error: 'Inicia sesión para acceder a SIGTUR.' }, 401);
    if (request.headers.has('origin') && !mismoOrigen(request)) {
      throw new ErrorDeDatos('Origen de la solicitud inválido.', 403);
    }
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new ErrorDeDatos('Formato de solicitud inválido.');
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') throw new ErrorDeDatos('Formato de solicitud inválido.');
    return respuesta({ id: await guardarFila(body) });
  } catch (error) {
    return respuestaError(error);
  }
}
