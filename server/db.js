import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.resolve(__dirname, '..', 'data', 'rotas.db');

export function createDatabase(dbPath = process.env.DB_PATH || DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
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

    CREATE INDEX IF NOT EXISTS idx_addresses_active ON addresses(active);
    CREATE INDEX IF NOT EXISTS idx_routes_status ON routes(status);
    CREATE INDEX IF NOT EXISTS idx_route_stops_route ON route_stops(route_id, stop_order);
  `);

  return db;
}

export function formatFullAddress(addr) {
  const line1 = [addr.street, addr.number].filter(Boolean).join(', ');
  const comp = addr.complement ? ` (${addr.complement})` : '';
  const bairro = addr.neighborhood ? ` - ${addr.neighborhood}` : '';
  const cityState = [addr.city, addr.state].filter(Boolean).join('/');
  const cep = addr.cep ? ` - CEP ${addr.cep}` : '';
  return `${line1}${comp}${bairro}, ${cityState}${cep}`;
}
