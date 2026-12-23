import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import Database from 'better-sqlite3';
import { Pool } from 'pg';
import { PrismaClient as SqliteClient } from '@prisma/client';
import { getJwtSecret } from '../utils/security';

export interface VendorCredentialsHint {
  adminUsername: string;
  adminPassword: string;
  cashierUsername: string;
  cashierPassword: string;
}

const getCredsKey = (): Buffer => {
  return crypto.createHash('sha256').update(getJwtSecret()).digest();
};

export function encryptDemoPassword(plain?: string | null): string {
  if (!plain || !plain.trim()) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getCredsKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export function decryptDemoPassword(payload?: string | null): string {
  if (!payload || !payload.includes(':')) return '';
  try {
    const [ivHex, tagHex, encHex] = payload.split(':');
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getCredsKey(),
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const dec = Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]);
    return dec.toString('utf8');
  } catch {
    return '';
  }
}

export interface PlatformAdminRecord {
  id: string;
  username: string;
  fullName: string;
  passwordHash: string;
  isActive: boolean;
  createdAt: string;
}

export interface VendorRecord {
  id: string;
  slug: string;
  name: string;
  urduName: string;
  phone: string;
  address: string;
  email: string;
  invoicePrefix: string;
  purchasePrefix: string;
  dbType: 'sqlite' | 'postgres_schema' | 'postgres_url';
  dbTarget: string; // filename in demo_data, schema name, or env var key
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const isPostgresMode = (): boolean => process.env.USE_POSTGRES === 'true';

export const getDemoDataDir = (): string => {
  const custom = process.env.DEMO_DATA_DIR;
  if (custom && custom.trim() !== '') {
    return path.resolve(custom.trim());
  }
  return path.join(__dirname, '..', '..', 'prisma', 'demo_data');
};

const getPlatformDbPath = (): string => {
  if (process.env.PLATFORM_SQLITE_PATH && process.env.PLATFORM_SQLITE_PATH.trim() !== '') {
    return path.resolve(process.env.PLATFORM_SQLITE_PATH.trim());
  }
  return path.join(getDemoDataDir(), 'platform.db');
};

const getPlatformPgUrl = (): string => {
  const url = process.env.PLATFORM_DATABASE_URL || process.env.DATABASE_URL || '';
  if (!url.trim()) {
    throw new Error('PLATFORM_DATABASE_URL or DATABASE_URL is required when USE_POSTGRES=true');
  }
  return url.trim();
};

const getPlatformSchema = (): string => {
  const s = (process.env.PLATFORM_SCHEMA || 'platform').trim().toLowerCase();
  if (!/^[a-z][a-z0-9_]*$/.test(s)) {
    throw new Error(`Invalid PLATFORM_SCHEMA: ${s}`);
  }
  return s;
};

// Cache registry pool & tenant PrismaClients on globalThis so warm Vercel serverless
// invocations reuse connections instead of opening new pools on every cold import.
interface GlobalDemoRegistry {
  sqliteRegistryDb: Database.Database | null;
  pgRegistryPool: Pool | null;
  registryInitialized: boolean;
  tenantClientCache: Map<string, any>;
}

const g = globalThis as unknown as { __nexuraDemoRegistry?: GlobalDemoRegistry };
if (!g.__nexuraDemoRegistry) {
  g.__nexuraDemoRegistry = {
    sqliteRegistryDb: null,
    pgRegistryPool: null,
    registryInitialized: false,
    tenantClientCache: new Map<string, any>(),
  };
}
const state = g.__nexuraDemoRegistry;

function getPlatformDirectPgUrl(): string {
  const direct = (
    process.env.PLATFORM_DATABASE_URL_UNPOOLED ||
    process.env.DIRECT_URL ||
    process.env.PLATFORM_DATABASE_URL ||
    process.env.DATABASE_URL ||
    ''
  ).trim();
  if (!direct) {
    throw new Error('PLATFORM_DATABASE_URL_UNPOOLED or PLATFORM_DATABASE_URL is required for PostgreSQL provisioning');
  }
  return direct;
}

function getSqliteRegistry(): Database.Database {
  if (!state.sqliteRegistryDb) {
    const dbPath = getPlatformDbPath();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    state.sqliteRegistryDb = new Database(dbPath);
    state.sqliteRegistryDb.pragma('journal_mode = WAL');
    state.sqliteRegistryDb.pragma('foreign_keys = ON');
  }
  return state.sqliteRegistryDb;
}

function getPgRegistry(): Pool {
  if (!state.pgRegistryPool) {
    state.pgRegistryPool = new Pool({
      connectionString: getPlatformPgUrl(),
      max: process.env.VERCEL ? 2 : 5,
    });
  }
  return state.pgRegistryPool;
}

export async function initPlatformRegistry(): Promise<void> {
  if (state.registryInitialized) return;

  if (isPostgresMode()) {
    const pool = getPgRegistry();
    const schema = getPlatformSchema();
    await pool.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS "${schema}".platform_admins (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS "${schema}".vendors (
        id TEXT PRIMARY KEY,
        slug TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        urdu_name TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        invoice_prefix TEXT NOT NULL DEFAULT 'INV-',
        purchase_prefix TEXT NOT NULL DEFAULT 'PUR-',
        db_type TEXT NOT NULL,
        db_target TEXT NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS "${schema}".vendor_user_index (
        vendor_id TEXT NOT NULL REFERENCES "${schema}".vendors(id) ON DELETE CASCADE,
        identifier TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (vendor_id, identifier)
      );
      CREATE INDEX IF NOT EXISTS idx_vendor_user_identifier ON "${schema}".vendor_user_index(identifier);
    `);
    // Idempotent column migration for demo credentials viewing/editing in Super-Admin panel
    await pool.query(`
      ALTER TABLE "${schema}".vendors
        ADD COLUMN IF NOT EXISTS admin_username TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS admin_password_enc TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS cashier_username TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS cashier_password_enc TEXT NOT NULL DEFAULT '';
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS "${schema}".vendor_activity_logs (
        id TEXT PRIMARY KEY,
        vendor_id TEXT,
        vendor_name TEXT NOT NULL DEFAULT '',
        username TEXT NOT NULL DEFAULT '',
        user_role TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL,
        method TEXT NOT NULL DEFAULT '',
        path TEXT NOT NULL DEFAULT '',
        summary TEXT NOT NULL DEFAULT '',
        ip_address TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_vendor_activity_created ON "${schema}".vendor_activity_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_vendor_activity_vendor ON "${schema}".vendor_activity_logs(vendor_id, created_at DESC);
    `);
  } else {
    const db = getSqliteRegistry();
    db.exec(`
      CREATE TABLE IF NOT EXISTS platform_admins (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS vendors (
        id TEXT PRIMARY KEY,
        slug TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        urdu_name TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        invoice_prefix TEXT NOT NULL DEFAULT 'INV-',
        purchase_prefix TEXT NOT NULL DEFAULT 'PUR-',
        db_type TEXT NOT NULL,
        db_target TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS vendor_user_index (
        vendor_id TEXT NOT NULL,
        identifier TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (vendor_id, identifier),
        FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_vendor_user_identifier ON vendor_user_index(identifier);
    `);
    const cols = db.prepare(`PRAGMA table_info(vendors)`).all() as Array<{ name: string }>;
    const existing = new Set(cols.map((c) => c.name));
    for (const col of ['admin_username', 'admin_password_enc', 'cashier_username', 'cashier_password_enc']) {
      if (!existing.has(col)) {
        db.exec(`ALTER TABLE vendors ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`);
      }
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS vendor_activity_logs (
        id TEXT PRIMARY KEY,
        vendor_id TEXT,
        vendor_name TEXT NOT NULL DEFAULT '',
        username TEXT NOT NULL DEFAULT '',
        user_role TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL,
        method TEXT NOT NULL DEFAULT '',
        path TEXT NOT NULL DEFAULT '',
        summary TEXT NOT NULL DEFAULT '',
        ip_address TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_vendor_activity_created ON vendor_activity_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_vendor_activity_vendor ON vendor_activity_logs(vendor_id, created_at DESC);
    `);
  }

  state.registryInitialized = true;
}

export interface VendorActivityEntry {
  id: string;
  vendorId: string | null;
  vendorName: string;
  username: string;
  userRole: string;
  action: string;
  method: string;
  path: string;
  summary: string;
  ipAddress: string;
  createdAt: string;
}

export async function logVendorActivity(entry: {
  vendorId?: string | null;
  vendorName?: string;
  username?: string;
  userRole?: string;
  action: string;
  method?: string;
  path?: string;
  summary?: string;
  ipAddress?: string;
}): Promise<void> {
  try {
    await initPlatformRegistry();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const values = [
      id,
      entry.vendorId || null,
      (entry.vendorName || '').slice(0, 120),
      (entry.username || '').slice(0, 80),
      (entry.userRole || '').slice(0, 40),
      (entry.action || 'ACTION').slice(0, 60),
      (entry.method || '').slice(0, 12),
      (entry.path || '').slice(0, 200),
      (entry.summary || '').slice(0, 240),
      (entry.ipAddress || '').slice(0, 80),
      now,
    ];
    if (isPostgresMode()) {
      const schema = getPlatformSchema();
      await getPgRegistry().query(
        `INSERT INTO "${schema}".vendor_activity_logs
          (id, vendor_id, vendor_name, username, user_role, action, method, path, summary, ip_address, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        values
      );
    } else {
      getSqliteRegistry()
        .prepare(
          `INSERT INTO vendor_activity_logs
            (id, vendor_id, vendor_name, username, user_role, action, method, path, summary, ip_address, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)`
        )
        .run(...values);
    }
  } catch (err) {
    // Non-fatal: never interrupt normal user traffic if activity logging fails
    console.error('logVendorActivity error:', err);
  }
}

export async function getRecentVendorActivity(opts: {
  vendorId?: string;
  limit?: number;
} = {}): Promise<VendorActivityEntry[]> {
  await initPlatformRegistry();
  const limit = Math.min(Math.max(Number(opts.limit) || 80, 1), 200);
  const vendorId = opts.vendorId?.trim();

  const mapRow = (r: any): VendorActivityEntry => ({
    id: r.id,
    vendorId: r.vendor_id || null,
    vendorName: r.vendor_name || '',
    username: r.username || '',
    userRole: r.user_role || '',
    action: r.action || '',
    method: r.method || '',
    path: r.path || '',
    summary: r.summary || '',
    ipAddress: r.ip_address || '',
    createdAt: typeof r.created_at === 'string' ? r.created_at : new Date(r.created_at).toISOString(),
  });

  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    const res = vendorId
      ? await getPgRegistry().query(
          `SELECT * FROM "${schema}".vendor_activity_logs WHERE vendor_id = $1 ORDER BY created_at DESC LIMIT $2`,
          [vendorId, limit]
        )
      : await getPgRegistry().query(
          `SELECT * FROM "${schema}".vendor_activity_logs ORDER BY created_at DESC LIMIT $1`,
          [limit]
        );
    return res.rows.map(mapRow);
  }

  const rows = vendorId
    ? getSqliteRegistry()
        .prepare(`SELECT * FROM vendor_activity_logs WHERE vendor_id = ? ORDER BY created_at DESC LIMIT ?`)
        .all(vendorId, limit)
    : getSqliteRegistry()
        .prepare(`SELECT * FROM vendor_activity_logs ORDER BY created_at DESC LIMIT ?`)
        .all(limit);
  return rows.map(mapRow);
}

export async function saveVendorCredentialsHint(
  vendorId: string,
  creds: Partial<VendorCredentialsHint>
): Promise<void> {
  await initPlatformRegistry();
  const sets: string[] = [];
  const vals: any[] = [];
  if (creds.adminUsername !== undefined) {
    sets.push('admin_username');
    vals.push(creds.adminUsername.trim());
  }
  if (creds.adminPassword !== undefined && creds.adminPassword.trim()) {
    sets.push('admin_password_enc');
    vals.push(encryptDemoPassword(creds.adminPassword.trim()));
  }
  if (creds.cashierUsername !== undefined) {
    sets.push('cashier_username');
    vals.push(creds.cashierUsername.trim());
  }
  if (creds.cashierPassword !== undefined && creds.cashierPassword.trim()) {
    sets.push('cashier_password_enc');
    vals.push(encryptDemoPassword(creds.cashierPassword.trim()));
  }
  if (sets.length === 0) return;

  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    const assignments = sets.map((col, idx) => `${col} = $${idx + 1}`).join(', ');
    await getPgRegistry().query(
      `UPDATE "${schema}".vendors SET ${assignments}, updated_at = NOW() WHERE id = $${vals.length + 1}`,
      [...vals, vendorId]
    );
  } else {
    const assignments = sets.map((col) => `${col} = ?`).join(', ');
    getSqliteRegistry()
      .prepare(`UPDATE vendors SET ${assignments}, updated_at = ? WHERE id = ?`)
      .run(...vals, new Date().toISOString(), vendorId);
  }
}

export async function getVendorCredentialsHint(vendorId: string): Promise<VendorCredentialsHint> {
  await initPlatformRegistry();
  let row: any = null;
  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    const res = await getPgRegistry().query(
      `SELECT admin_username, admin_password_enc, cashier_username, cashier_password_enc FROM "${schema}".vendors WHERE id = $1 LIMIT 1`,
      [vendorId]
    );
    row = res.rows[0] || null;
  } else {
    row = getSqliteRegistry()
      .prepare(
        `SELECT admin_username, admin_password_enc, cashier_username, cashier_password_enc FROM vendors WHERE id = ? LIMIT 1`
      )
      .get(vendorId);
  }
  return {
    adminUsername: row?.admin_username || '',
    adminPassword: decryptDemoPassword(row?.admin_password_enc),
    cashierUsername: row?.cashier_username || '',
    cashierPassword: decryptDemoPassword(row?.cashier_password_enc),
  };
}

const mapVendorRow = (r: any): VendorRecord => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  urduName: r.urdu_name || '',
  phone: r.phone || '',
  address: r.address || '',
  email: r.email || '',
  invoicePrefix: r.invoice_prefix || 'INV-',
  purchasePrefix: r.purchase_prefix || 'PUR-',
  dbType: r.db_type,
  dbTarget: r.db_target,
  isActive: Boolean(r.is_active),
  createdAt: typeof r.created_at === 'string' ? r.created_at : new Date(r.created_at).toISOString(),
  updatedAt: typeof r.updated_at === 'string' ? r.updated_at : new Date(r.updated_at).toISOString(),
});

const mapAdminRow = (r: any): PlatformAdminRecord => ({
  id: r.id,
  username: r.username,
  fullName: r.full_name,
  passwordHash: r.password_hash,
  isActive: Boolean(r.is_active),
  createdAt: typeof r.created_at === 'string' ? r.created_at : new Date(r.created_at).toISOString(),
});

export async function findPlatformAdminByUsername(username: string): Promise<PlatformAdminRecord | null> {
  await initPlatformRegistry();
  const normalized = username.trim().toLowerCase();
  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    const res = await getPgRegistry().query(
      `SELECT * FROM "${schema}".platform_admins WHERE LOWER(username) = $1 LIMIT 1`,
      [normalized]
    );
    return res.rows[0] ? mapAdminRow(res.rows[0]) : null;
  }
  const row = getSqliteRegistry()
    .prepare(`SELECT * FROM platform_admins WHERE LOWER(username) = ? LIMIT 1`)
    .get(normalized);
  return row ? mapAdminRow(row) : null;
}

export async function findPlatformAdminById(id: string): Promise<PlatformAdminRecord | null> {
  await initPlatformRegistry();
  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    const res = await getPgRegistry().query(
      `SELECT * FROM "${schema}".platform_admins WHERE id = $1 LIMIT 1`,
      [id]
    );
    return res.rows[0] ? mapAdminRow(res.rows[0]) : null;
  }
  const row = getSqliteRegistry()
    .prepare(`SELECT * FROM platform_admins WHERE id = ? LIMIT 1`)
    .get(id);
  return row ? mapAdminRow(row) : null;
}

export async function upsertPlatformAdmin(input: {
  username: string;
  fullName: string;
  password: string;
}): Promise<PlatformAdminRecord> {
  await initPlatformRegistry();
  const existing = await findPlatformAdminByUsername(input.username);
  const passwordHash = await bcrypt.hash(input.password, 10);
  if (existing) {
    if (isPostgresMode()) {
      const schema = getPlatformSchema();
      await getPgRegistry().query(
        `UPDATE "${schema}".platform_admins SET full_name = $1, password_hash = $2, is_active = TRUE WHERE id = $3`,
        [input.fullName, passwordHash, existing.id]
      );
    } else {
      getSqliteRegistry()
        .prepare(`UPDATE platform_admins SET full_name = ?, password_hash = ?, is_active = 1 WHERE id = ?`)
        .run(input.fullName, passwordHash, existing.id);
    }
    return { ...existing, fullName: input.fullName, passwordHash, isActive: true };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    await getPgRegistry().query(
      `INSERT INTO "${schema}".platform_admins (id, username, full_name, password_hash, is_active, created_at)
       VALUES ($1, $2, $3, $4, TRUE, $5)`,
      [id, input.username.trim().toLowerCase(), input.fullName, passwordHash, now]
    );
  } else {
    getSqliteRegistry()
      .prepare(
        `INSERT INTO platform_admins (id, username, full_name, password_hash, is_active, created_at)
         VALUES (?, ?, ?, ?, 1, ?)`
      )
      .run(id, input.username.trim().toLowerCase(), input.fullName, passwordHash, now);
  }
  return {
    id,
    username: input.username.trim().toLowerCase(),
    fullName: input.fullName,
    passwordHash,
    isActive: true,
    createdAt: now,
  };
}

export async function updatePlatformAdminCredentials(
  id: string,
  input: { username?: string; password?: string }
): Promise<PlatformAdminRecord> {
  await initPlatformRegistry();
  const existing = await findPlatformAdminById(id);
  if (!existing) {
    throw new Error('Super-Admin account not found');
  }

  const nextUsername = input.username ? input.username.trim().toLowerCase() : existing.username;
  if (nextUsername !== existing.username) {
    const taken = await findPlatformAdminByUsername(nextUsername);
    if (taken && taken.id !== id) {
      throw new Error(`Username '${nextUsername}' is already in use.`);
    }
  }

  const nextHash = input.password ? await bcrypt.hash(input.password, 10) : existing.passwordHash;

  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    await getPgRegistry().query(
      `UPDATE "${schema}".platform_admins SET username = $1, password_hash = $2 WHERE id = $3`,
      [nextUsername, nextHash, id]
    );
  } else {
    getSqliteRegistry()
      .prepare(`UPDATE platform_admins SET username = ?, password_hash = ? WHERE id = ?`)
      .run(nextUsername, nextHash, id);
  }

  return { ...existing, username: nextUsername, passwordHash: nextHash };
}

export async function listVendors(): Promise<VendorRecord[]> {
  await initPlatformRegistry();
  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    const res = await getPgRegistry().query(`SELECT * FROM "${schema}".vendors ORDER BY created_at ASC`);
    return res.rows.map(mapVendorRow);
  }
  const rows = getSqliteRegistry().prepare(`SELECT * FROM vendors ORDER BY created_at ASC`).all();
  return rows.map(mapVendorRow);
}

export async function getVendorById(id: string): Promise<VendorRecord | null> {
  await initPlatformRegistry();
  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    const res = await getPgRegistry().query(`SELECT * FROM "${schema}".vendors WHERE id = $1 LIMIT 1`, [id]);
    return res.rows[0] ? mapVendorRow(res.rows[0]) : null;
  }
  const row = getSqliteRegistry().prepare(`SELECT * FROM vendors WHERE id = ? LIMIT 1`).get(id);
  return row ? mapVendorRow(row) : null;
}

export async function getVendorBySlug(slug: string): Promise<VendorRecord | null> {
  await initPlatformRegistry();
  const s = slug.trim().toLowerCase();
  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    const res = await getPgRegistry().query(`SELECT * FROM "${schema}".vendors WHERE slug = $1 LIMIT 1`, [s]);
    return res.rows[0] ? mapVendorRow(res.rows[0]) : null;
  }
  const row = getSqliteRegistry().prepare(`SELECT * FROM vendors WHERE slug = ? LIMIT 1`).get(s);
  return row ? mapVendorRow(row) : null;
}

export function sanitizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

export async function createVendorRecord(input: {
  slug: string;
  name: string;
  urduName?: string;
  phone?: string;
  address?: string;
  email?: string;
  invoicePrefix?: string;
  purchasePrefix?: string;
  dbUrlEnvKey?: string;
}): Promise<VendorRecord> {
  await initPlatformRegistry();
  const slug = sanitizeSlug(input.slug || input.name);
  if (!slug) {
    throw new Error('Invalid vendor slug');
  }
  const existing = await getVendorBySlug(slug);
  if (existing) {
    throw new Error(`Vendor with slug '${slug}' already exists`);
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const upperPrefix = slug.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 6) || 'VND';
  const invoicePrefix = input.invoicePrefix || `${upperPrefix}-INV-`;
  const purchasePrefix = input.purchasePrefix || `${upperPrefix}-PUR-`;

  let dbType: VendorRecord['dbType'];
  let dbTarget: string;
  if (isPostgresMode()) {
    if (input.dbUrlEnvKey && input.dbUrlEnvKey.trim()) {
      dbType = 'postgres_url';
      dbTarget = input.dbUrlEnvKey.trim();
    } else {
      dbType = 'postgres_schema';
      dbTarget = `vendor_${slug}`;
    }
  } else {
    dbType = 'sqlite';
    dbTarget = `vendor_${slug}.db`;
  }

  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    await getPgRegistry().query(
      `INSERT INTO "${schema}".vendors
        (id, slug, name, urdu_name, phone, address, email, invoice_prefix, purchase_prefix, db_type, db_target, is_active, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,TRUE,$12,$13)`,
      [
        id,
        slug,
        input.name.trim(),
        input.urduName || '',
        input.phone || '',
        input.address || '',
        input.email || '',
        invoicePrefix,
        purchasePrefix,
        dbType,
        dbTarget,
        now,
        now,
      ]
    );
  } else {
    getSqliteRegistry()
      .prepare(
        `INSERT INTO vendors
          (id, slug, name, urdu_name, phone, address, email, invoice_prefix, purchase_prefix, db_type, db_target, is_active, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?,?)`
      )
      .run(
        id,
        slug,
        input.name.trim(),
        input.urduName || '',
        input.phone || '',
        input.address || '',
        input.email || '',
        invoicePrefix,
        purchasePrefix,
        dbType,
        dbTarget,
        now,
        now
      );
  }

  const vendor = (await getVendorById(id))!;
  await provisionVendorDatabase(vendor);
  return vendor;
}

export async function updateVendorRecord(
  id: string,
  patch: Partial<Pick<VendorRecord, 'name' | 'urduName' | 'phone' | 'address' | 'email' | 'invoicePrefix' | 'purchasePrefix' | 'isActive'>>
): Promise<VendorRecord | null> {
  await initPlatformRegistry();
  const current = await getVendorById(id);
  if (!current) return null;

  const updated = {
    name: patch.name ?? current.name,
    urduName: patch.urduName ?? current.urduName,
    phone: patch.phone ?? current.phone,
    address: patch.address ?? current.address,
    email: patch.email ?? current.email,
    invoicePrefix: patch.invoicePrefix ?? current.invoicePrefix,
    purchasePrefix: patch.purchasePrefix ?? current.purchasePrefix,
    isActive: patch.isActive ?? current.isActive,
    updatedAt: new Date().toISOString(),
  };

  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    await getPgRegistry().query(
      `UPDATE "${schema}".vendors
       SET name=$1, urdu_name=$2, phone=$3, address=$4, email=$5, invoice_prefix=$6, purchase_prefix=$7, is_active=$8, updated_at=$9
       WHERE id=$10`,
      [
        updated.name,
        updated.urduName,
        updated.phone,
        updated.address,
        updated.email,
        updated.invoicePrefix,
        updated.purchasePrefix,
        updated.isActive,
        updated.updatedAt,
        id,
      ]
    );
  } else {
    getSqliteRegistry()
      .prepare(
        `UPDATE vendors
         SET name=?, urdu_name=?, phone=?, address=?, email=?, invoice_prefix=?, purchase_prefix=?, is_active=?, updated_at=?
         WHERE id=?`
      )
      .run(
        updated.name,
        updated.urduName,
        updated.phone,
        updated.address,
        updated.email,
        updated.invoicePrefix,
        updated.purchasePrefix,
        updated.isActive ? 1 : 0,
        updated.updatedAt,
        id
      );
  }

  return getVendorById(id);
}

export async function indexVendorUserIdentifier(vendorId: string, identifier?: string | null): Promise<void> {
  if (!identifier || !identifier.trim()) return;
  await initPlatformRegistry();
  const normalized = identifier.trim().toLowerCase();
  const now = new Date().toISOString();
  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    await getPgRegistry().query(
      `INSERT INTO "${schema}".vendor_user_index (vendor_id, identifier, created_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (vendor_id, identifier) DO NOTHING`,
      [vendorId, normalized, now]
    );
  } else {
    getSqliteRegistry()
      .prepare(`INSERT OR IGNORE INTO vendor_user_index (vendor_id, identifier, created_at) VALUES (?, ?, ?)`)
      .run(vendorId, normalized, now);
  }
}

export async function clearVendorUserIndex(vendorId: string): Promise<void> {
  await initPlatformRegistry();
  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    await getPgRegistry().query(`DELETE FROM "${schema}".vendor_user_index WHERE vendor_id = $1`, [vendorId]);
  } else {
    getSqliteRegistry().prepare(`DELETE FROM vendor_user_index WHERE vendor_id = ?`).run(vendorId);
  }
}

export async function findVendorsForIdentifier(identifier: string): Promise<VendorRecord[]> {
  await initPlatformRegistry();
  const normalized = identifier.trim().toLowerCase();
  if (isPostgresMode()) {
    const schema = getPlatformSchema();
    const res = await getPgRegistry().query(
      `SELECT v.* FROM "${schema}".vendors v
       INNER JOIN "${schema}".vendor_user_index idx ON idx.vendor_id = v.id
       WHERE idx.identifier = $1
       ORDER BY v.created_at ASC`,
      [normalized]
    );
    return res.rows.map(mapVendorRow);
  }
  const rows = getSqliteRegistry()
    .prepare(
      `SELECT v.* FROM vendors v
       INNER JOIN vendor_user_index idx ON idx.vendor_id = v.id
       WHERE idx.identifier = ?
       ORDER BY v.created_at ASC`
    )
    .all(normalized);
  return rows.map(mapVendorRow);
}

export function getVendorSqlitePath(vendor: VendorRecord): string {
  return path.join(getDemoDataDir(), vendor.dbTarget);
}

function buildPostgresVendorUrl(vendor: VendorRecord): string {
  let baseUrl: string;
  if (vendor.dbType === 'postgres_url') {
    const envVal = process.env[vendor.dbTarget];
    if (!envVal || !envVal.trim()) {
      throw new Error(`Missing env var '${vendor.dbTarget}' for vendor '${vendor.slug}'`);
    }
    baseUrl = envVal.trim();
  } else {
    baseUrl = getPlatformPgUrl();
  }

  const url = new URL(baseUrl);
  if (vendor.dbType === 'postgres_schema') {
    url.searchParams.set('schema', vendor.dbTarget);
  }
  if (url.hostname.includes('-pooler.') && !url.searchParams.has('pgbouncer')) {
    url.searchParams.set('pgbouncer', 'true');
  }
  if (!url.searchParams.has('connection_limit')) {
    url.searchParams.set('connection_limit', process.env.VERCEL ? '2' : '5');
  }
  if (!url.searchParams.has('connect_timeout')) {
    url.searchParams.set('connect_timeout', '15');
  }
  return url.toString();
}

export async function provisionVendorDatabase(vendor: VendorRecord): Promise<void> {
  if (vendor.dbType === 'sqlite') {
    const dbPath = getVendorSqlitePath(vendor);
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const ddlPath = path.join(__dirname, '..', '..', 'prisma', 'tenant_init_sqlite.sql');
    const ddl = fs.readFileSync(ddlPath, 'utf8').replace(/^\uFEFF/, '');
    const db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.exec(ddl);
    db.close();
    return;
  }

  // PostgreSQL schema or dedicated DB URL (prefer unpooled/direct URL for DDL)
  const ddlPath = path.join(__dirname, '..', '..', 'prisma', 'tenant_init_postgres.sql');
  const ddl = fs.readFileSync(ddlPath, 'utf8').replace(/^\uFEFF/, '');
  const rawConnUrl =
    vendor.dbType === 'postgres_url'
      ? (process.env[vendor.dbTarget] || '').trim()
      : getPlatformDirectPgUrl();

  if (!rawConnUrl) {
    throw new Error(`Cannot provision PostgreSQL DB for vendor '${vendor.slug}': connection URL missing.`);
  }

  const tempPool = new Pool({ connectionString: rawConnUrl, max: 1 });
  const client = await tempPool.connect();
  try {
    if (vendor.dbType === 'postgres_schema') {
      const schemaName = vendor.dbTarget;
      if (!/^[a-z][a-z0-9_]*$/.test(schemaName)) {
        throw new Error(`Invalid schema name: ${schemaName}`);
      }
      await client.query(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`);
      await client.query(`SET search_path TO "${schemaName}"`);
    }
    await client.query(ddl);
  } finally {
    client.release();
    await tempPool.end();
  }
}

export async function wipeVendorDatabase(vendor: VendorRecord): Promise<void> {
  await disposeTenantClient(vendor.id);

  if (vendor.dbType === 'sqlite') {
    const dbPath = getVendorSqlitePath(vendor);
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(dbPath + suffix)) {
        fs.unlinkSync(dbPath + suffix);
      }
    }
    await provisionVendorDatabase(vendor);
    return;
  }

  const rawConnUrl =
    vendor.dbType === 'postgres_url'
      ? (process.env[vendor.dbTarget] || '').trim()
      : getPlatformDirectPgUrl();

  const tempPool = new Pool({ connectionString: rawConnUrl, max: 1 });
  const client = await tempPool.connect();
  try {
    if (vendor.dbType === 'postgres_schema') {
      const schemaName = vendor.dbTarget;
      await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    } else {
      await client.query(`DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;`);
    }
  } finally {
    client.release();
    await tempPool.end();
  }
  await provisionVendorDatabase(vendor);
}

export async function disposeTenantClient(vendorId: string): Promise<void> {
  const existing = state.tenantClientCache.get(vendorId);
  if (existing) {
    try {
      await existing.$disconnect();
    } catch {
      // ignore disconnect errors
    }
    state.tenantClientCache.delete(vendorId);
  }
}

export async function getTenantPrismaClient(vendor: VendorRecord): Promise<any> {
  const cached = state.tenantClientCache.get(vendor.id);
  if (cached) return cached;

  let client: any;
  if (vendor.dbType === 'sqlite') {
    const dbPath = getVendorSqlitePath(vendor);
    if (!fs.existsSync(dbPath)) {
      await provisionVendorDatabase(vendor);
    }
    const sqliteUrl = `file:${dbPath.replace(/\\/g, '/')}`;
    client = new SqliteClient({
      datasources: {
        db: { url: sqliteUrl },
      },
      log: ['error'],
    });
    await client.$connect();
    try {
      await client.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
      await client.$queryRawUnsafe('PRAGMA synchronous = NORMAL;');
      await client.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');
    } catch {
      // non-fatal
    }
  } else {
    const connectionUrl = buildPostgresVendorUrl(vendor);
    const { PrismaClient: PostgresClient } = require('@prisma/client-postgres');
    client = new PostgresClient({
      datasources: {
        db: { url: connectionUrl },
      },
      log: ['error'],
    });
    await client.$connect();
  }

  state.tenantClientCache.set(vendor.id, client);
  return client;
}
