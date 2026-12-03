import { randomBytes } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { generarHash, LONGITUD_MAXIMA, LONGITUD_MINIMA } from '../lib/clave.mjs';

async function elegirClave() {
  if (!process.stdin.isTTY) throw new Error('Ejecuta este comando desde una terminal interactiva.');
  const salidaSilenciosa = new Writable({ write(_datos, _codificacion, terminar) { terminar(); } });
  const terminal = createInterface({ input: process.stdin, output: salidaSilenciosa, terminal: true });

  async function solicitar(mensaje) {
    process.stdout.write(mensaje);
    const valor = await terminal.question('');
    process.stdout.write('\n');
    return valor;
  }

  try {
    const clave = await solicitar(`Contraseña compartida (${LONGITUD_MINIMA} caracteres como mínimo): `);
    if (clave.length < LONGITUD_MINIMA || clave.length > LONGITUD_MAXIMA) {
      throw new Error(`La contraseña debe tener entre ${LONGITUD_MINIMA} y ${LONGITUD_MAXIMA} caracteres.`);
    }
    if (clave !== await solicitar('Confirma la contraseña: ')) throw new Error('Las contraseñas no coinciden.');
    return clave;
  } finally {
    terminal.close();
  }
}

async function guardarConfiguracion(hash) {
  const archivo = resolve('.env.local');
  const anterior = await readFile(archivo, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  const salto = anterior.includes('\r\n') ? '\r\n' : '\n';
  const existente = anterior.replace(/^\uFEFF/, '').split(/\r?\n/)
    .filter(linea => !/^[ \t]*(?:export[ \t]+)?SIGTUR_(?:PASSWORD_HASH|SESSION_SECRET)[ \t]*=/.test(linea))
    .join(salto).trimEnd();
  const nuevo = [existente, `SIGTUR_PASSWORD_HASH=${hash}`,
    `SIGTUR_SESSION_SECRET=${randomBytes(32).toString('base64url')}`].filter(Boolean).join(salto) + salto;
  const temporal = `${archivo}.${randomBytes(8).toString('hex')}.tmp`;

  try {
    await writeFile(temporal, nuevo, { flag: 'wx', mode: 0o600 });
    await rename(temporal, archivo);
  } finally {
    await unlink(temporal).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}

try {
  await guardarConfiguracion(await generarHash(await elegirClave()));
  console.log('Acceso configurado en .env.local. Reinicia la app para usar la nueva contraseña.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
