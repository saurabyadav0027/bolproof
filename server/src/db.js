import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './sqlite.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'bolproof.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = openDatabase(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL UNIQUE,
  pin_hash    TEXT NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('worker', 'employer')),
  language    TEXT NOT NULL DEFAULT 'hi',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS commitments (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  worker_id       INTEGER NOT NULL REFERENCES users(id),
  employer_id     INTEGER REFERENCES users(id),
  employer_name   TEXT,
  employer_phone  TEXT,
  work_type       TEXT,
  location        TEXT,
  start_date      TEXT,
  days_worked     REAL NOT NULL DEFAULT 0,
  daily_wage      REAL NOT NULL DEFAULT 0,
  total_override  REAL,
  promised_date   TEXT,
  status          TEXT NOT NULL DEFAULT 'self_reported'
                  CHECK (status IN ('self_reported', 'pending_ack', 'acknowledged', 'disputed', 'settled')),
  transcript      TEXT,
  notes           TEXT,
  client_draft_id TEXT UNIQUE,
  consent_at      TEXT,
  acknowledged_at TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payments (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  commitment_id    INTEGER NOT NULL REFERENCES commitments(id) ON DELETE CASCADE,
  amount           REAL NOT NULL CHECK (amount > 0),
  paid_on          TEXT,
  note             TEXT,
  kind             TEXT NOT NULL DEFAULT 'later' CHECK (kind IN ('initial', 'later', 'adjustment')),
  reported_by      INTEGER REFERENCES users(id),
  reported_by_role TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

-- An employer's own version of the figures when they disagree with the worker.
CREATE TABLE IF NOT EXISTS responses (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  commitment_id  INTEGER NOT NULL REFERENCES commitments(id) ON DELETE CASCADE,
  employer_id    INTEGER NOT NULL REFERENCES users(id),
  days_worked    REAL,
  daily_wage     REAL,
  amount_paid    REAL,
  note           TEXT,
  resolved       INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Chronological history of everything that happened to a commitment.
CREATE TABLE IF NOT EXISTS events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  commitment_id  INTEGER NOT NULL REFERENCES commitments(id) ON DELETE CASCADE,
  actor_id       INTEGER REFERENCES users(id),
  actor_role     TEXT,
  type           TEXT NOT NULL,
  details        TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_commitments_worker ON commitments(worker_id);
CREATE INDEX IF NOT EXISTS idx_commitments_employer ON commitments(employer_id);
CREATE INDEX IF NOT EXISTS idx_commitments_employer_phone ON commitments(employer_phone);
CREATE INDEX IF NOT EXISTS idx_payments_commitment ON payments(commitment_id);
CREATE INDEX IF NOT EXISTS idx_events_commitment ON events(commitment_id);
`);

export function logEvent(commitmentId, user, type, details = null) {
  db.prepare(
    'INSERT INTO events (commitment_id, actor_id, actor_role, type, details) VALUES (?, ?, ?, ?, ?)'
  ).run(commitmentId, user ? user.id : null, user ? user.role : 'system', type, details ? JSON.stringify(details) : null);
}

// Keep the last 10 digits so "+91 98765 43210" and "9876543210" match.
export function normalisePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}
