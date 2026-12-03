# Construcción de BD

## FUENTES: 1
Ubigeo: Tomado de https://webapp.inei.gob.pe:8443/sisconcode/publico.htm el 1 de diciembre de 2024
para llevarlo a clean

uv run .\scripts\transformar_ubigeo.py

## Interfaz local

Con PostgreSQL en ejecución, ejecuta estos comandos desde la carpeta del proyecto.

```powershell
npm.cmd ci
if (-not (Test-Path -LiteralPath .env.local)) { Copy-Item .env.example .env.local }
notepad .env.local
```

En `DATABASE_URL`, escribe el usuario y la contraseña con los que te conectas a `sigtur_db`. Si ya tienes `.env.local`, edítalo directamente. Las credenciales con caracteres especiales se codifican como parte de la URL.

### Contraseña compartida

Para una base que ya existe, ejecuta [la migración de acceso](db/migrations/001_acceso_compartido.sql) en DBeaver o en el SQL Editor de Supabase. Si creas la base con `db/schema.sql`, la tabla para limitar intentos ya está incluida.

```powershell
npm.cmd run configurar-acceso
```

El comando pide y confirma la contraseña sin mostrarla. Guarda `SIGTUR_PASSWORD_HASH` y `SIGTUR_SESSION_SECRET` en `.env.local`. Al repetirlo, la app usa la nueva contraseña e invalida las sesiones anteriores. En Vercel, configura estas dos variables como secretos del servidor. Si creas el rol `sigtur_app` después de ejecutar la migración, concédele `SELECT`, `INSERT`, `UPDATE` y `DELETE` sobre `sigtur.intento_acceso`.

Después de configurar el acceso, inicia o reinicia la app.

```powershell
npm.cmd run dev
```

Abre `http://127.0.0.1:3000`. Selecciona una celda para editarla o usa **Agregar fila**. El selector de producto de un atractivo principal muestra los productos de su destino. Al crear un destino, el formulario requiere un atractivo principal y un centro de soporte para guardar los tres registros en la misma transacción.

## Despliegue en Vercel

Sube `.env.example` a GitHub como plantilla. Guarda las credenciales de desarrollo en `.env.local` y las de producción en Vercel. Si preparas un archivo `.env.vercel` para importar los valores, Git lo ignora.

En el proyecto de Vercel, abre **Settings → Environment Variables** y agrega estas tres variables como **Secret** para **Production**.

| Variable | Valor |
| --- | --- |
| `DATABASE_URL` | URI de **Connect → Transaction pooler** en Supabase, con el puerto `6543`, la contraseña de la base de datos codificada para una URL y `sslmode=verify-full`. |
| `SIGTUR_PASSWORD_HASH` | Hash generado por `npm.cmd run configurar-acceso`. |
| `SIGTUR_SESSION_SECRET` | Secreto de firma de 32 bytes en base64url. Usa un valor propio para producción. |

En las conexiones al pooler con `sslmode=verify-full`, la app usa el certificado raíz público incluido en [`lib/supabase-ca.pem`](lib/supabase-ca.pem). [Verificación TLS en Supabase](https://supabase.com/docs/guides/platform/ssl-enforcement)

En la base de Supabase, ejecuta [la migración de acceso](db/migrations/001_acceso_compartido.sql) si todavía falta `sigtur.intento_acceso`. Guarda las variables en Vercel antes del despliegue.
