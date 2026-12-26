import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.resolve(__dirname, '..', 'data', 'rotas.db');

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS addresses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    cep TEXT DEFAULT '',
    street TEXT NOT NULL,
    number TEXT DEFAULT '',
    complement TEXT DEFAULT '',
    neighborhood TEXT DEFAULT '',
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    notes TEXT DEFAULT '',
    delivery_window TEXT DEFAULT '',
    lat REAL,
    lng REAL,
    geocode_status TEXT NOT NULL DEFAULT 'pending',
    is_depot INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS drivers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    vehicle_type TEXT NOT NULL DEFAULT 'Carro',
    vehicle_plate TEXT DEFAULT '',
    max_stops INTEGER NOT NULL DEFAULT 25,
    color TEXT NOT NULL DEFAULT '#2563eb',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS routes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    scheduled_date TEXT NOT NULL,
    driver_id INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
    depot_id INTEGER REFERENCES addresses(id) ON DELETE SET NULL,
    return_to_depot INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'planejada',
    total_distance_m REAL NOT NULL DEFAULT 0,
    total_duration_s REAL NOT NULL DEFAULT 0,
    polyline_json TEXT NOT NULL DEFAULT '[]',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS route_stops (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    route_id INTEGER NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
    address_id INTEGER REFERENCES addresses(id) ON DELETE SET NULL,
    stop_order INTEGER NOT NULL,
    recipient_name TEXT NOT NULL,
    full_address TEXT NOT NULL,
    phone TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    delivery_window TEXT DEFAULT '',
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'pendente',
    leg_distance_m REAL NOT NULL DEFAULT 0,
    leg_duration_s REAL NOT NULL DEFAULT 0,
    delivered_at TEXT,
    delivery_notes TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS geo_cache (
    cache_key TEXT PRIMARY KEY,
    cep TEXT DEFAULT '',
    address TEXT DEFAULT '',
    number TEXT DEFAULT '',
    neighborhood TEXT DEFAULT '',
    city TEXT DEFAULT '',
    uf TEXT DEFAULT '',
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    precision_type TEXT NOT NULL DEFAULT 'exact',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_addresses_active ON addresses(active);
  CREATE INDEX IF NOT EXISTS idx_routes_status ON routes(status);
  CREATE INDEX IF NOT EXISTS idx_route_stops_route ON route_stops(route_id, stop_order);
  CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
`;

function toPlainValue(value) {
  return typeof value === 'bigint' ? Number(value) : value;
}

function normalizeParams(params = []) {
  return Array.from(params, (param) => (param === undefined ? null : param));
}

function mapLibsqlRows(result) {
  const columns = Array.isArray(result?.columns) ? result.columns : [];
  const rows = Array.isArray(result?.rows) ? result.rows : [];
  return rows.map((row) => {
    const plain = {};
    if (columns.length > 0) {
      for (let i = 0; i < columns.length; i++) {
        const col = columns[i];
        const val = row[i] !== undefined ? row[i] : row[col];
        plain[col] = toPlainValue(val);
      }
    } else {
      for (const [key, val] of Object.entries(row)) {
        if (!/^\d+$/.test(key)) {
          plain[key] = toPlainValue(val);
        }
      }
    }
    return plain;
  });
}

function toPlainSqliteRow(row) {
  const plain = {};
  for (const [key, val] of Object.entries(row)) {
    plain[key] = toPlainValue(val);
  }
  return plain;
}

function createExecutor(runner) {
  return {
    async get(sql, params = []) {
      const result = await runner.execute({ sql, args: normalizeParams(params) });
      return mapLibsqlRows(result)[0];
    },
    async all(sql, params = []) {
      const result = await runner.execute({ sql, args: normalizeParams(params) });
      return mapLibsqlRows(result);
    },
    async run(sql, params = []) {
      const res = await runner.execute({ sql, args: normalizeParams(params) });
      return {
        changes: Number(res?.rowsAffected ?? 0),
        lastInsertRowid: Number(res?.lastInsertRowid ?? 0),
      };
    },
  };
}

export function createTursoAdapter(client) {
  const rootExec = createExecutor(client);

  return {
    storageMode: 'turso',
    ...rootExec,
    async exec(sql) {
      await client.executeMultiple(sql);
    },
    async transaction(fn) {
      const tx = await client.transaction('write');
      const txAdapter = createExecutor(tx);
      try {
        const result = await fn(txAdapter);
        await tx.commit();
        return result;
      } catch (err) {
        try {
          await tx.rollback();
        } catch {
          // ignora erro secundário de rollback
        }
        throw err;
      } finally {
        try {
          tx.close();
        } catch {
          // ignora erro secundário ao fechar transação
        }
      }
    },
    async close() {
      if (typeof client.close === 'function') {
        await client.close();
      }
    },
  };
}

function createSqliteAdapter(rawDb, storageMode) {
  let opQueue = Promise.resolve();

  function enqueue(fn) {
    const task = opQueue.then(() => fn());
    opQueue = task.catch(() => {});
    return task;
  }

  const rawExec = {
    async get(sql, params = []) {
      const row = rawDb.prepare(sql).get(...normalizeParams(params));
      return row ? toPlainSqliteRow(row) : undefined;
    },
    async all(sql, params = []) {
      return rawDb.prepare(sql).all(...normalizeParams(params)).map(toPlainSqliteRow);
    },
    async run(sql, params = []) {
      const info = rawDb.prepare(sql).run(...normalizeParams(params));
      return {
        changes: Number(info?.changes ?? 0),
        lastInsertRowid: Number(info?.lastInsertRowid ?? 0),
      };
    },
  };

  const adapter = {
    storageMode,
    get(sql, params = []) {
      return enqueue(() => rawExec.get(sql, params));
    },
    all(sql, params = []) {
      return enqueue(() => rawExec.all(sql, params));
    },
    run(sql, params = []) {
      return enqueue(() => rawExec.run(sql, params));
    },
    exec(sql) {
      return enqueue(() => {
        rawDb.exec(sql);
      });
    },
    transaction(fn) {
      return enqueue(async () => {
        rawDb.exec('BEGIN IMMEDIATE');
        try {
          const result = await fn(rawExec);
          rawDb.exec('COMMIT');
          return result;
        } catch (err) {
          try {
            rawDb.exec('ROLLBACK');
          } catch {
            // ignora erro secundário de rollback
          }
          throw err;
        }
      });
    },
    close() {
      return enqueue(() => {
        rawDb.close();
      });
    },
  };

  return adapter;
}

async function runSafeMigrations(adapter) {
  const additions = [
    { table: 'addresses', column: 'delivery_window', definition: "TEXT DEFAULT ''" },
    { table: 'route_stops', column: 'delivery_window', definition: "TEXT DEFAULT ''" },
  ];

  for (const { table, column, definition } of additions) {
    const cols = await adapter.all(`PRAGMA table_info(${table})`);
    const exists = cols.some((c) => c.name === column);
    if (!exists) {
      await adapter.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
    }
  }
}

export async function createDatabase(optionsOrPath = {}) {
  const options =
    typeof optionsOrPath === 'string' ? { dbPath: optionsOrPath } : optionsOrPath || {};
  const explicitPath = options.dbPath;
  const isMemory = optionsOrPath === ':memory:' || explicitPath === ':memory:';

  if (isMemory) {
    const { DatabaseSync } = await import('node:sqlite');
    const rawDb = new DatabaseSync(':memory:');
    rawDb.exec('PRAGMA foreign_keys = ON;');
    rawDb.exec(SCHEMA_SQL);
    const adapter = createSqliteAdapter(rawDb, 'memory');
    await runSafeMigrations(adapter);
    return adapter;
  }

  const tursoUrl = options.url || process.env.TURSO_DATABASE_URL;
  if (tursoUrl) {
    const { createClient } = await import('@libsql/client/web');
    const httpUrl = String(tursoUrl).trim().replace(/^libsql:\/\//i, 'https://');
    const client = createClient({
      url: httpUrl,
      authToken: options.authToken ?? process.env.TURSO_AUTH_TOKEN,
    });
    const adapter = createTursoAdapter(client);
    await adapter.exec(SCHEMA_SQL);
    await runSafeMigrations(adapter);
    return adapter;
  }

  const { DatabaseSync } = await import('node:sqlite');
  const resolvedPath =
    explicitPath ||
    process.env.DB_PATH ||
    (process.env.VERCEL ? path.join(os.tmpdir(), 'rotas.db') : DEFAULT_DB_PATH);

  const storageMode =
    resolvedPath === ':memory:'
      ? 'memory'
      : process.env.VERCEL && !explicitPath && !process.env.DB_PATH
        ? 'vercel-tmp'
        : 'local-sqlite';

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const rawDb = new DatabaseSync(resolvedPath);
  rawDb.exec('PRAGMA foreign_keys = ON;');
  if (resolvedPath !== ':memory:') {
    rawDb.exec('PRAGMA journal_mode = WAL;');
  }
  rawDb.exec(SCHEMA_SQL);

  if (storageMode === 'vercel-tmp') {
    console.warn(
      '[RotaFácil] TURSO_DATABASE_URL não configurada; usando SQLite temporário em /tmp/rotas.db.'
    );
  }

  const adapter = createSqliteAdapter(rawDb, storageMode);
  await runSafeMigrations(adapter);
  return adapter;
}

export function formatFullAddress(addr) {
  const line1 = [addr.street, addr.number].filter(Boolean).join(', ');
  const comp = addr.complement ? ` (${addr.complement})` : '';
  const bairro = addr.neighborhood ? ` - ${addr.neighborhood}` : '';
  const cityState = [addr.city, addr.state].filter(Boolean).join('/');
  const cep = addr.cep ? ` - CEP ${addr.cep}` : '';
  return `${line1}${comp}${bairro}, ${cityState}${cep}`;
}
