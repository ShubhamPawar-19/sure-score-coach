import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const cliArgs = process.argv.slice(2);
const isOfflineCommand = cliArgs.some((arg) => arg === 'generate' || arg === 'check');

function resolveDrizzleCredentials() {
  const rawUrl = process.env['DATABASE_URL']?.trim();
  if (rawUrl) {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error('Invalid DATABASE_URL format.');
    }

    const host = parsed.hostname.toLowerCase();
    const isSupabase =
      host.endsWith('.supabase.co') ||
      host.endsWith('.pooler.supabase.com') ||
      host.endsWith('.supabase.com');
    const isLocal =
      host === 'localhost' || host === '127.0.0.1' || host === '::1';

    const sslOverride = process.env['DATABASE_SSL']?.trim().toLowerCase();
    const useSsl =
      sslOverride === 'false' || sslOverride === '0' || sslOverride === 'disable'
        ? false
        : sslOverride === 'true' || sslOverride === '1' || sslOverride === 'require'
          ? true
          : isSupabase || !isLocal;

    const urlSslMode = parsed.searchParams.get('sslmode')?.trim().toLowerCase();
    parsed.searchParams.delete('sslmode');
    if (urlSslMode === 'disable' && !sslOverride) {
      return { url: parsed.toString(), ssl: false as const };
    }

    if (useSsl) {
      const ca = process.env['DATABASE_CA_CERT']?.trim();
      const rejectUnauthorized =
        process.env['DATABASE_SSL_REJECT_UNAUTHORIZED']?.trim().toLowerCase() !== 'false';
      return {
        url: parsed.toString(),
        ssl: {
          rejectUnauthorized,
          ...(ca ? { ca: ca.includes('\\n') ? ca.replace(/\\n/g, '\n') : ca } : {}),
        },
      };
    }

    return { url: parsed.toString(), ssl: false as const };
  }

  const sqlHost = process.env['SQL_HOST']?.trim();
  const sqlDbName = process.env['SQL_DB_NAME']?.trim();
  const user = (process.env['SQL_ADMIN_USER'] ?? process.env['SQL_USER'])?.trim();
  const password = process.env['SQL_ADMIN_PASSWORD'] ?? process.env['SQL_PASSWORD'];
  const portRaw = process.env['SQL_PORT']?.trim();
  const port = portRaw && /^\d+$/.test(portRaw) ? Number(portRaw) : undefined;
  const sslEnv = (process.env['DATABASE_SSL'] ?? process.env['SQL_SSL'] ?? '')
    .trim()
    .toLowerCase();
  const ssl = ['true', '1', 'yes', 'require'].includes(sslEnv);

  if (!sqlHost || !sqlDbName || !user || !password) {
    if (isOfflineCommand) {
      return { url: 'postgresql://placeholder:placeholder@127.0.0.1:5432/postgres' };
    }
    throw new Error(
      'Set DATABASE_URL (recommended for Supabase Session Pooler) or SQL_HOST, SQL_DB_NAME, SQL_ADMIN_USER/SQL_USER, and SQL_ADMIN_PASSWORD/SQL_PASSWORD before running live Drizzle commands.'
    );
  }

  return {
    host: sqlHost,
    ...(port ? { port } : {}),
    user,
    password,
    database: sqlDbName,
    ssl: ssl ? { rejectUnauthorized: true } : false,
  };
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: resolveDrizzleCredentials(),
  verbose: true,
});
