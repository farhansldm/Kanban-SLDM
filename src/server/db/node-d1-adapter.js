/**
 * SLDM Kanban — D1-Compatible SQLite Adapter for Node.js (`better-sqlite3`)
 *
 * Exposes the exact same async PreparedStatement + transactional `db.batch()` API
 * as Cloudflare D1 (`prepare(sql).bind(...).first() / .all() / .run()`, `batch()`).
 *
 * Why this matters:
 * 1. SLDM can deploy the exact same application on existing Node.js hosting OR
 *    Cloudflare Workers + D1 without rewriting a single SQL query or repository.
 * 2. Local development (`npm run dev`) and integration tests (`npm test`) run
 *    against real SQLite with zero cloud account setup required.
 */

import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

// Keep compiled SQL local to its connection. Bound values and results are never cached.
const statementCaches = new WeakMap();
function cachedStatement(sqlite, sql) {
  let cache = statementCaches.get(sqlite);
  if (!cache) {
    cache = new Map();
    statementCaches.set(sqlite, cache);
  }
  if (!cache.has(sql)) {
    if (cache.size >= 128) cache.delete(cache.keys().next().value);
    cache.set(sql, sqlite.prepare(sql));
  }
  return cache.get(sql);
}

class NodeD1PreparedStatement {
  /**
   * @param {import('better-sqlite3').Database} sqlite
   * @param {string} sql
   * @param {Array<any>} [boundValues=[]]
   */
  constructor(sqlite, sql, boundValues = []) {
    this._sqlite = sqlite;
    this._sql = sql;
    this._params = boundValues;
  }

  /**
   * Returns a cloned prepared statement bound with the supplied positional parameters.
   * Converts `undefined` to `null` to match D1 parameter binding semantics.
   */
  bind(...values) {
    const normalized = values.map((v) => {
      if (v === undefined) return null;
      if (typeof v === 'boolean') return v ? 1 : 0;
      return v;
    });
    return new NodeD1PreparedStatement(this._sqlite, this._sql, normalized);
  }

  _executeSync() {
    const stmt = cachedStatement(this._sqlite, this._sql);
    if (stmt.reader) {
      const rows = stmt.all(...this._params);
      return {
        results: rows,
        success: true,
        meta: { changes: 0, last_row_id: 0, rows_read: rows.length, rows_written: 0 },
      };
    }
    const info = stmt.run(...this._params);
    return {
      results: [],
      success: true,
      meta: {
        changes: info.changes,
        last_row_id: Number(info.lastInsertRowid || 0),
        rows_read: 0,
        rows_written: info.changes,
      },
    };
  }

  async first(colName) {
    const stmt = cachedStatement(this._sqlite, this._sql);
    const row = stmt.get(...this._params) ?? null;
    if (!row) return null;
    if (colName !== undefined) {
      return Object.prototype.hasOwnProperty.call(row, colName) ? row[colName] : null;
    }
    return row;
  }

  async all() {
    return this._executeSync();
  }

  async run() {
    return this._executeSync();
  }
}

export class NodeD1Database {
  /**
   * @param {string} dbFilePath - File path or ':memory:' for isolated tests
   */
  constructor(dbFilePath) {
    if (dbFilePath !== ':memory:') {
      const dir = path.dirname(path.resolve(dbFilePath));
      fs.mkdirSync(dir, { recursive: true });
    }
    this.sqlite = new Database(dbFilePath);
    this.sqlite.pragma('foreign_keys = ON');
    if (dbFilePath !== ':memory:') {
      this.sqlite.pragma('journal_mode = WAL');
      this.sqlite.pragma('busy_timeout = 5000');
    }
  }

  prepare(sql) {
    return new NodeD1PreparedStatement(this.sqlite, sql);
  }

  /**
   * Executes all statements inside a single atomic SQLite transaction.
   * If any statement fails (constraint, trigger RAISE(ABORT), etc.), every prior
   * statement in the batch rolls back cleanly—matching Cloudflare D1 `db.batch()`.
   * @param {Array<NodeD1PreparedStatement>} statements
   */
  async batch(statements) {
    if (!Array.isArray(statements) || statements.length === 0) {
      return [];
    }
    const tx = this.sqlite.transaction((stmts) => {
      const outputs = [];
      for (const s of stmts) {
        outputs.push(s._executeSync());
      }
      return outputs;
    });
    // A board read needs a consistent snapshot without reserving the writer lock.
    const readsOnly = statements.every(s => cachedStatement(this.sqlite, s._sql).readonly);
    return readsOnly ? tx.deferred(statements) : tx.immediate(statements);
  }

  async exec(rawSql) {
    this.sqlite.exec(rawSql);
    return { count: 1, duration: 0 };
  }

  close() {
    this.sqlite.close();
  }
}

let sharedNodeDb = null;

/**
 * Returns or initializes the singleton NodeD1Database for Node.js server execution.
 * @param {string} [customPath]
 * @returns {NodeD1Database}
 */
export function getNodeDatabase(customPath) {
  if (!sharedNodeDb) {
    const dbPath = customPath || process.env.SQLITE_DB_PATH || './data/sldm-kanban.db';
    sharedNodeDb = new NodeD1Database(dbPath);
  }
  return sharedNodeDb;
}
