const Database = require("better-sqlite3");
const path = require("node:path");
const fs = require("node:fs");

let connection;
function usersDb() {
  if (connection) return connection;
  const filename = path.resolve((process.env.DATABASE_PATH || "./data/uperfumes.sqlite") + ".users.sqlite");
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      salt BLOB NOT NULL,
      password_hash BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      account_key TEXT UNIQUE NOT NULL DEFAULT (lower(hex(randomblob(16)))),
      full_name TEXT NOT NULL DEFAULT '',
      rut TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      commune TEXT NOT NULL DEFAULT '',
      region TEXT NOT NULL DEFAULT '',
      photo TEXT NOT NULL DEFAULT '',
      autofill INTEGER NOT NULL DEFAULT 0
    );
    INSERT OR IGNORE INTO profiles(user_id) SELECT id FROM users;
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
  `);
  connection = db;
  return db;
}
module.exports = usersDb;
