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

  it('solveTspOrder otimiza corretamente matriz assimétrica (ruas de mão única) com 2-Opt', () => {
    // 0 = depósito; caminho ótimo 0 -> 1 -> 2 -> 3 -> 0 custa 4, enquanto ordem reversa custa muito mais
    const asymmetric = [
      [0, 1, 10, 10],
      [50, 0, 1, 20],
      [50, 50, 0, 1],
      [1, 50, 50, 0],
    ];
    const order = solveTspOrder(asymmetric, true);
    assert.deepEqual(order, [1, 2, 3]);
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

  it('clusterStopsForDrivers mantém paradas vizinhas na fronteira oeste (-π/+π) no mesmo grupo', () => {
    const depot = { lat: -23.55, lng: -46.63 };
    // Dois grupos bem separados: 2 paradas coladas a oeste (uma levemente ao norte e outra ao sul) e 2 a leste
    const stops = [
      { id: 1, lat: -23.549, lng: -46.70 }, // Oeste-Norte (ângulo ~ +3.12 rad)
      { id: 2, lat: -23.551, lng: -46.70 }, // Oeste-Sul (ângulo ~ -3.12 rad)
      { id: 3, lat: -23.549, lng: -46.56 }, // Leste-Norte
      { id: 4, lat: -23.551, lng: -46.56 }, // Leste-Sul
    ];
    const drivers = [
      { id: 1, name: 'Motorista A', max_stops: 2 },
      { id: 2, name: 'Motorista B', max_stops: 2 },
    ];

    const clusters = clusterStopsForDrivers(depot, stops, drivers);
    assert.equal(clusters.length, 2);
    const groups = clusters.map((c) => c.stops.map((s) => s.id).sort((a, b) => a - b));
    assert.ok(
      groups.some((g) => g[0] === 1 && g[1] === 2),
      `Esperava [1,2] juntos, obtido ${JSON.stringify(groups)}`
    );
    assert.ok(
      groups.some((g) => g[0] === 3 && g[1] === 4),
      `Esperava [3,4] juntos, obtido ${JSON.stringify(groups)}`
    );
  });
});

describe('Importador de Planilhas', () => {
  it('parseSpreadsheetBuffer lê CSV brasileiro com separador ponto-e-vírgula, aspas e acentos', async () => {
    const csv = getCsvTemplate();
    const result = await parseSpreadsheetBuffer(Buffer.from(csv, 'utf8'), 'modelo_enderecos.csv');
    assert.equal(result.totalRows, 2);
    assert.equal(result.valid.length, 2);
    assert.equal(result.invalid.length, 0);
    assert.equal(result.valid[0].name, 'Padaria Central');
    assert.equal(result.valid[0].city, 'São Paulo');
    assert.equal(result.valid[0].state, 'SP');
    assert.equal(result.valid[0].delivery_window, '08:00 - 12:00');
  });

  it('parseSpreadsheetBuffer rejeita formato legado .xls por segurança', async () => {
    await assert.rejects(
      () => parseSpreadsheetBuffer(Buffer.from('fake-xls'), 'antigo.xls'),
      /\.xls/i
    );
  });
});

