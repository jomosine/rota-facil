import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createDatabase, createTursoAdapter } from '../db.js';
import { createApp } from '../index.js';
import vercelHandler from '../../api/index.js';
import {
  buildHaversineMatrix,
  clusterStopsForDrivers,
  solveTspOrder,
} from '../services/routing.js';
import { buildCacheKey, NominatimQueue } from '../services/geoQueueAndCache.js';
import {
  buildHaversineMatrix as buildOsrmHaversineMatrix,
  getOsrmMatrix,
  getOsrmRouteGeometry,
} from '../services/osrmService.js';
import { getCsvTemplate, parseSpreadsheetBuffer } from '../services/importer.js';

describe('Algoritmos de Roteirização', () => {
  it('solveTspOrder encontra ordem mais curta do que sequência embaralhada', () => {
    const points = [
      { lat: -23.55, lng: -46.63 }, // Depósito
      { lat: -23.59, lng: -46.63 }, // Sul distante
      { lat: -23.56, lng: -46.63 }, // Próximo ao depósito
      { lat: -23.57, lng: -46.63 }, // Intermediário
      { lat: -23.58, lng: -46.63 }, // Mais ao sul
    ];
    const { durations } = buildHaversineMatrix(points);
    const order = solveTspOrder(durations, false);
    assert.deepEqual(order, [2, 3, 4, 1]);
  });

  it('clusterStopsForDrivers distribui paradas entre múltiplos motoristas respeitando max_stops', () => {
    const depot = { lat: -23.55, lng: -46.63 };
    const stops = [
      { id: 1, lat: -23.54, lng: -46.64 },
      { id: 2, lat: -23.53, lng: -46.62 },
      { id: 3, lat: -23.56, lng: -46.61 },
      { id: 4, lat: -23.57, lng: -46.65 },
      { id: 5, lat: -23.55, lng: -46.66 },
    ];
    const drivers = [
      { id: 10, name: 'Moto', max_stops: 2 },
      { id: 20, name: 'Van', max_stops: 4 },
    ];

    const clusters = clusterStopsForDrivers(depot, stops, drivers);
    assert.equal(clusters.length, 2);
    assert.equal(clusters[0].stops.length + clusters[1].stops.length, 5);
    assert.ok(clusters[0].stops.length <= 2);
    assert.ok(clusters[1].stops.length <= 4);
  });
});

describe('Importador de Planilhas', () => {
  it('parseSpreadsheetBuffer lê CSV brasileiro com separador ponto-e-vírgula e acentos', () => {
    const csv = getCsvTemplate();
    const result = parseSpreadsheetBuffer(Buffer.from(csv, 'utf8'), 'modelo_enderecos.csv');
    assert.equal(result.totalRows, 2);
    assert.equal(result.valid.length, 2);
    assert.equal(result.invalid.length, 0);
    assert.equal(result.valid[0].name, 'Padaria Central');
    assert.equal(result.valid[0].city, 'São Paulo');
    assert.equal(result.valid[0].state, 'SP');
  });
});

