/**
 * Database Layer - SQLite3 Persistence
 * Handles all database initialization, schema, and queries
 */

import { Database } from "bun:sqlite";
import {
  QueueItem,
  QueueItemStatus,
  RelaySettings,
  DeliveryLogEntry,
  DeliveryLogStatus,
} from "@queue/shared";

// Database instance (singleton)
let db: Database | null = null;

/**
 * Get or initialize the database connection
 */
export function getDb(): Database {
  if (!db) {
    throw new Error("Database not initialized. Call initializeDb() first.");
  }
  return db;
}

/**
 * Initialize database connection and schema
 */
export function initializeDb(databasePath: string): Database {
  db = new Database(databasePath);

  // Enable foreign keys and WAL mode for better concurrency
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");

  // Create schema if tables don't exist
  createSchema();

  return db;
}

/**
 * Create or verify database schema
 */
function createSchema() {
  if (!db) return;

  // Relay Settings table (single-row config store)
  db.exec(`
    CREATE TABLE IF NOT EXISTS relay_settings (
      id TEXT PRIMARY KEY,
      target_url TEXT NOT NULL,
      extra_params TEXT NOT NULL,
      headers TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  // Queued Events table
  db.exec(`
    CREATE TABLE IF NOT EXISTS queued_events (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending', 'delivered', 'failed')),
      target_url TEXT NOT NULL,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      max_retries INTEGER NOT NULL DEFAULT 10,
      next_attempt_at INTEGER NOT NULL,
      last_attempt_at INTEGER,
      last_error TEXT,
      created_at INTEGER NOT NULL,
      CONSTRAINT delivery_not_duplicate CHECK(
        status != 'delivered' OR last_attempt_at IS NOT NULL
      )
    );
  `);

  // Index for efficient queue polling
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_queued_events_next_attempt
    ON queued_events(status, next_attempt_at)
    WHERE status = 'pending';
  `);

  // Index for created_at (for sorting)
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_queued_events_created
    ON queued_events(created_at DESC);
  `);

  // Delivery Log table (append-only audit history of every delivery outcome).
  // The queue itself only holds live work (pending/failed); this table is the
  // "what happened" record and is pruned on a retention window.
  db.exec(`
    CREATE TABLE IF NOT EXISTS delivery_log (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('delivered', 'failed', 'queued')),
      target_url TEXT NOT NULL,
      status_code INTEGER,
      error TEXT,
      attempt INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );
  `);

  // Index for log listing / retention pruning
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_delivery_log_created
    ON delivery_log(created_at DESC);
  `);
}

// ============================================================================
// Relay Settings Repository
// ============================================================================

export function getRelaySettings(): RelaySettings | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM relay_settings LIMIT 1")
    .get() as Record<string, unknown> | undefined;

  if (!row) return null;

  return {
    id: row.id as string,
    targetUrl: row.target_url as string,
    extraParams: JSON.parse(row.extra_params as string),
    headers: JSON.parse(row.headers as string),
    enabled: (row.enabled as number) === 1,
    createdAt: row.created_at as number,
    updatedAt: row.updated_at as number,
  };
}

export function setRelaySettings(settings: {
  targetUrl: string;
  extraParams: Record<string, unknown>;
  headers: Record<string, string>;
  enabled: boolean;
}): RelaySettings {
  const db = getDb();
  const now = Date.now();
  const id = "relay-settings-1"; // Single row with fixed ID

  // Upsert: delete existing then insert
  const existing = getRelaySettings();
  if (existing) {
    db.prepare("DELETE FROM relay_settings WHERE id = ?").run(id);
  }

  db.prepare(
    `
    INSERT INTO relay_settings (id, target_url, extra_params, headers, enabled, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `
  ).run(
    id,
    settings.targetUrl,
    JSON.stringify(settings.extraParams),
    JSON.stringify(settings.headers),
    settings.enabled ? 1 : 0,
    existing?.createdAt || now,
    now
  );

  return {
    id,
    targetUrl: settings.targetUrl,
    extraParams: settings.extraParams,
    headers: settings.headers,
    enabled: settings.enabled,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
}

// ============================================================================
// Queue Events Repository
// ============================================================================

export function insertQueueEvent(event: {
  id: string;
  payload: unknown;
  targetUrl: string;
  maxRetries: number;
  nextAttemptAt: number;
}): void {
  const db = getDb();
  const now = Date.now();

  db.prepare(
    `
    INSERT INTO queued_events (
      id, payload, status, target_url, attempt_count, max_retries,
      next_attempt_at, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `
  ).run(
    event.id,
    JSON.stringify(event.payload),
    "pending",
    event.targetUrl,
    0,
    event.maxRetries,
    event.nextAttemptAt,
    now
  );
}

export function getQueueEvent(id: string): QueueItem | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM queued_events WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;

  if (!row) return null;

  return rowToQueueItem(row);
}

export function getPendingQueueEvents(): QueueItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      `
    SELECT * FROM queued_events
    WHERE status = 'pending' AND next_attempt_at <= ?
    ORDER BY next_attempt_at ASC
    LIMIT 100
  `
    )
    .all(Date.now()) as Record<string, unknown>[];

  return rows.map(rowToQueueItem);
}

