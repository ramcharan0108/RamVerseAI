import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let dbInstance: DatabaseSync | null = null;

function tableHasColumn(db: DatabaseSync, table: string, column: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name?: string }>;
  return cols.some((c) => c.name === column);
}

function runMigrations(db: DatabaseSync): void {
  // Add user_id column cleanly to legacy single-user tables if missing
  const scopedTables = [
    'conversations',
    'memories',
    'tasks',
    'reminders',
    'documents',
    'pending_actions',
    'oauth_states',
  ];

  for (const table of scopedTables) {
    if (!tableHasColumn(db, table, 'user_id')) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN user_id TEXT`);
    }
    db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_user ON ${table}(user_id)`);
  }

  // Upgrade legacy oauth_tokens table (PK: provider) -> composite PK (user_id, provider)
  if (!tableHasColumn(db, 'oauth_tokens', 'user_id')) {
    db.exec(`
      ALTER TABLE oauth_tokens RENAME TO oauth_tokens_legacy;
      CREATE TABLE oauth_tokens (
        user_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        access_token_enc TEXT NOT NULL,
        refresh_token_enc TEXT,
        scope TEXT,
        expiry_date INTEGER,
        account_email TEXT,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, provider),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      DROP TABLE oauth_tokens_legacy;
    `);
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dbDir = path.dirname(config.databasePath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  if (!fs.existsSync(config.uploadDir)) {
    fs.mkdirSync(config.uploadDir, { recursive: true });
  }

  const db = new DatabaseSync(config.databasePath);
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
  db.exec(schemaSql);
  runMigrations(db);

  dbInstance = db;
  return db;
}

export function claimLegacyDataForFirstUser(userId: string): void {
  const db = getDb();
  const tables = ['conversations', 'memories', 'tasks', 'reminders', 'documents', 'pending_actions'];
  for (const table of tables) {
    db.prepare(`UPDATE ${table} SET user_id = ? WHERE user_id IS NULL`).run(userId);
  }
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function normalizeRow<T>(row: unknown): T | null {
  if (!row || typeof row !== 'object') return null;
  return { ...(row as Record<string, unknown>) } as T;
}

export function normalizeRows<T>(rows: unknown[]): T[] {
  return rows.map((row) => ({ ...(row as Record<string, unknown>) }) as T);
}
