import pg from 'pg';

pg.types.setTypeParser(1082, (value) => value);

export class ErrorDeDatos extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function conexion() {
  if (!globalThis.sigturPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString && !process.env.PGPASSWORD) {
      throw new ErrorDeDatos('Configura DATABASE_URL en .env.local para conectar con sigtur_db.', 503);
    }
    globalThis.sigturPool = new pg.Pool({
      ...(connectionString ? { connectionString } : {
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
