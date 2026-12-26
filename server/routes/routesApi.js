import { Router } from 'express';
import { formatFullAddress } from '../db.js';
import { calculateSingleRoute, planRoutes } from '../services/routing.js';
import {
  parsePositiveIntId,
  planRoutesSchema,
  recalculateRouteSchema,
  ROUTE_STATUS_VALUES,
  saveRoutesSchema,
  updateRouteSchema,
  updateStopSchema,
  validateBody,
} from '../validation.js';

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
    const validated = validateBody(planRoutesSchema, req.body);
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error, details: validated.details });
    }

    try {
      const {
        depotId,
        addressIds,
        driverIds,
        returnToDepot,
        optimize,
        useExternalOsrm = defaultUseExternalOsrm,
      } = validated.data;

      const depot = await db.get('SELECT * FROM addresses WHERE id = ? AND active = 1', [depotId]);
      if (!depot) {
        return res.status(400).json({ error: 'Ponto de partida (depósito) inválido.' });
      }
      if (depot.lat === null || depot.lng === null) {
        return res
          .status(400)
          .json({ error: 'O ponto de partida selecionado não possui coordenadas no mapa.' });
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
        returnToDepot,
        optimize,
        useExternalOsrm,
      });

      return res.json({ routes: planned });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Erro ao traçar rota.' });
    }
  });

  router.post('/recalculate', async (req, res) => {
    const validated = validateBody(recalculateRouteSchema, req.body);
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error, details: validated.details });
    }

    try {
      const {
        depotId,
        stopAddressIds,
        driverId,
        returnToDepot,
        useExternalOsrm = defaultUseExternalOsrm,
      } = validated.data;

      const depot = await db.get('SELECT * FROM addresses WHERE id = ? AND active = 1', [depotId]);
      if (!depot || depot.lat === null || depot.lng === null) {
        return res.status(400).json({ error: 'Depósito inválido ou sem coordenadas.' });
      }

      const stops = await getByIds(db, 'addresses', stopAddressIds);
      if (stops.length === 0) {
        return res.status(400).json({ error: 'Nenhuma parada informada para recálculo.' });
      }

      const driver = driverId
        ? await db.get('SELECT * FROM drivers WHERE id = ? AND active = 1', [driverId])
        : null;

      const recalculated = await calculateSingleRoute({
        depot,
        stops,
        driver,
        returnToDepot,
        optimize: false,
        useExternalOsrm,
      });

      return res.json(recalculated);
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Erro ao recalcular rota.' });
    }
  });

  router.post('/', async (req, res) => {
    const normalizedPayload = Array.isArray(req.body?.routes)
      ? { routes: req.body.routes }
      : req.body?.name
        ? { routes: [req.body] }
        : { routes: [] };

    const validated = validateBody(saveRoutesSchema, normalizedPayload);
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error, details: validated.details });
    }

    const routesInput = validated.data.routes;

    const insertRouteSql = `
      INSERT INTO routes (
        name, scheduled_date, driver_id, depot_id, return_to_depot,
        status, total_distance_m, total_duration_s, polyline_json, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const insertStopSql = `
      INSERT INTO route_stops (
        route_id, address_id, stop_order, recipient_name, full_address,
        phone, notes, delivery_window, lat, lng, status, leg_distance_m, leg_duration_s
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendente', ?, ?)
    `;

    try {
      const createdIds = await db.transaction(async (tx) => {
        const ids = [];
        for (const r of routesInput) {
          const today = new Date().toISOString().slice(0, 10);
          const routeRes = await tx.run(insertRouteSql, [
            (r.name || `Rota ${today}`).trim(),
            r.scheduled_date || today,
            r.driver_id,
            r.depot_id,
            r.return_to_depot ? 1 : 0,
            r.status,
            r.total_distance_m,
            r.total_duration_s,
            JSON.stringify(r.polyline),
            r.notes,
          ]);

          const routeId = Number(routeRes.lastInsertRowid);
          ids.push(routeId);

          for (let idx = 0; idx < r.stops.length; idx++) {
            const s = r.stops[idx];
            const addr = s.address_id
              ? await tx.get('SELECT * FROM addresses WHERE id = ?', [s.address_id])
              : null;
            const fullAddr = s.full_address || (addr ? formatFullAddress(addr) : '');
            await tx.run(insertStopSql, [
              routeId,
              s.address_id,
              s.stop_order || idx + 1,
              (s.recipient_name || addr?.name || `Parada ${idx + 1}`).trim(),
              fullAddr,
              (s.phone ?? addr?.phone ?? '').trim(),
              (s.notes ?? addr?.notes ?? '').trim(),
              (s.delivery_window ?? addr?.delivery_window ?? '').trim(),
              s.lat,
              s.lng,
              s.leg_distance_m,
              s.leg_duration_s,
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
      const statusStr = String(status);
      if (!ROUTE_STATUS_VALUES.includes(statusStr)) {
        return res.status(400).json({ error: 'Filtro de status da rota inválido.' });
      }
      conditions.push('r.status = ?');
      params.push(statusStr);
    }
    if (driver_id) {
      const driverCheck = parsePositiveIntId(driver_id, 'driver_id');
      if (!driverCheck.ok) {
        return res.status(400).json({ error: driverCheck.error });
      }
      conditions.push('r.driver_id = ?');
      params.push(driverCheck.value);
    }
    if (date) {
      const dateStr = String(date).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        return res.status(400).json({ error: 'Filtro de data deve usar o formato AAAA-MM-DD.' });
      }
      conditions.push('r.scheduled_date = ?');
      params.push(dateStr);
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
    const idCheck = parsePositiveIntId(req.params.id, 'ID da rota');
    if (!idCheck.ok) {
      return res.status(400).json({ error: idCheck.error });
    }
    const id = idCheck.value;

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
    const idCheck = parsePositiveIntId(req.params.id, 'ID da rota');
    if (!idCheck.ok) {
      return res.status(400).json({ error: idCheck.error });
    }
    const id = idCheck.value;

    const existing = await db.get('SELECT * FROM routes WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Rota não encontrada.' });
    }

    const validated = validateBody(updateRouteSchema, req.body);
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error, details: validated.details });
    }

    const body = validated.data;
    await db.run(
      `UPDATE routes SET
        name = ?, scheduled_date = ?, driver_id = ?, status = ?, notes = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [
        body.name ?? existing.name,
        body.scheduled_date ?? existing.scheduled_date,
        body.driver_id !== undefined ? body.driver_id : existing.driver_id,
        body.status ?? existing.status,
        body.notes ?? existing.notes,
        id,
      ]
    );

    const updated = await db.get('SELECT * FROM routes WHERE id = ?', [id]);
    return res.json(updated);
  });

  router.delete('/:id', async (req, res) => {
    const idCheck = parsePositiveIntId(req.params.id, 'ID da rota');
    if (!idCheck.ok) {
      return res.status(400).json({ error: idCheck.error });
    }
    const id = idCheck.value;
    const info = await db.run('DELETE FROM routes WHERE id = ?', [id]);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Rota não encontrada.' });
    }
    return res.json({ deleted: true, id });
  });

  router.patch('/:routeId/stops/:stopId', async (req, res) => {
    const routeIdCheck = parsePositiveIntId(req.params.routeId, 'ID da rota');
    if (!routeIdCheck.ok) {
      return res.status(400).json({ error: routeIdCheck.error });
    }
    const stopIdCheck = parsePositiveIntId(req.params.stopId, 'ID da parada');
    if (!stopIdCheck.ok) {
      return res.status(400).json({ error: stopIdCheck.error });
    }
    const routeId = routeIdCheck.value;
    const stopId = stopIdCheck.value;

    const stop = await db.get('SELECT * FROM route_stops WHERE id = ? AND route_id = ?', [
      stopId,
      routeId,
    ]);
    if (!stop) {
      return res.status(404).json({ error: 'Parada não encontrada nesta rota.' });
    }

    const validated = validateBody(updateStopSchema, req.body);
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error, details: validated.details });
    }

    const body = validated.data;
    const nextStatus = body.status || stop.status;

    const deliveredAt =
      nextStatus === 'entregue'
        ? stop.delivered_at || new Date().toISOString()
        : nextStatus === 'pendente'
          ? null
          : stop.delivered_at;

    await db.run(
      `UPDATE route_stops SET status = ?, delivery_notes = ?, delivered_at = ? WHERE id = ?`,
      [nextStatus, body.delivery_notes ?? stop.delivery_notes ?? '', deliveredAt, stopId]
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
