import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { PGlite } from '@electric-sql/pglite';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _pgliteInstance: PGlite | undefined;
}

const DEFAULT_POOL_MAX = 10;
const MIN_POOL_MAX = 1;
const MAX_POOL_MAX = 25;
const DEFAULT_IDLE_TIMEOUT_MS = 30_000;
const DEFAULT_CONNECTION_TIMEOUT_MS = 15_000;

export interface ResolvedDatabaseConfig {
  mode: 'database_url' | 'discrete_sql';
  poolConfig: PoolConfig;
  summary: {
    mode: 'database_url' | 'discrete_sql';
    host: string;
    port: number | undefined;
    database: string;
    sslEnabled: boolean;
    rejectUnauthorized: boolean | null;
    poolMax: number;
    isSupabase: boolean;
    isTransactionPooler: boolean;
  };
  warnings: string[];
}

function parseBoolEnv(raw: string | undefined): boolean | undefined {
  if (typeof raw !== 'string') return undefined;
  const val = raw.trim().toLowerCase();
  if (!val) return undefined;
  if (['true', '1', 'yes', 'require'].includes(val)) return true;
  if (['false', '0', 'no', 'disable'].includes(val)) return false;
  return undefined;
}

function parsePoolMax(raw: string | undefined): number {
  if (!raw?.trim()) return DEFAULT_POOL_MAX;
  const parsed = Number(raw.trim());
  if (!Number.isInteger(parsed)) return DEFAULT_POOL_MAX;
  return Math.max(MIN_POOL_MAX, Math.min(MAX_POOL_MAX, parsed));
}

function isLocalHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized.startsWith('/') // Unix socket path (e.g. Cloud SQL Auth Proxy)
  );
}

function isSupabaseHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return (
    normalized.endsWith('.supabase.co') ||
    normalized.endsWith('.pooler.supabase.com') ||
    normalized.endsWith('.supabase.com')
  );
}

function normalizePemCert(raw: string | undefined): string | undefined {
  if (!raw?.trim()) return undefined;
  return raw.includes('\\n') ? raw.replace(/\\n/g, '\n').trim() : raw.trim();
}

function buildSslConfig(
  sslEnabled: boolean,
  env: NodeJS.ProcessEnv,
  warnings: string[]
): { ssl: PoolConfig['ssl']; rejectUnauthorized: boolean | null } {
  if (!sslEnabled) {
    return { ssl: false, rejectUnauthorized: null };
  }

  const ca = normalizePemCert(env['DATABASE_CA_CERT']);
  const rejectOverride = parseBoolEnv(env['DATABASE_SSL_REJECT_UNAUTHORIZED']);
  const rejectUnauthorized = rejectOverride === false ? false : true;

  if (!rejectUnauthorized) {
    warnings.push(
      'DATABASE_SSL_REJECT_UNAUTHORIZED=false disables TLS certificate verification. Prefer setting DATABASE_CA_CERT and keeping verification enabled.'
    );
  }

  return {
    ssl: {
      rejectUnauthorized,
      ...(ca ? { ca } : {}),
    },
    rejectUnauthorized,
  };
}

/**
 * Pure PostgreSQL connection configuration resolver.
 * Supports:
 *  1. DATABASE_URL (preferred for Supabase Session Pooler / standard Postgres URIs)
 *  2. Discrete SQL_HOST, SQL_PORT, SQL_USER, SQL_PASSWORD, SQL_DB_NAME, SQL_SSL (backward compatibility)
 * Never returns passwords or full connection strings in summary/warnings.
 */
