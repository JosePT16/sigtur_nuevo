import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

export const LONGITUD_MINIMA = 12;
export const LONGITUD_MAXIMA = 256;
const formato = /^scrypt-v1\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;
const derivar = promisify(scrypt);
const opciones = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

export const formatoClaveValido = (valor) => typeof valor === 'string' && formato.test(valor);

export async function generarHash(clave) {
  const sal = randomBytes(16);
  const hash = await derivar(clave, sal, 32, opciones);
  return `scrypt-v1.${sal.toString('base64url')}.${hash.toString('base64url')}`;
}

export async function comprobarClave(clave, registro) {
  const partes = formato.exec(registro);
  if (!partes) return false;
  const sal = Buffer.from(partes[1], 'base64url');
  const esperado = Buffer.from(partes[2], 'base64url');
  const hash = await derivar(clave, sal, esperado.length, opciones);
  return timingSafeEqual(hash, esperado);
}