/**
 * Get every pending event regardless of its scheduled next_attempt_at.
 * Used by the "send entire queue now" manual flush.
 */
export function getAllPendingQueueEvents(limit = 100): QueueItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      `
    SELECT * FROM queued_events
    WHERE status = 'pending'
    ORDER BY next_attempt_at ASC
    LIMIT ?
  `
    )
    .all(limit) as Record<string, unknown>[];

  return rows.map(rowToQueueItem);
}

export function listQueueEvents(limit = 50, offset = 0): QueueItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      `
    SELECT * FROM queued_events
    ORDER BY created_at DESC
    LIMIT ? OFFSET ?
  `
    )
    .all(limit, offset) as Record<string, unknown>[];

  return rows.map(rowToQueueItem);
}

export function countQueueEventsByStatus(): Record<string, number> {
  const db = getDb();
  const rows = db
    .prepare(
      `
    SELECT status, COUNT(*) as count
    FROM queued_events
    GROUP BY status
  `
    )
    .all() as Array<{ status: string; count: number }>;

  return rows.reduce(
    (acc, row) => {
      acc[row.status] = row.count;
      return acc;
    },
    {
      pending: 0,
      delivered: 0,
      failed: 0,
    } as Record<string, number>
  );
}

export function updateQueueEventStatus(
  id: string,
  status: QueueItemStatus,
  error?: string
): void {
  const db = getDb();
  const now = Date.now();

  db.prepare(
    `
    UPDATE queued_events
    SET status = ?, last_attempt_at = ?, last_error = ?
    WHERE id = ?
  `
  ).run(status, now, error || null, id);
}

export function updateQueueEventNextAttempt(
  id: string,
  nextAttemptAt: number,
  error?: string
): void {
  const db = getDb();
  const now = Date.now();

  db.prepare(
    `
    UPDATE queued_events
    SET attempt_count = attempt_count + 1, next_attempt_at = ?, last_attempt_at = ?, last_error = ?
    WHERE id = ?
  `
  ).run(nextAttemptAt, now, error || null, id);
}

export function deleteQueueEvent(id: string): void {
  const db = getDb();
  db.prepare("DELETE FROM queued_events WHERE id = ?").run(id);
}

export function deleteQueueEventsByStatus(status: QueueItemStatus): number {
  const db = getDb();
  const result = db
    .prepare("DELETE FROM queued_events WHERE status = ?")
    .run(status);

  return (result.changes as number) || 0;
}

export function deleteAllQueueEvents(): number {
  const db = getDb();
  const result = db.prepare("DELETE FROM queued_events").run();
  return (result.changes as number) || 0;
}

// ============================================================================
// Delivery Log Repository
// ============================================================================

export function insertDeliveryLog(entry: {
  eventId: string;
  status: DeliveryLogStatus;
  targetUrl: string;
  statusCode?: number;
  error?: string;
  attempt: number;
}): void {
  const db = getDb();
  db.prepare(
    `
    INSERT INTO delivery_log (id, event_id, status, target_url, status_code, error, attempt, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `
  ).run(
    crypto.randomUUID(),
    entry.eventId,
    entry.status,
    entry.targetUrl,
    entry.statusCode ?? null,
    entry.error ?? null,
    entry.attempt,
    Date.now()
  );
}

export function listDeliveryLog(limit = 100, offset = 0): DeliveryLogEntry[] {
  const db = getDb();
  const rows = db
    .prepare(
      `
    SELECT * FROM delivery_log
    ORDER BY created_at DESC
    LIMIT ? OFFSET ?
  `
    )
    .all(limit, offset) as Record<string, unknown>[];

  return rows.map((row) => ({
    id: row.id as string,
    eventId: row.event_id as string,
    status: row.status as DeliveryLogStatus,
    targetUrl: row.target_url as string,
    statusCode: (row.status_code as number | null) ?? undefined,
    error: (row.error as string | null) ?? undefined,
    attempt: row.attempt as number,
    createdAt: row.created_at as number,
  }));
}

export function countDeliveryLog(): number {
  const db = getDb();
  const row = db
    .prepare("SELECT COUNT(*) as count FROM delivery_log")
    .get() as { count: number };
  return row.count;
}

/**
 * Delete delivery log entries older than the given cutoff timestamp.
 * Returns the number of pruned rows.
 */
export function deleteDeliveryLogsOlderThan(cutoffMs: number): number {
  const db = getDb();
  const result = db
    .prepare("DELETE FROM delivery_log WHERE created_at < ?")
    .run(cutoffMs);
  return (result.changes as number) || 0;
}

// ============================================================================
// Helpers
// ============================================================================

function rowToQueueItem(row: Record<string, unknown>): QueueItem {
  return {
    id: row.id as string,
    payload: JSON.parse(row.payload as string),
    status: row.status as QueueItemStatus,
    targetUrl: row.target_url as string,
    attemptCount: row.attempt_count as number,
    maxRetries: row.max_retries as number,
    nextAttemptAt: row.next_attempt_at as number,
    lastAttemptAt: row.last_attempt_at as number | undefined,
    lastError: row.last_error as string | undefined,
    createdAt: row.created_at as number,
  };
}

/**
 * Close database connection (for graceful shutdown)
 */
export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}
