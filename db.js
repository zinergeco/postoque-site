/*
 * Real, file-backed persistence for the one thing this marketing site
 * actually needs to remember: beta signups. Everything else on this site
 * is stateless (the demo login is a single env-var-configured account).
 *
 * Mirrors product-app/db.js's own conventions on purpose (better-sqlite3,
 * WAL mode, a data/ dir under a mounted volume) so this codebase reads the
 * same way as the rest of the PostoQue project. Pinned to better-sqlite3
 * 12.4.1 in package.json — see decisions.md's "app.postoque.com deployment"
 * entry: v13.0.3 segfaults on this host's native build, 12.4.1 doesn't.
 */
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'beta.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS beta_signups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  company TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

module.exports = db;
