import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { cookies } from 'next/headers';
import { formatoClaveValido } from './clave.mjs';
import { conexion } from './db';

const enProduccion = process.env.NODE_ENV === 'production';
const cookieNombre = enProduccion ? '__Host-sigtur-sesion' : 'sigtur-sesion';
const cookieOpciones = { httpOnly: true, secure: enProduccion, sameSite: 'lax', path: '/' };
const DURACION_SESION = 8 * 60 * 60;
export const VENTANA_INTENTOS = 10 * 60;
const LIMITE_INTENTOS = 6;
export const sinCache = { 'Cache-Control': 'private, no-store' };

export function configuracionAcceso() {
  const hash = process.env.SIGTUR_PASSWORD_HASH;
  const secreto = process.env.SIGTUR_SESSION_SECRET;
  if (!formatoClaveValido(hash) || !/^[A-Za-z0-9_-]{43}$/.test(secreto || '')) return null;
  return { hash, clave: Buffer.from(secreto, 'base64url') };
}

function firmaSesion(config, mensaje) {
  return createHmac('sha256', config.clave).update(`sesion:${config.hash}:${mensaje}`).digest();
}

export async function iniciarSesion(config) {
  const vence = Math.floor(Date.now() / 1000) + DURACION_SESION;
  const mensaje = `${vence}.${randomBytes(16).toString('base64url')}`;
  const firma = firmaSesion(config, mensaje).toString('base64url');
  (await cookies()).set(cookieNombre, `${mensaje}.${firma}`, { ...cookieOpciones, maxAge: DURACION_SESION });
}

export async function sesionValida() {
  const config = configuracionAcceso();
  if (!config) return false;
  const token = (await cookies()).get(cookieNombre)?.value || '';
  const partes = /^(\d{10,11})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!partes || Number(partes[1]) <= Math.floor(Date.now() / 1000)) return false;
  const esperada = firmaSesion(config, `${partes[1]}.${partes[2]}`);
  return timingSafeEqual(esperada, Buffer.from(partes[3], 'base64url'));
}

export async function cerrarSesion() {
  (await cookies()).set(cookieNombre, '', { ...cookieOpciones, maxAge: 0 });
}

export function mismoOrigen(request) {
  const origen = request.headers.get('origin');
  const host = request.headers.get('host') || new URL(request.url).host;
  return origen === `http://${host}` || origen === `https://${host}`;
}

export function claveOrigen(request, config) {
  const ip = process.env.VERCEL === '1' ? request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() : '';
  return createHmac('sha256', config.clave).update(`intentos:${isIP(ip || '') ? ip : 'local'}`).digest('hex');
}

export async function reservarIntento(origen) {
  const { rowCount } = await conexion().query(`INSERT INTO sigtur.intento_acceso AS actual (origen, vence, intentos)
    VALUES ($1, now() + $2 * interval '1 second', 1)
    ON CONFLICT (origen) DO UPDATE SET
      vence = CASE WHEN actual.vence <= now() THEN excluded.vence ELSE actual.vence END,
      intentos = CASE WHEN actual.vence <= now() THEN 1 ELSE actual.intentos + 1 END
    WHERE actual.vence <= now() OR actual.intentos < $3
    RETURNING intentos`, [origen, VENTANA_INTENTOS, LIMITE_INTENTOS]);
  return rowCount === 1;
}

export async function limpiarIntentos(origen) {
  await conexion().query('DELETE FROM sigtur.intento_acceso WHERE origen = $1 OR vence <= now()', [origen]);
}