export function resolveDatabaseConfig(
  env: NodeJS.ProcessEnv = process.env
): ResolvedDatabaseConfig {
  const warnings: string[] = [];
  const poolMax = parsePoolMax(env['DATABASE_POOL_MAX']);
  const rawDatabaseUrl = env['DATABASE_URL']?.trim();

  if (rawDatabaseUrl) {
    let parsed: URL;
    try {
      parsed = new URL(rawDatabaseUrl);
    } catch {
      throw new Error(
        'Invalid DATABASE_URL format. Expected a valid postgresql:// or postgres:// connection URI.'
      );
    }

    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      throw new Error(
        'Invalid DATABASE_URL protocol. Expected postgresql:// or postgres://.'
      );
    }

    const host = parsed.hostname;
    if (!host) {
      throw new Error('DATABASE_URL must include a database hostname.');
    }

    const port = parsed.port ? Number(parsed.port) : 5432;
    const database = parsed.pathname.replace(/^\/+/, '') || 'postgres';
    const isSupabase = isSupabaseHost(host);
    const isTransactionPooler = isSupabase && port === 6543;

    if (isTransactionPooler) {
      warnings.push(
        'Supabase Transaction Pooler (port 6543) detected. Use Supabase Session Pooler (port 5432) for full Drizzle ORM and prepared-statement compatibility.'
      );
    }

    // Strip sslmode from URI so our explicit pg `ssl` option applies consistently.
    const urlSslMode = parsed.searchParams.get('sslmode')?.trim().toLowerCase();
    parsed.searchParams.delete('sslmode');

    const envSslOverride =
      parseBoolEnv(env['DATABASE_SSL']) ?? parseBoolEnv(env['SQL_SSL']);

    let sslEnabled: boolean;
    if (envSslOverride !== undefined) {
      sslEnabled = envSslOverride;
    } else if (urlSslMode === 'disable') {
      sslEnabled = false;
    } else if (
      urlSslMode === 'require' ||
      urlSslMode === 'verify-ca' ||
      urlSslMode === 'verify-full' ||
      urlSslMode === 'prefer'
    ) {
      sslEnabled = true;
    } else {
      sslEnabled = isSupabase || !isLocalHost(host);
    }

    const { ssl, rejectUnauthorized } = buildSslConfig(sslEnabled, env, warnings);

    return {
      mode: 'database_url',
      poolConfig: {
        connectionString: parsed.toString(),
        ssl,
        max: poolMax,
        idleTimeoutMillis: DEFAULT_IDLE_TIMEOUT_MS,
        connectionTimeoutMillis: DEFAULT_CONNECTION_TIMEOUT_MS,
      },
      summary: {
        mode: 'database_url',
        host,
        port,
        database,
        sslEnabled,
        rejectUnauthorized,
        poolMax,
        isSupabase,
        isTransactionPooler,
      },
      warnings,
    };
  }

  // Backward-compatible discrete SQL_* configuration
  const requiredVars = ['SQL_HOST', 'SQL_USER', 'SQL_PASSWORD', 'SQL_DB_NAME'] as const;
  const missing = requiredVars.filter((key) => !env[key]?.trim());
  if (missing.length > 0) {
    throw new Error(
      `Missing required PostgreSQL configuration. Set DATABASE_URL (recommended for Supabase) or all of: ${missing.join(', ')}`
    );
  }

  const host = env['SQL_HOST']!.trim();
  const portRaw = env['SQL_PORT']?.trim();
  const port = portRaw && /^\d+$/.test(portRaw) ? Number(portRaw) : undefined;
  const database = env['SQL_DB_NAME']!.trim();
  const isSupabase = isSupabaseHost(host);
  const isTransactionPooler = isSupabase && port === 6543;

  if (isTransactionPooler) {
    warnings.push(
      'Supabase Transaction Pooler (port 6543) detected. Use Supabase Session Pooler (port 5432) for full Drizzle ORM and prepared-statement compatibility.'
    );
  }

  const envSslOverride =
    parseBoolEnv(env['DATABASE_SSL']) ?? parseBoolEnv(env['SQL_SSL']);
  const sslEnabled =
    envSslOverride !== undefined
      ? envSslOverride
      : isSupabase || !isLocalHost(host);

  const { ssl, rejectUnauthorized } = buildSslConfig(sslEnabled, env, warnings);

  return {
    mode: 'discrete_sql',
    poolConfig: {
      host,
      ...(port ? { port } : {}),
      user: env['SQL_USER']!.trim(),
      password: env['SQL_PASSWORD']!,
      database,
      ssl,
      max: poolMax,
      idleTimeoutMillis: DEFAULT_IDLE_TIMEOUT_MS,
      connectionTimeoutMillis: DEFAULT_CONNECTION_TIMEOUT_MS,
    },
    summary: {
      mode: 'discrete_sql',
      host,
      port: port ?? (host.startsWith('/') ? undefined : 5432),
      database,
      sslEnabled,
      rejectUnauthorized,
      poolMax,
      isSupabase,
      isTransactionPooler,
    },
    warnings,
  };
}

const isIsolatedTestDb =
  process.env['NODE_ENV'] === 'test' && process.env['USE_PGLITE'] === 'true';