describe('API HTTP e SQLite', () => {
  let server;
  let baseUrl;
  let db;

  before(async () => {
    db = await createDatabase(':memory:');
    const app = createApp(db, { useExternalOsrm: false });
    server = http.createServer(app);
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  });

  async function apiJson(path, options) {
    const res = await fetch(`${baseUrl}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    const body = await res.json();
    return { status: res.status, body };
  }

  it('GET /api/health responde ok', async () => {
    const { status, body } = await apiJson('/api/health');
    assert.equal(status, 200);
    assert.equal(body.status, 'ok');
    assert.equal(body.storage, 'memory');
  });

  it('POST /api/seed popula dados de exemplo de forma idempotente', async () => {
    const first = await apiJson('/api/seed', { method: 'POST' });
    assert.equal(first.status, 200);
    assert.equal(first.body.insertedAddresses, 9);
    assert.equal(first.body.insertedDrivers, 3);

    const second = await apiJson('/api/seed', { method: 'POST' });
    assert.equal(second.body.insertedAddresses, 0);
    assert.equal(second.body.insertedDrivers, 0);
  });

  it('CRUD de endereços e motoristas funciona corretamente', async () => {
    const createdAddr = await apiJson('/api/addresses', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Cliente Teste',
        street: 'Av. Brasil',
        number: '500',
        city: 'São Paulo',
        state: 'SP',
        lat: -23.568,
        lng: -46.669,
        autoGeocode: false,
      }),
    });
    assert.equal(createdAddr.status, 201);
    assert.equal(createdAddr.body.geocode_status, 'ok');

    const createdDriver = await apiJson('/api/drivers', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Motorista Teste',
        vehicle_type: 'Utilitário',
        max_stops: 10,
        color: '#7c3aed',
      }),
    });
    assert.equal(createdDriver.status, 201);
    assert.equal(createdDriver.body.name, 'Motorista Teste');
  });

  it('Fluxo completo: planejar rota, salvar e atualizar status das paradas sincroniza status da rota', async () => {
    const { body: addresses } = await apiJson('/api/addresses');
    const { body: drivers } = await apiJson('/api/drivers');
    const depot = addresses.find((a) => a.is_depot === 1);
    const stops = addresses.filter((a) => a.is_depot === 0).slice(0, 3);

    const planned = await apiJson('/api/routes/plan', {
      method: 'POST',
      body: JSON.stringify({
        depotId: depot.id,
        addressIds: stops.map((s) => s.id),
        driverIds: [drivers[0].id],
        returnToDepot: true,
        optimize: true,
        useExternalOsrm: false,
      }),
    });

    assert.equal(planned.status, 200);
    assert.equal(planned.body.routes.length, 1);
    assert.equal(planned.body.routes[0].stops.length, 3);
    assert.ok(planned.body.routes[0].totalDistanceM > 0);

    const routePlan = planned.body.routes[0];
    const saved = await apiJson('/api/routes', {
      method: 'POST',
      body: JSON.stringify({
        routes: [
          {
            name: 'Rota Teste SP',
            scheduled_date: '2026-12-06',
            driver_id: drivers[0].id,
            depot_id: depot.id,
            return_to_depot: true,
            total_distance_m: routePlan.totalDistanceM,
            total_duration_s: routePlan.totalDurationS,
            polyline: routePlan.polyline,
            stops: routePlan.stops.map((s) => ({
              address_id: s.id,
              stop_order: s.stopOrder,
              recipient_name: s.name,
              full_address: `${s.street}, ${s.number}`,
              lat: s.lat,
              lng: s.lng,
              leg_distance_m: s.legDistanceM,
              leg_duration_s: s.legDurationS,
            })),
          },
        ],
      }),
    });

    assert.equal(saved.status, 201);
    const routeId = saved.body.createdIds[0];

    const detail = await apiJson(`/api/routes/${routeId}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.status, 'planejada');
    assert.equal(detail.body.stops.length, 3);

    // Marca primeira parada como em_rota -> rota passa para em_rota
    const step1 = await apiJson(`/api/routes/${routeId}/stops/${detail.body.stops[0].id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'em_rota' }),
    });
    assert.equal(step1.body.routeStatus, 'em_rota');

    // Conclui todas as paradas -> rota passa para concluida
    for (const s of detail.body.stops) {
      await apiJson(`/api/routes/${routeId}/stops/${s.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'entregue', delivery_notes: 'Assinado' }),
      });
    }

    const finalDetail = await apiJson(`/api/routes/${routeId}`);
    assert.equal(finalDetail.body.status, 'concluida');
    assert.ok(finalDetail.body.stops.every((s) => s.status === 'entregue' && s.delivered_at));
  });
});

describe('GeoCache, NominatimQueue e OSRM Service', () => {
  it('buildCacheKey normaliza acentos, pontuação e CEP de forma consistente', () => {
    const k1 = buildCacheKey({
      cep: '01310-100',
      address: 'Avenida Paulista',
      number: '1000',
      neighborhood: 'Bela Vista',
      city: 'São Paulo',
      uf: 'SP',
    });
    const k2 = buildCacheKey({
      cep: '01310100',
      street: 'avenida  paulista',
      number: '1000',
      neighborhood: 'bela vista',
      city: 'Sao Paulo',
      state: 'sp',
    });
    assert.equal(k1, k2);
  });

  it('NominatimQueue reutiliza cache persistente em geo_cache para exact e manual', async () => {
    const db = await createDatabase(':memory:');
    const queue = new NominatimQueue(db, 10);
    const stop = {
      cep: '01310-100',
      street: 'Avenida Paulista',
      number: '1374',
      neighborhood: 'Bela Vista',
      city: 'São Paulo',
      state: 'SP',
    };
    const key = buildCacheKey(stop);

    await queue.saveToCache(key, stop, { lat: -23.56241, lng: -46.65445, precision_type: 'manual' });
    const resolved = await queue.resolveStop(stop);

    assert.equal(resolved.fromCache, true);
    assert.equal(resolved.status_geo, 'geocoded');
    assert.equal(resolved.precision_type, 'manual');
    assert.equal(resolved.lat, -23.56241);
    assert.equal(resolved.lng, -46.65445);

    await db.close();
  });

  it('osrmService aplica fallback Haversine acima de 80 pontos e no modo offline', async () => {
    const bigPoints = Array.from({ length: 82 }, (_, idx) => ({
      lat: -23.55 + idx * 0.001,
      lng: -46.63 + idx * 0.001,
    }));
    const matrix82 = await getOsrmMatrix(bigPoints);
    assert.equal(matrix82.source, 'haversine-fallback');
    assert.equal(matrix82.durationsSec.length, 82);

    const smallMatrix = buildOsrmHaversineMatrix(bigPoints.slice(0, 3));
    assert.equal(smallMatrix.source, 'haversine-fallback');
    assert.ok(smallMatrix.distancesKm[0][1] > 0);

    const routeGeo = await getOsrmRouteGeometry(
      { lat: -23.55, lng: -46.63 },
      [{ lat: -23.56, lng: -46.65 }],
      { returnToDepot: true, useExternalOsrm: false }
    );
    assert.equal(routeGeo.source, 'haversine-fallback');
    assert.equal(routeGeo.coordinates.length, 3);
    assert.equal(routeGeo.legs.length, 2);
    assert.ok(routeGeo.distanceKm > 0);
  });
});