describe('API HTTP, Autenticação, CORS, Validação Zod e SQLite', () => {
  let server;
  let baseUrl;
  let db;
  let authCookie = '';

  before(async () => {
    db = await createDatabase(':memory:');
    const app = createApp(db, {
      useExternalOsrm: false,
      corsOrigins: ['http://localhost:5173'],
    });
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

  async function apiJson(path, options = {}) {
    const { skipAuth = false, headers: customHeaders = {}, ...rest } = options;
    const headers = {
      'Content-Type': 'application/json',
      ...(!skipAuth && authCookie ? { Cookie: authCookie } : {}),
      ...customHeaders,
    };
    const res = await fetch(`${baseUrl}${path}`, {
      headers,
      ...rest,
    });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, body, headers: res.headers };
  }

  it('GET /api/health responde ok sem autenticação', async () => {
    const { status, body } = await apiJson('/api/health', { skipAuth: true });
    assert.equal(status, 200);
    assert.equal(body.status, 'ok');
    assert.equal(body.storage, 'memory');
    assert.equal(body.authRequired, true);
  });

  it('Bloqueia rotas protegidas sem autenticação e aplica CORS restrito', async () => {
    const unauth = await apiJson('/api/addresses', { skipAuth: true });
    assert.equal(unauth.status, 401);

    const blockedCors = await apiJson('/api/health', {
      skipAuth: true,
      headers: { Origin: 'https://evil.example' },
    });
    assert.equal(blockedCors.status, 403);

    const allowedCors = await apiJson('/api/health', {
      skipAuth: true,
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(allowedCors.status, 200);
    assert.equal(allowedCors.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.equal(allowedCors.headers.get('access-control-allow-credentials'), 'true');
  });

  it('Fluxo de primeiro acesso (setup), login e bloqueio de segundo setup funciona', async () => {
    const meBefore = await apiJson('/api/auth/me', { skipAuth: true });
    assert.equal(meBefore.status, 200);
    assert.equal(meBefore.body.authenticated, false);
    assert.equal(meBefore.body.setupRequired, true);

    const weakSetup = await apiJson('/api/auth/setup', {
      skipAuth: true,
      method: 'POST',
      body: JSON.stringify({ name: 'Admin', email: 'admin@rota.com', password: '123' }),
    });
    assert.equal(weakSetup.status, 400);

    const setup = await apiJson('/api/auth/setup', {
      skipAuth: true,
      method: 'POST',
      body: JSON.stringify({
        name: 'Admin Rota',
        email: 'admin@rota.com',
        password: 'SenhaForte123',
      }),
    });
    assert.equal(setup.status, 201);
    assert.equal(setup.body.user.email, 'admin@rota.com');
    const setCookie = setup.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('rotafacil_session='));
    assert.ok(setCookie.includes('HttpOnly'));
    authCookie = setCookie.split(';')[0];

    const secondSetup = await apiJson('/api/auth/setup', {
      skipAuth: true,
      method: 'POST',
      body: JSON.stringify({
        name: 'Outro Admin',
        email: 'outro@rota.com',
        password: 'SenhaForte123',
      }),
    });
    assert.equal(secondSetup.status, 409);

    const wrongLogin = await apiJson('/api/auth/login', {
      skipAuth: true,
      method: 'POST',
      body: JSON.stringify({ email: 'admin@rota.com', password: 'errada' }),
    });
    assert.equal(wrongLogin.status, 401);

    const okLogin = await apiJson('/api/auth/login', {
      skipAuth: true,
      method: 'POST',
      body: JSON.stringify({ email: 'admin@rota.com', password: 'SenhaForte123' }),
    });
    assert.equal(okLogin.status, 200);
    assert.equal(okLogin.body.user.email, 'admin@rota.com');
    authCookie = (okLogin.headers.get('set-cookie') || '').split(';')[0];

    const meAfter = await apiJson('/api/auth/me');
    assert.equal(meAfter.body.authenticated, true);
    assert.equal(meAfter.body.setupRequired, false);
  });

  it('Validação Zod rejeita IDs inválidos, coordenadas inválidas e status de rota inválido', async () => {
    const badId = await apiJson('/api/addresses/abc', { method: 'DELETE' });
    assert.equal(badId.status, 400);

    const badRouteId = await apiJson('/api/routes/-5');
    assert.equal(badRouteId.status, 400);

    const badCoord = await apiJson('/api/addresses', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Invalido',
        street: 'Rua X',
        city: 'SP',
        state: 'SP',
        lat: 999,
        lng: -46.6,
        autoGeocode: false,
      }),
    });
    assert.equal(badCoord.status, 400);

    const badDriverColor = await apiJson('/api/drivers', {
      method: 'POST',
      body: JSON.stringify({ name: 'Motora', color: 'azul-invalido' }),
    });
    assert.equal(badDriverColor.status, 400);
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
        delivery_window: '08:00 - 12:00',
        autoGeocode: false,
      }),
    });
    assert.equal(createdAddr.status, 201);
    assert.equal(createdAddr.body.geocode_status, 'ok');
    assert.equal(createdAddr.body.delivery_window, '08:00 - 12:00');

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

    // Editar apenas o nome mantém coordenadas originais
    const renamed = await apiJson(`/api/addresses/${createdAddr.body.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        name: 'Cliente Teste Renomeado',
        lat: -23.568,
        lng: -46.669,
      }),
    });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.lat, -23.568);
    assert.equal(renamed.body.lng, -46.669);

    // Prepara cache para novo endereço e verifica re-geocodificação automática ao mudar a rua
    const newStop = {
      cep: '01310-100',
      street: 'Avenida Paulista',
      number: '1500',
      neighborhood: 'Bela Vista',
      city: 'São Paulo',
      state: 'SP',
    };
    const queue = new NominatimQueue(db, 10);
    await queue.saveToCache(buildCacheKey(newStop), newStop, {
      lat: -23.5614,
      lng: -46.6559,
      precision_type: 'exact',
    });

    const movedAddress = await apiJson(`/api/addresses/${createdAddr.body.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        ...newStop,
        // Mesmo reenviando coordenadas antigas, backend detecta mudança de endereço e re-geocodifica
        lat: -23.568,
        lng: -46.669,
      }),
    });
    assert.equal(movedAddress.status, 200);
    assert.equal(movedAddress.body.lat, -23.5614);
    assert.equal(movedAddress.body.lng, -46.6559);
    assert.equal(movedAddress.body.geocode_status, 'ok');

    // Mudança com pino manual explícito respeita coordenadas escolhidas pelo usuário
    const manualPin = await apiJson(`/api/addresses/${createdAddr.body.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        street: 'Rua Augusta',
        number: '200',
        city: 'São Paulo',
        state: 'SP',
        lat: -23.553,
        lng: -46.659,
        geocode_status: 'manual',
      }),
    });
    assert.equal(manualPin.status, 200);
    assert.equal(manualPin.body.lat, -23.553);
    assert.equal(manualPin.body.lng, -46.659);
    assert.equal(manualPin.body.geocode_status, 'manual');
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

    // Valida que PATCH /api/routes/:id rejeita status inválido
    const invalidRouteStatus = await apiJson(`/api/routes/${routeId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'status_inexistente' }),
    });
    assert.equal(invalidRouteStatus.status, 400);
  });

  it('Concorrência no SQLite local serializa escrita externa durante transação com rollback', async () => {
    const txPromise = db.transaction(async (tx) => {
      await tx.run(
        'INSERT INTO drivers (name, vehicle_type, max_stops, color) VALUES (?, ?, ?, ?)',
        ['Tx Rollback Driver', 'Moto', 10, '#111111']
      );
      await new Promise((resolve) => setTimeout(resolve, 40));
      throw new Error('rollback intencional');
    });

    const concurrentWrite = db.run(
      'INSERT INTO drivers (name, vehicle_type, max_stops, color) VALUES (?, ?, ?, ?)',
      ['Concurrent Outside Driver', 'Carro', 20, '#222222']
    );

    await assert.rejects(() => txPromise, /rollback intencional/);
    const writeRes = await concurrentWrite;
    assert.equal(writeRes.changes, 1);

    const rolledBack = await db.get('SELECT * FROM drivers WHERE name = ?', ['Tx Rollback Driver']);
    const persisted = await db.get('SELECT * FROM drivers WHERE name = ?', [
      'Concurrent Outside Driver',
    ]);
    assert.equal(rolledBack, undefined);
    assert.ok(persisted);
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

  it('NominatimQueue executa cascata estruturada -> fallback e respeita rate-limit entre chamadas concorrentes', async () => {
    const db = await createDatabase(':memory:');
    const callTimestamps = [];
    const calledUrls = [];

    const mockFetch = async (url) => {
      callTimestamps.push(Date.now());
      calledUrls.push(url);
      const parsed = new URL(url);
      // Simula falha nas consultas exatas e acerto na tentativa sem número (street_approx) ou bairro
      if (parsed.searchParams.get('street')) {
        return { ok: true, async json() { return []; } };
      }
      const q = parsed.searchParams.get('q') || '';
      if (q.includes('999')) {
        return { ok: true, async json() { return []; } };
      }
      return {
        ok: true,
        async json() {
          return [{ lat: '-23.555', lon: '-46.644', display_name: 'Rua Exemplo, SP' }];
        },
      };
    };

    const minIntervalMs = 45;
    const queue = new NominatimQueue(db, minIntervalMs, { fetch: mockFetch });

    const [res1, res2] = await Promise.all([
      queue.resolveStop({
        street: 'Rua Exemplo',
        number: '999',
        neighborhood: 'Centro',
        city: 'São Paulo',
        state: 'SP',
      }),
      queue.resolveStop({
        street: 'Rua Segunda',
        number: '999',
        neighborhood: 'Consolação',
        city: 'São Paulo',
        state: 'SP',
      }),
    ]);

    assert.equal(res1.precision_type, 'street_approx');
    assert.equal(res1.status_geo, 'fallback');
    assert.equal(res1.lat, -23.555);
    assert.equal(res2.precision_type, 'street_approx');
    assert.ok(calledUrls.some((u) => u.includes('street=Rua+Exemplo+999')));
    assert.ok(callTimestamps.length >= 6);

    for (let i = 1; i < callTimestamps.length; i++) {
      const gap = callTimestamps[i] - callTimestamps[i - 1];
      assert.ok(
        gap >= minIntervalMs - 5,
        `Esperava intervalo >= ${minIntervalMs - 5}ms entre chamadas Nominatim, obtido ${gap}ms`
      );
    }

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
