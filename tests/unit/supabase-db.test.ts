
import fs from 'fs';
import path from 'path';
import { PGlite } from '@electric-sql/pglite';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { describe, expect, it } from 'vitest';
import { resolveDatabaseConfig } from '../../src/db/index.ts';
import * as schema from '../../src/db/schema.ts';

function splitDrizzleStatements(sqlText: string): string[] {
  return sqlText
    .split('--> statement-breakpoint')
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0);
}

describe('resolveDatabaseConfig (Supabase DATABASE_URL + legacy SQL_*)', () => {
  it('prefers DATABASE_URL over discrete SQL_* variables and enables verified TLS for Supabase Session Pooler', () => {
    const resolved = resolveDatabaseConfig({
      DATABASE_URL:
        'postgresql://postgres.myref:s3cr3t%40pass@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require',
      SQL_HOST: 'legacy-host',
      SQL_USER: 'legacy-user',
      SQL_PASSWORD: 'legacy-password',
      SQL_DB_NAME: 'legacy-db',
    });

    expect(resolved.mode).toBe('database_url');
    expect(resolved.summary.isSupabase).toBe(true);
    expect(resolved.summary.isTransactionPooler).toBe(false);
    expect(resolved.summary.host).toBe('aws-0-ap-south-1.pooler.supabase.com');
    expect(resolved.summary.port).toBe(5432);
    expect(resolved.summary.database).toBe('postgres');
    expect(resolved.summary.sslEnabled).toBe(true);
    expect(resolved.summary.rejectUnauthorized).toBe(true);
    expect(resolved.summary.poolMax).toBe(10);
    expect(resolved.warnings).toEqual([]);

    expect(resolved.poolConfig.ssl).toEqual({ rejectUnauthorized: true });
    expect(resolved.poolConfig.connectionString).not.toContain('sslmode=');

    const serializedSummary = JSON.stringify(resolved.summary);
    expect(serializedSummary).not.toContain('s3cr3t');
    expect(serializedSummary).not.toContain('legacy-password');
    expect(serializedSummary).not.toContain('postgresql://');
  });

  it('warns clearly when Supabase Transaction Pooler (port 6543) is supplied', () => {
    const resolved = resolveDatabaseConfig({
      DATABASE_URL:
        'postgresql://postgres.myref:pw@aws-0-ap-south-1.pooler.supabase.com:6543/postgres',
    });

    expect(resolved.summary.isSupabase).toBe(true);
    expect(resolved.summary.isTransactionPooler).toBe(true);
    expect(resolved.warnings.some((w) => w.includes('6543') && w.includes('5432'))).toBe(true);
  });

  it('defaults SSL off for localhost URIs and honors explicit DATABASE_SSL and DATABASE_CA_CERT', () => {
    const localDefault = resolveDatabaseConfig({
      DATABASE_URL: 'postgresql://postgres:localpw@127.0.0.1:5432/surescore',
    });

    expect(localDefault.summary.sslEnabled).toBe(false);
    expect(localDefault.poolConfig.ssl).toBe(false);

    const withCa = resolveDatabaseConfig({
      DATABASE_URL:
        'postgresql://postgres.ref:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres',
      DATABASE_SSL: 'true',
      DATABASE_CA_CERT: '-----BEGIN CERTIFICATE-----\\nTESTCERT\\n-----END CERTIFICATE-----',
    });

    expect(withCa.summary.sslEnabled).toBe(true);
    expect(withCa.poolConfig.ssl).toEqual({
      rejectUnauthorized: true,
      ca: '-----BEGIN CERTIFICATE-----\nTESTCERT\n-----END CERTIFICATE-----',
    });
  });

  it('clamps DATABASE_POOL_MAX to safe limits (1..25)', () => {
    expect(
      resolveDatabaseConfig({
        DATABASE_URL: 'postgresql://postgres:pw@127.0.0.1:5432/db',
        DATABASE_POOL_MAX: '500',
      }).summary.poolMax
    ).toBe(25);

    expect(
      resolveDatabaseConfig({
        DATABASE_URL: 'postgresql://postgres:pw@127.0.0.1:5432/db',
        DATABASE_POOL_MAX: '0',
      }).summary.poolMax
    ).toBe(1);

    expect(
      resolveDatabaseConfig({
        DATABASE_URL: 'postgresql://postgres:pw@127.0.0.1:5432/db',
        DATABASE_POOL_MAX: 'invalid',
      }).summary.poolMax
    ).toBe(10);
  });

  it('supports backward-compatible discrete SQL_* variables', () => {
    const resolved = resolveDatabaseConfig({
      SQL_HOST: '127.0.0.1',
      SQL_PORT: '5433',
      SQL_USER: 'app_user',
      SQL_PASSWORD: 'app_password',
      SQL_DB_NAME: 'sure_score',
      SQL_SSL: 'false',
    });

    expect(resolved.mode).toBe('discrete_sql');
    expect(resolved.summary.host).toBe('127.0.0.1');
    expect(resolved.summary.port).toBe(5433);
    expect(resolved.summary.database).toBe('sure_score');
    expect(resolved.summary.sslEnabled).toBe(false);
    expect(JSON.stringify(resolved.summary)).not.toContain('app_password');
  });

  it('fails clearly on missing or malformed database configuration without leaking credentials', () => {
    expect(() => resolveDatabaseConfig({})).toThrow(/DATABASE_URL/);

    expect(() =>
      resolveDatabaseConfig({ DATABASE_URL: 'mysql://user:topsecret@host/db' })
    ).toThrow(/postgresql:\/\//);

    try {
      resolveDatabaseConfig({ DATABASE_URL: 'not-a-url-topsecret' });
      expect.unreachable('should have thrown');
    } catch (err) {
      expect((err as Error).message).not.toContain('topsecret');
    }
  });
});

describe('reviewed Drizzle SQL migrations (isolated PGlite PostgreSQL simulation)', () => {
  it('applies migrations 0000 through 0004 cleanly and enforces relationships, RLS, and cross-user isolation', async () => {
    const pglite = new PGlite();
    const db = drizzle(pglite, { schema });

    try {
      const migrationFiles = [
        '0000_initial_schema.sql',
        '0001_supabase_rls_lockdown.sql',
        '0002_soft_ender_wiggin.sql',
        '0003_allow_unknown_report_date.sql',
        '0004_magical_boomerang.sql',
      ];

      for (const file of migrationFiles) {
        const sql = fs.readFileSync(
          path.resolve(process.cwd(), 'drizzle', file),
          'utf8',
        );

        for (const stmt of splitDrizzleStatements(sql)) {
          await pglite.exec(stmt);
        }
      }

      // Verify report_date is nullable after migrations.
      const reportDateColumn = await pglite.query<{
        is_nullable: string;
      }>(
        `SELECT is_nullable
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'credit_reports'
           AND column_name = 'report_date';`,
      );

      expect(reportDateColumn.rows[0]?.is_nullable).toBe('YES');

      // Verify recommendations.is_current after migration 0004.
      const isCurrentColumn = await pglite.query<{
        column_default: string | null;
        is_nullable: string;
      }>(
        `SELECT column_default, is_nullable
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'recommendations'
           AND column_name = 'is_current';`,
      );

      expect(isCurrentColumn.rows).toHaveLength(1);
      expect(isCurrentColumn.rows[0]?.is_nullable).toBe('NO');
      expect(isCurrentColumn.rows[0]?.column_default).toContain('true');

      // Confirm all 16 public tables exist and have RLS enabled.
      const tableRes = await pglite.query<{
        tablename: string;
        rowsecurity: boolean;
      }>(
        `SELECT tablename, rowsecurity
         FROM pg_tables
         WHERE schemaname = 'public'
         ORDER BY tablename;`,
      );

      expect(tableRes.rows.length).toBe(16);

      for (const row of tableRes.rows) {
        expect(row.rowsecurity).toBe(true);
      }

      const policyRes = await pglite.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM pg_policies
         WHERE schemaname = 'public';`,
      );

      expect(policyRes.rows[0].count).toBe('0');

      // Insert two users.
      const [userA] = await db
        .insert(schema.users)
        .values({ uid: 'uid-a', email: 'a@example.com', name: 'User A' })
        .returning();

      const [userB] = await db
        .insert(schema.users)
        .values({ uid: 'uid-b', email: 'b@example.com', name: 'User B' })
        .returning();

      // Create User A's financial profile.
      const [profileA] = await db
        .insert(schema.financialProfiles)
        .values({
          userId: userA.id,
          monthlyNetIncome: 75000,
          monthlyEssentialExpenses: 25000,
          currency: 'INR',
        })
        .returning();

      expect(profileA.userId).toBe(userA.id);

      // User B's userId-scoped query cannot read User A's financial profile.
      const bProfiles = await db
        .select()
        .from(schema.financialProfiles)
        .where(
          and(
            eq(schema.financialProfiles.id, profileA.id),
            eq(schema.financialProfiles.userId, userB.id),
          ),
        );

      expect(bProfiles).toEqual([]);

      // Create User A's credit report.
      const [reportA] = await db
        .insert(schema.creditReports)
        .values({
          userId: userA.id,
          bureau: 'CIBIL',
          reportDate: '2026-12-01',
          uploadMethod: 'manual',
          extractionStatus: 'completed',
          score: 720,
          isDemo: false,
        })
        .returning();

      // Create an account associated with the report.
      const [accA] = await db
        .insert(schema.creditAccounts)
        .values({
          reportId: reportA.id,
          userId: userA.id,
          lenderName: 'Example Card',
          accountType: 'credit_card',
          accountStatus: 'active',
          creditLimit: 150000,
          outstandingBalance: 45000,
          overdueAmount: null,
          ownershipType: 'individual',
        })
        .returning();

      // User B cannot read User A's report or account through scoped queries.
      const bReports = await db
        .select()
        .from(schema.creditReports)
        .where(
          and(
            eq(schema.creditReports.id, reportA.id),
            eq(schema.creditReports.userId, userB.id),
          ),
        );

      expect(bReports).toEqual([]);

      const bAccounts = await db
        .select()
        .from(schema.creditAccounts)
        .where(
          and(
            eq(schema.creditAccounts.id, accA.id),
            eq(schema.creditAccounts.userId, userB.id),
          ),
        );

      expect(bAccounts).toEqual([]);

      // Deleting User A cascades to all dependent records.
      await db.delete(schema.users).where(eq(schema.users.id, userA.id));

      const remainingProfile = await db
        .select()
        .from(schema.financialProfiles)
        .where(eq(schema.financialProfiles.id, profileA.id));

      const remainingReports = await db
        .select()
        .from(schema.creditReports)
        .where(eq(schema.creditReports.id, reportA.id));

      const remainingAccounts = await db
        .select()
        .from(schema.creditAccounts)
        .where(eq(schema.creditAccounts.id, accA.id));

      expect(remainingProfile).toEqual([]);
      expect(remainingReports).toEqual([]);
      expect(remainingAccounts).toEqual([]);
    } finally {
      await pglite.close();
    }
  });
});
