import { Router } from 'express';
import { formatFullAddress } from '../db.js';
import { calculateSingleRoute, planRoutes } from '../services/routing.js';

async function getByIds(db, table, ids) {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const cleanIds = ids.map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (cleanIds.length === 0) return [];
  const placeholders = cleanIds.map(() => '?').join(',');
  const rows = await db.all(
    `SELECT * FROM ${table} WHERE id IN (${placeholders}) AND active = 1`,
    cleanIds
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  return cleanIds.map((id) => byId.get(id)).filter(Boolean);
}

export function createRoutesApiRouter(db, options = {}) {
  const router = Router();
  const defaultUseExternalOsrm = options.useExternalOsrm !== false;

  router.post('/plan', async (req, res) => {
    try {
      const {
        depotId,
        addressIds = [],
        driverIds = [],
        returnToDepot = true,
        optimize = true,
        useExternalOsrm = defaultUseExternalOsrm,
      } = req.body || {};

      const depot = await db.get('SELECT * FROM addresses WHERE id = ? AND active = 1', [
        Number(depotId),
      ]);
      if (!depot) {
        return res.status(400).json({ error: 'Ponto de partida (depósito) inválido.' });
      }
      if (depot.lat === null || depot.lng === null) {
        return res.status(400).json({ error: 'O ponto de partida selecionado não possui coordenadas no mapa.' });
      }

      const stops = await getByIds(db, 'addresses', addressIds);
      if (stops.length === 0) {
        return res.status(400).json({ error: 'Selecione pelo menos um endereço de entrega.' });
      }

      const missingCoords = stops.filter((s) => s.lat === null || s.lng === null);
      if (missingCoords.length > 0) {
        return res.status(400).json({
          error: `Os seguintes endereços não possuem coordenadas: ${missingCoords.map((s) => s.name).join(', ')}`,
        });
      }

      const drivers = await getByIds(db, 'drivers', driverIds);
      const planned = await planRoutes({
        depot,
        stops,
        drivers,
        returnToDepot: Boolean(returnToDepot),
        optimize: Boolean(optimize),
        useExternalOsrm,
      });

      return res.json({ routes: planned });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Erro ao traçar rota.' });
    }
  });

  router.post('/recalculate', async (req, res) => {
    try {
      const {
        depotId,
        stopAddressIds = [],
        driverId = null,
        returnToDepot = true,
        useExternalOsrm = defaultUseExternalOsrm,
      } = req.body || {};

      const depot = await db.get('SELECT * FROM addresses WHERE id = ? AND active = 1', [
        Number(depotId),
      ]);
      if (!depot || depot.lat === null || depot.lng === null) {
        return res.status(400).json({ error: 'Depósito inválido ou sem coordenadas.' });
      }

      const stops = await getByIds(db, 'addresses', stopAddressIds);
      if (stops.length === 0) {
        return res.status(400).json({ error: 'Nenhuma parada informada para recálculo.' });
      }

      const driver = driverId
        ? await db.get('SELECT * FROM drivers WHERE id = ? AND active = 1', [Number(driverId)])
        : null;

      const recalculated = await calculateSingleRoute({
        depot,
        stops,
        driver,
        returnToDepot: Boolean(returnToDepot),
        optimize: false,
        useExternalOsrm,
      });

      return res.json(recalculated);
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Erro ao recalcular rota.' });
    }
  });

  router.post('/', async (req, res) => {
    const routesInput = Array.isArray(req.body?.routes)
      ? req.body.routes
      : req.body?.name
        ? [req.body]
        : [];

    if (routesInput.length === 0) {
      return res.status(400).json({ error: 'Nenhuma rota enviada para salvar.' });
    }

    const insertRouteSql = `
      INSERT INTO routes (
        name, scheduled_date, driver_id, depot_id, return_to_depot,
        status, total_distance_m, total_duration_s, polyline_json, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const insertStopSql = `
      INSERT INTO route_stops (
        route_id, address_id, stop_order, recipient_name, full_address,
        phone, notes, lat, lng, status, leg_distance_m, leg_duration_s
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendente', ?, ?)
    `;

    try {
      const createdIds = await db.transaction(async (tx) => {
        const ids = [];
        for (const r of routesInput) {
          const stops = Array.isArray(r.stops) ? r.stops : [];
          if (stops.length === 0) continue;

          const today = new Date().toISOString().slice(0, 10);
          const routeRes = await tx.run(insertRouteSql, [
            String(r.name || `Rota ${today}`).trim(),
            String(r.scheduled_date || today).trim(),
            r.driver_id ? Number(r.driver_id) : null,
            r.depot_id ? Number(r.depot_id) : null,
            r.return_to_depot ? 1 : 0,
            r.status || 'planejada',
            Number(r.total_distance_m) || 0,
            Number(r.total_duration_s) || 0,
            JSON.stringify(Array.isArray(r.polyline) ? r.polyline : []),
            String(r.notes || '').trim(),
          ]);

          const routeId = Number(routeRes.lastInsertRowid);
          ids.push(routeId);

          for (let idx = 0; idx < stops.length; idx++) {
            const s = stops[idx];
            const addr = s.address_id
              ? await tx.get('SELECT * FROM addresses WHERE id = ?', [Number(s.address_id)])
              : null;
            const fullAddr = s.full_address || (addr ? formatFullAddress(addr) : '');
            await tx.run(insertStopSql, [
              routeId,
              s.address_id ? Number(s.address_id) : null,
              s.stop_order || idx + 1,
              String(s.recipient_name || addr?.name || `Parada ${idx + 1}`).trim(),
              fullAddr,
              String(s.phone ?? addr?.phone ?? '').trim(),
              String(s.notes ?? addr?.notes ?? '').trim(),
              Number(s.lat),
              Number(s.lng),
              Number(s.leg_distance_m) || 0,
              Number(s.leg_duration_s) || 0,
            ]);
          }
        }
        return ids;
      });

      return res.status(201).json({ createdIds });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.get('/', async (req, res) => {
    const { status, driver_id, date } = req.query;
    const conditions = ['1 = 1'];
    const params = [];

    if (status) {
      conditions.push('r.status = ?');
      params.push(String(status));
    }
    if (driver_id) {
      conditions.push('r.driver_id = ?');
      params.push(Number(driver_id));
    }
    if (date) {
      conditions.push('r.scheduled_date = ?');
      params.push(String(date));
    }

    const rows = await db.all(
      `SELECT r.id, r.name, r.scheduled_date, r.driver_id, r.depot_id, r.return_to_depot,
              r.status, r.total_distance_m, r.total_duration_s, r.notes, r.created_at, r.updated_at,
              d.name AS driver_name, d.color AS driver_color, d.vehicle_type AS driver_vehicle_type,
              dep.name AS depot_name,
              COUNT(rs.id) AS total_stops,
              SUM(CASE WHEN rs.status = 'entregue' THEN 1 ELSE 0 END) AS delivered_stops,
              SUM(CASE WHEN rs.status = 'falha' THEN 1 ELSE 0 END) AS failed_stops,
              SUM(CASE WHEN rs.status = 'em_rota' THEN 1 ELSE 0 END) AS in_route_stops
       FROM routes r
       LEFT JOIN drivers d ON d.id = r.driver_id
       LEFT JOIN addresses dep ON dep.id = r.depot_id
       LEFT JOIN route_stops rs ON rs.route_id = r.id
       WHERE ${conditions.join(' AND ')}
       GROUP BY r.id
       ORDER BY r.scheduled_date DESC, r.id DESC`,
      params
    );

    res.json(rows);
  });

  router.get('/:id', async (req, res) => {
    const id = Number(req.params.id);
    const route = await db.get(
      `SELECT r.*, d.name AS driver_name, d.phone AS driver_phone, d.color AS driver_color,
              d.vehicle_type AS driver_vehicle_type, d.vehicle_plate AS driver_vehicle_plate,
              dep.name AS depot_name, dep.lat AS depot_lat, dep.lng AS depot_lng,
              dep.street AS depot_street, dep.number AS depot_number, dep.city AS depot_city, dep.state AS depot_state
       FROM routes r
       LEFT JOIN drivers d ON d.id = r.driver_id
       LEFT JOIN addresses dep ON dep.id = r.depot_id
       WHERE r.id = ?`,
      [id]
    );

    if (!route) {
      return res.status(404).json({ error: 'Rota não encontrada.' });
    }

    const stops = await db.all(
      'SELECT * FROM route_stops WHERE route_id = ? ORDER BY stop_order ASC',
      [id]
    );

    let polyline = [];
    try {
      polyline = JSON.parse(route.polyline_json || '[]');
    } catch {
      polyline = [];
    }

    return res.json({
      ...route,
      polyline,
      stops,
    });
  });

  router.patch('/:id', async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db.get('SELECT * FROM routes WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Rota não encontrada.' });
    }

    const body = req.body || {};
    await db.run(
      `UPDATE routes SET
        name = ?, scheduled_date = ?, driver_id = ?, status = ?, notes = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [
        String(body.name ?? existing.name).trim(),
        String(body.scheduled_date ?? existing.scheduled_date).trim(),
        body.driver_id !== undefined ? (body.driver_id ? Number(body.driver_id) : null) : existing.driver_id,
        String(body.status ?? existing.status),
        String(body.notes ?? existing.notes).trim(),
        id,
      ]
    );

    const updated = await db.get('SELECT * FROM routes WHERE id = ?', [id]);
    return res.json(updated);
  });

  router.delete('/:id', async (req, res) => {
    const id = Number(req.params.id);
    const info = await db.run('DELETE FROM routes WHERE id = ?', [id]);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Rota não encontrada.' });
    }
    return res.json({ deleted: true, id });
  });

  router.patch('/:routeId/stops/:stopId', async (req, res) => {
    const routeId = Number(req.params.routeId);
    const stopId = Number(req.params.stopId);

    const stop = await db.get('SELECT * FROM route_stops WHERE id = ? AND route_id = ?', [
      stopId,
      routeId,
    ]);
    if (!stop) {
      return res.status(404).json({ error: 'Parada não encontrada nesta rota.' });
    }

    const body = req.body || {};
    const validStatuses = ['pendente', 'em_rota', 'entregue', 'falha'];
    const nextStatus = body.status || stop.status;
    if (!validStatuses.includes(nextStatus)) {
      return res.status(400).json({ error: 'Status de entrega inválido.' });
    }

    const deliveredAt =
      nextStatus === 'entregue'
        ? stop.delivered_at || new Date().toISOString()
        : nextStatus === 'pendente'
          ? null
          : stop.delivered_at;

    await db.run(
      `UPDATE route_stops SET status = ?, delivery_notes = ?, delivered_at = ? WHERE id = ?`,
      [
        nextStatus,
        String(body.delivery_notes ?? stop.delivery_notes ?? '').trim(),
        deliveredAt,
        stopId,
      ]
    );

    // Sincroniza status automático da rota pai
    const allStops = await db.all('SELECT status FROM route_stops WHERE route_id = ?', [routeId]);
    const route = await db.get('SELECT status FROM routes WHERE id = ?', [routeId]);

    if (route && route.status !== 'cancelada' && allStops.length > 0) {
      const allFinished = allStops.every((s) => s.status === 'entregue' || s.status === 'falha');
      const anyActive = allStops.some((s) => s.status === 'em_rota' || s.status === 'entregue');

      let nextRouteStatus = route.status;
      if (allFinished) {
        nextRouteStatus = 'concluida';
      } else if (anyActive && route.status === 'planejada') {
        nextRouteStatus = 'em_rota';
      } else if (!anyActive && route.status === 'concluida') {
        nextRouteStatus = 'em_rota';
      }

      if (nextRouteStatus !== route.status) {
        await db.run("UPDATE routes SET status = ?, updated_at = datetime('now') WHERE id = ?", [
          nextRouteStatus,
          routeId,
        ]);
      }
    }

    const updatedStop = await db.get('SELECT * FROM route_stops WHERE id = ?', [stopId]);
    const updatedRoute = await db.get('SELECT status FROM routes WHERE id = ?', [routeId]);
    return res.json({ stop: updatedStop, routeStatus: updatedRoute?.status });
  });

  return router;
}
