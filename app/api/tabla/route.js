import { ErrorDeDatos } from '../../../lib/db';
import { guardarFila, leerDetalleCentro, leerDetallePrincipal, leerTabla } from '../../../lib/datos';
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
      if (error.constraint?.includes('producto') && error.table === 'recursos') {
        return respuesta({ error: 'El producto y sus recursos deben compartir destino. Revisa las asignaciones de esos recursos.' }, 422);
      }
      if (error.table === 'atractivo_principal_conectividad') {
        return respuesta({ error: 'Hay un tramo que vincula el centro y el atractivo en su destino actual. Revisa la conectividad.' }, 422);
      }
      return respuesta({ error: 'La relación no coincide con su catálogo o todavía tiene registros vinculados.' }, 422);
    case '23505':
      return respuesta({ error: 'Ya existe un registro con ese código o relación.' }, 409);
    case '23514': case '23502':
      return respuesta({ error: 'Los valores no cumplen las reglas de la tabla.' }, 422);
    case '22003': case '22007': case '22008': case '22P02':
      return respuesta({ error: 'Revisa el formato de la fecha o el número ingresado.' }, 422);
    case '40001': case '40P01':
      return respuesta({ error: 'Otra edición coincidió con la tuya. Actualiza la tabla y vuelve a guardar.' }, 409);
    default:
      console.error('Error de datos SIGTUR', error.code || error.name);
      return respuesta({ error: 'No se pudo completar la operación con PostgreSQL.' }, 500);
  }
}

export async function GET(request) {
  try {
    if (!await sesionValida()) return respuesta({ error: 'Inicia sesión para acceder a SIGTUR.' }, 401);
    const params = new URL(request.url).searchParams;
    const tabla = params.get('tabla');
    if (params.has('centro')) return respuesta(await leerDetalleCentro(tabla, params.get('centro')));
    if (params.has('principal')) return respuesta(await leerDetallePrincipal(tabla, params.get('principal')));
    return respuesta(await leerTabla(tabla));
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