function hasDatabaseEnvVars(): boolean {
  if (process.env['DATABASE_URL']?.trim()) return true;
  return Boolean(
    process.env['SQL_HOST']?.trim() &&
    process.env['SQL_USER']?.trim() &&
    process.env['SQL_PASSWORD']?.trim() &&
    process.env['SQL_DB_NAME']?.trim()
  );
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    const resolved = resolveDatabaseConfig(process.env);
    for (const warning of resolved.warnings) {
      console.warn(`[DB WARNING] ${warning}`);
    }

    global._postgresPool = new Pool(resolved.poolConfig);
    global._postgresPool.on('error', (err) => {
      // Log error code/message only — never dump full connection config.
      const code = (err as { code?: string })?.code;
      console.error('Unexpected error on idle PostgreSQL pool client:', code ?? err.message);
    });
  }
  return global._postgresPool;
};

export const TEST_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_uid_idx ON users(uid);

CREATE TABLE IF NOT EXISTS user_profiles (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  first_name TEXT,
  age_range TEXT,
  employment_category TEXT,
  credit_goals JSONB NOT NULL DEFAULT '[]'::jsonb,
  onboarding_completed_at TIMESTAMP,
  is_demo_mode BOOLEAN NOT NULL DEFAULT FALSE,
  notification_prefs JSONB NOT NULL DEFAULT '{"inApp":true,"emailDigest":false,"paymentReminders":true,"disputeFollowups":true}'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Financial profile used for affordability-aware recommendations.
CREATE TABLE IF NOT EXISTS financial_profiles (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  monthly_net_income BIGINT,
  monthly_essential_expenses BIGINT,
  monthly_loan_emis BIGINT,
  monthly_credit_card_minimums BIGINT,
  monthly_other_mandatory_payments BIGINT,
  emergency_savings BIGINT,
  monthly_safety_reserve BIGINT,
  income_type TEXT,
  income_stability TEXT,
  currency TEXT NOT NULL DEFAULT 'INR',
  last_reviewed_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS financial_profiles_user_idx
  ON financial_profiles(user_id);

ALTER TABLE financial_profiles ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS credit_reports (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bureau TEXT NOT NULL,
  report_date TEXT NOT NULL,
  uploaded_file_id TEXT,
  original_file_name TEXT,
  file_hash TEXT,
  upload_method TEXT NOT NULL,
  extraction_status TEXT NOT NULL,
  extraction_confidence REAL,
  score INTEGER,
  score_range TEXT NOT NULL DEFAULT '300-900',
  report_identifier TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  data_quality_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS reports_user_idx ON credit_reports(user_id);

CREATE TABLE IF NOT EXISTS credit_accounts (
  id SERIAL PRIMARY KEY,
  report_id INTEGER NOT NULL REFERENCES credit_reports(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lender_name TEXT NOT NULL,
  account_type TEXT NOT NULL,
  account_status TEXT NOT NULL,
  opened_at TEXT,
  closed_at TEXT,
  credit_limit BIGINT,
  sanctioned_amount BIGINT,
  outstanding_balance BIGINT,
  overdue_amount BIGINT,
  emi_amount BIGINT,
  last_reported_at TEXT,
  payment_history JSONB,
  missed_payment_count INTEGER,
  max_dpd INTEGER,
  ownership_type TEXT NOT NULL DEFAULT 'individual',
  account_ref_masked TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS accounts_report_idx ON credit_accounts(report_id);
CREATE INDEX IF NOT EXISTS accounts_user_idx ON credit_accounts(user_id);

CREATE TABLE IF NOT EXISTS credit_enquiries (
  id SERIAL PRIMARY KEY,
  report_id INTEGER NOT NULL REFERENCES credit_reports(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lender_name TEXT NOT NULL,
  enquiry_type TEXT NOT NULL DEFAULT 'hard',
  account_category TEXT,
  enquiry_date TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS enquiries_report_idx ON credit_enquiries(report_id);

CREATE TABLE IF NOT EXISTS credit_findings (
  id SERIAL PRIMARY KEY,
  report_id INTEGER NOT NULL REFERENCES credit_reports(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  finding_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  evidence JSONB NOT NULL,
  confidence REAL NOT NULL,
  source_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_explanation JSONB,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS findings_report_idx ON credit_findings(report_id);
CREATE INDEX IF NOT EXISTS findings_user_idx ON credit_findings(user_id);

CREATE TABLE IF NOT EXISTS recommendations (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  report_id INTEGER NOT NULL REFERENCES credit_reports(id) ON DELETE CASCADE,
  finding_id INTEGER REFERENCES credit_findings(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  why_it_matters TEXT NOT NULL,
  priority TEXT NOT NULL,
  category TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'moderate',
  estimated_effort TEXT NOT NULL,
  expected_outcome TEXT NOT NULL,
  limitations JSONB NOT NULL DEFAULT '[]'::jsonb,
  completion_criteria TEXT NOT NULL,
  action_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'not_started',
    is_current BOOLEAN NOT NULL DEFAULT true,
  due_date TEXT,
  notes TEXT,
  completion_evidence TEXT,
  completed_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS recommendations_user_idx ON recommendations(user_id);
CREATE INDEX IF NOT EXISTS recommendations_report_idx ON recommendations(report_id);

CREATE TABLE IF NOT EXISTS user_actions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recommendation_id INTEGER REFERENCES recommendations(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_started',
  due_date TEXT,
  completed_at TIMESTAMP,
  completion_evidence TEXT,
  notes TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS actions_user_idx ON user_actions(user_id);

CREATE TABLE IF NOT EXISTS disputes (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  report_id INTEGER REFERENCES credit_reports(id) ON DELETE SET NULL,
  account_id INTEGER REFERENCES credit_accounts(id) ON DELETE SET NULL,
  lender_name TEXT NOT NULL,
  dispute_type TEXT NOT NULL,
  description TEXT NOT NULL,
  supporting_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft',
  bureau_reference_url TEXT,
  dispute_summary TEXT,
  resolution TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS disputes_user_idx ON disputes(user_id);

CREATE TABLE IF NOT EXISTS reminders (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  reminder_date TEXT NOT NULL,
  reminder_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS reminders_user_idx ON reminders(user_id);

CREATE TABLE IF NOT EXISTS credit_progress_snapshots (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  report_id INTEGER NOT NULL REFERENCES credit_reports(id) ON DELETE CASCADE,
  score INTEGER,
  utilization REAL,
  active_accounts INTEGER NOT NULL DEFAULT 0,
  overdue_accounts INTEGER NOT NULL DEFAULT 0,
  total_revolving_limit BIGINT,
  total_revolving_balance BIGINT,
  recent_enquiries INTEGER NOT NULL DEFAULT 0,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  snapshot_date TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS snapshots_user_idx ON credit_progress_snapshots(user_id);

CREATE TABLE IF NOT EXISTS consent_records (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  consent_type TEXT NOT NULL,
  granted BOOLEAN NOT NULL,
  version TEXT NOT NULL,
  granted_at TIMESTAMP NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMP
);
CREATE INDEX IF NOT EXISTS consent_user_idx ON consent_records(user_id);

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'info',
  read_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications(user_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS audit_user_idx ON audit_logs(user_id);

CREATE TABLE IF NOT EXISTS assessment_events (
  id SERIAL PRIMARY KEY,
  session_id TEXT NOT NULL,
  event_name TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
`;

export async function ensureTestDatabaseReady(): Promise<void> {
  if (!isIsolatedTestDb || !global._pgliteInstance) return;
  await global._pgliteInstance.exec(TEST_SCHEMA_SQL);
}

export async function assertDatabaseConnection(): Promise<void> {
  if (isIsolatedTestDb) {
    await ensureTestDatabaseReady();
    return;
  }

  const resolved = resolveDatabaseConfig(process.env);
  const pool = createPool();
  await pool.query('SELECT 1');

  const { mode, host, port, sslEnabled, poolMax, isSupabase } = resolved.summary;
  console.log(
    `[DB] Connected via ${mode} (${isSupabase ? 'Supabase ' : ''}PostgreSQL host=${host}${port ? `:${port}` : ''}, ssl=${sslEnabled}, poolMax=${poolMax})`
  );
}

let dbInstance: ReturnType<typeof drizzlePg<typeof schema>>;
if (isIsolatedTestDb) {
  if (!global._pgliteInstance) {
    global._pgliteInstance = new PGlite(process.env['PGLITE_DATA_DIR'] || undefined);
  }
  dbInstance = drizzlePglite(global._pgliteInstance, { schema }) as unknown as ReturnType<
    typeof drizzlePg<typeof schema>
  >;
} else if (hasDatabaseEnvVars()) {
  const pool = createPool();
  dbInstance = drizzlePg(pool, { schema });
} else {
  // Lazy proxy avoids crashing when pure helpers (e.g. resolveDatabaseConfig) are imported in unit tests
  // without live DB credentials. Any server boot still fails fast via assertDatabaseConnection().
  dbInstance = new Proxy({} as ReturnType<typeof drizzlePg<typeof schema>>, {
    get(_target, prop) {
      const pool = createPool();
      const realDb = drizzlePg(pool, { schema });
      const value = Reflect.get(realDb, prop, realDb);
      return typeof value === 'function' ? value.bind(realDb) : value;
    },
  });
}

export const db = dbInstance;