describe('Adaptador Turso e Entrypoint Vercel', () => {
  it('createTursoAdapter mapeia colunas, BigInt e transações (commit e rollback)', async () => {
    const events = [];
    const mockTx = {
      async execute({ sql, args }) {
        events.push({ type: 'tx.execute', sql, args });
        return { columns: [], rows: [], rowsAffected: 1, lastInsertRowid: 7n };
      },
      async commit() {
        events.push({ type: 'tx.commit' });
      },
      async rollback() {
        events.push({ type: 'tx.rollback' });
      },
      close() {
        events.push({ type: 'tx.close' });
      },
    };

    const mockClient = {
      async execute({ sql, args }) {
        if (sql.startsWith('SELECT')) {
          return {
            columns: ['id', 'name'],
            rows: [{ 0: 12n, 1: 'Ponto A', id: 12n, name: 'Ponto A' }],
          };
        }
        return { columns: [], rows: [], rowsAffected: 1, lastInsertRowid: 42n, args };
      },
      async executeMultiple(sql) {
        events.push({ type: 'exec', sql });
      },
      async transaction(mode) {
        events.push({ type: 'tx.start', mode });
        return mockTx;
      },
      close() {
        events.push({ type: 'client.close' });
      },
    };

    const adapter = createTursoAdapter(mockClient);
    assert.equal(adapter.storageMode, 'turso');

    const row = await adapter.get('SELECT id, name FROM addresses WHERE id = ?', [12]);
    assert.deepEqual(row, { id: 12, name: 'Ponto A' });

    const allRows = await adapter.all('SELECT id, name FROM addresses');
    assert.deepEqual(allRows, [{ id: 12, name: 'Ponto A' }]);

    const runRes = await adapter.run('INSERT INTO addresses (name) VALUES (?)', [undefined]);
    assert.deepEqual(runRes, { changes: 1, lastInsertRowid: 42 });

    const txResult = await adapter.transaction(async (tx) => {
      const r = await tx.run('INSERT INTO drivers (name) VALUES (?)', ['Carlos']);
      return r.lastInsertRowid;
    });
    assert.equal(txResult, 7);
    assert.ok(events.some((e) => e.type === 'tx.commit'));
    assert.ok(events.some((e) => e.type === 'tx.close'));

    await assert.rejects(
      () =>
        adapter.transaction(async () => {
          throw new Error('falha simulada');
        }),
      /falha simulada/
    );
    assert.ok(events.some((e) => e.type === 'tx.rollback'));

    await adapter.close();
    assert.ok(events.some((e) => e.type === 'client.close'));
  });

  it('Handler serverless api/index.js responde 200 em /api/health', async () => {
    const prevDbPath = process.env.DB_PATH;
    const prevTurso = process.env.TURSO_DATABASE_URL;
    process.env.DB_PATH = ':memory:';
    delete process.env.TURSO_DATABASE_URL;

    const srv = http.createServer((req, res) => {
      void vercelHandler(req, res);
    });

    try {
      await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
      const { port } = srv.address();
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.equal(body.status, 'ok');
      assert.equal(body.storage, 'memory');
    } finally {
      await new Promise((resolve) => srv.close(resolve));
      if (prevDbPath === undefined) delete process.env.DB_PATH;
      else process.env.DB_PATH = prevDbPath;
      if (prevTurso !== undefined) process.env.TURSO_DATABASE_URL = prevTurso;
    }
  });
});
