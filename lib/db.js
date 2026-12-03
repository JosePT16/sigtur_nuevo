import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

pg.types.setTypeParser(1082, (value) => value);

export class ErrorDeDatos extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function parametrosConexion(connectionString) {
  const url = URL.canParse(connectionString) ? new URL(connectionString) : null;
  if (!url?.hostname.endsWith('.pooler.supabase.com') || url.searchParams.get('sslmode') !== 'verify-full' ||
      url.searchParams.has('sslrootcert')) {
    return { connectionString };
  }

  // pg reemplaza la opción ssl cuando sslmode está en la URI.
  url.searchParams.delete('sslmode');
  return {
    connectionString: url.href,
    ssl: {
      ca: readFileSync(join(process.cwd(), 'lib', 'supabase-ca.pem'), 'utf8'),
      rejectUnauthorized: true,
    },
  };
}

export function conexion() {
  if (!globalThis.sigturPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString && !process.env.PGPASSWORD) {
      throw new ErrorDeDatos('Configura DATABASE_URL en .env.local para conectar con sigtur_db.', 503);
    }
    globalThis.sigturPool = new pg.Pool({
      ...(connectionString ? parametrosConexion(connectionString) : {
        host: process.env.PGHOST || '127.0.0.1',
        port: Number(process.env.PGPORT || 5432),
        database: process.env.PGDATABASE || 'sigtur_db',
        user: process.env.PGUSER || 'postgres',
        password: process.env.PGPASSWORD,
      }),
      max: 5,
      connectionTimeoutMillis: 3000,
    });
  }
  return globalThis.sigturPool;
}
