import { Router } from 'express';
import multer from 'multer';
import { buildCacheKey, NominatimQueue } from '../services/geoQueueAndCache.js';
import { getCsvTemplate, parseSpreadsheetBuffer } from '../services/importer.js';
import {
  addressCreateSchema,
  addressUpdateSchema,
  GEOCODE_STATUS_VALUES,
  importConfirmSchema,
  parsePositiveIntId,
  validateBody,
} from '../validation.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

export function createAddressesRouter(db, geoQueue = new NominatimQueue(db)) {
  const router = Router();

  router.get('/import-template', (_req, res) => {
    const csv = getCsvTemplate();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="modelo_enderecos.csv"');
    res.send(csv);
  });

  router.post('/import/preview', upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
      }
      const parsed = await parseSpreadsheetBuffer(req.file.buffer, req.file.originalname);
      return res.json(parsed);
    } catch (err) {
      return res.status(400).json({ error: err.message || 'Erro ao ler a planilha.' });
    }
  });

  router.post('/import/confirm', async (req, res) => {
    const validated = validateBody(importConfirmSchema, req.body);
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error, details: validated.details });
    }

    const { items } = validated.data;
    const insertSql = `
      INSERT INTO addresses (
        name, phone, email, cep, street, number, complement, neighborhood,
        city, state, notes, delivery_window, lat, lng, geocode_status, is_depot
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    try {
      const inserted = await db.transaction(async (tx) => {
        const rows = [];
        for (const item of items) {
          const lat = item.lat ?? null;
          const lng = item.lng ?? null;
          const hasCoords = lat !== null && lng !== null;
          const result = await tx.run(insertSql, [
            item.name,
            item.phone,
            item.email,
            item.cep,
            item.street,
            item.number,
            item.complement,
            item.neighborhood,
            item.city,
            item.state,
            item.notes,
            item.delivery_window || '',
            lat,
            lng,
            hasCoords ? item.geocode_status || 'ok' : 'pending',
            item.is_depot ? 1 : 0,
          ]);
          rows.push({
            id: Number(result.lastInsertRowid),
            needsGeocode: !hasCoords,
          });
        }
        return rows;
      });

      return res.status(201).json({
        insertedCount: inserted.length,
        inserted,
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.get('/', async (req, res) => {
    const { search = '', is_depot, geocode_status } = req.query;
    const conditions = ['active = 1'];
    const params = [];

    if (search) {
      const like = `%${String(search).trim()}%`;
      conditions.push('(name LIKE ? OR street LIKE ? OR neighborhood LIKE ? OR city LIKE ? OR cep LIKE ?)');
      params.push(like, like, like, like, like);
    }

    if (is_depot === '0' || is_depot === '1') {
      conditions.push('is_depot = ?');
      params.push(Number(is_depot));
    }

    if (geocode_status) {
      const statusStr = String(geocode_status);
      if (!GEOCODE_STATUS_VALUES.includes(statusStr)) {
        return res.status(400).json({ error: 'Filtro geocode_status inválido.' });
      }
      conditions.push('geocode_status = ?');
      params.push(statusStr);
    }

    const sql = `SELECT * FROM addresses WHERE ${conditions.join(' AND ')} ORDER BY is_depot DESC, name ASC`;
    const rows = await db.all(sql, params);
    res.json(rows);
  });

  router.post('/', async (req, res) => {
    const validated = validateBody(addressCreateSchema, req.body);
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error, details: validated.details });
    }

    const body = validated.data;
    let lat = body.lat ?? null;
    let lng = body.lng ?? null;
    let geocodeStatus = body.geocode_status || 'pending';

    if (lat !== null && lng !== null) {
      geocodeStatus = body.geocode_status === 'manual' ? 'manual' : 'ok';
      if (geocodeStatus === 'manual') {
        const stopForCache = {
          cep: body.cep,
          street: body.street,
          number: body.number,
          neighborhood: body.neighborhood,
          city: body.city,
          state: body.state,
        };
        await geoQueue.saveToCache(buildCacheKey(stopForCache), stopForCache, {
          lat,
          lng,
          precision_type: 'manual',
        });
      }
    } else if (body.autoGeocode !== false) {
      const geo = await geoQueue.resolveStop({
        street: body.street,
        number: body.number,
        neighborhood: body.neighborhood,
        city: body.city,
        state: body.state,
        cep: body.cep,
      });
      if (geo.lat !== null && geo.lng !== null) {
        lat = geo.lat;
        lng = geo.lng;
        geocodeStatus = 'ok';
      } else {
        geocodeStatus = 'failed';
      }
    }

    const result = await db.run(
      `INSERT INTO addresses (
        name, phone, email, cep, street, number, complement, neighborhood,
        city, state, notes, delivery_window, lat, lng, geocode_status, is_depot
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        body.name,
        body.phone,
        body.email,
        body.cep,
        body.street,
        body.number,
        body.complement,
        body.neighborhood,
        body.city,
        body.state,
        body.notes,
        body.delivery_window || '',
        lat,
        lng,
        geocodeStatus,
        body.is_depot ? 1 : 0,
      ]
    );

    const created = await db.get('SELECT * FROM addresses WHERE id = ?', [
      Number(result.lastInsertRowid),
    ]);
    return res.status(201).json(created);
  });

  router.put('/:id', async (req, res) => {
    const idCheck = parsePositiveIntId(req.params.id, 'ID do endereço');
    if (!idCheck.ok) {
      return res.status(400).json({ error: idCheck.error });
    }
    const id = idCheck.value;

    const existing = await db.get('SELECT * FROM addresses WHERE id = ? AND active = 1', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Endereço não encontrado.' });
    }

    const validated = validateBody(addressUpdateSchema, req.body);
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error, details: validated.details });
    }

    const body = validated.data;
    const name = body.name ?? existing.name;
    const street = body.street ?? existing.street;
    const city = body.city ?? existing.city;
    const state = body.state ?? existing.state;
    const nextCep = body.cep ?? existing.cep;
    const nextNumber = body.number ?? existing.number;
    const nextNeighborhood = body.neighborhood ?? existing.neighborhood;

    if (!name || !street || !city || !state) {
      return res.status(400).json({ error: 'Nome, rua, cidade e UF são obrigatórios.' });
    }

    const oldLocationKey = buildCacheKey(existing);
    const newLocationKey = buildCacheKey({
      cep: nextCep,
      street,
      number: nextNumber,
      neighborhood: nextNeighborhood,
      city,
      state,
    });
    const locationChanged = oldLocationKey !== newLocationKey;

    let lat = body.lat !== undefined ? body.lat : existing.lat;
    let lng = body.lng !== undefined ? body.lng : existing.lng;
    let geocodeStatus = body.geocode_status ?? existing.geocode_status;

    const coordsExplicitlyChanged =
      body.lat !== undefined &&
      body.lng !== undefined &&
      body.lat !== null &&
      body.lng !== null &&
      (body.lat !== existing.lat || body.lng !== existing.lng);
    const isManualPin = body.geocode_status === 'manual' && lat !== null && lng !== null;

    if (locationChanged && !coordsExplicitlyChanged && !isManualPin) {
      if (body.autoGeocode !== false) {
        const geo = await geoQueue.resolveStop({
          street,
          number: nextNumber,
          neighborhood: nextNeighborhood,
          city,
          state,
          cep: nextCep,
        });
        if (geo.lat !== null && geo.lng !== null) {
          lat = geo.lat;
          lng = geo.lng;
          geocodeStatus = 'ok';
        } else {
          lat = null;
          lng = null;
          geocodeStatus = 'failed';
        }
      } else {
        lat = null;
        lng = null;
        geocodeStatus = 'pending';
      }
    } else if (lat !== null && lng !== null) {
      if (body.geocode_status === 'manual') {
        geocodeStatus = 'manual';
        const stopForCache = {
          cep: nextCep,
          street,
          number: nextNumber,
          neighborhood: nextNeighborhood,
          city,
          state,
        };
        await geoQueue.saveToCache(buildCacheKey(stopForCache), stopForCache, {
          lat,
          lng,
          precision_type: 'manual',
        });
      } else if (geocodeStatus === 'pending' || geocodeStatus === 'failed') {
        geocodeStatus = 'ok';
      }
    } else if (body.autoGeocode === true) {
      const geo = await geoQueue.resolveStop({
        street,
        number: nextNumber,
        neighborhood: nextNeighborhood,
        city,
        state,
        cep: nextCep,
      });
      if (geo.lat !== null && geo.lng !== null) {
        lat = geo.lat;
        lng = geo.lng;
        geocodeStatus = 'ok';
      } else {
        geocodeStatus = 'failed';
      }
    } else {
      geocodeStatus = 'pending';
    }

    await db.run(
      `UPDATE addresses SET
        name = ?, phone = ?, email = ?, cep = ?, street = ?, number = ?, complement = ?,
        neighborhood = ?, city = ?, state = ?, notes = ?, delivery_window = ?, lat = ?, lng = ?,
        geocode_status = ?, is_depot = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [
        name,
        body.phone ?? existing.phone,
        body.email ?? existing.email,
        nextCep,
        street,
        nextNumber,
        body.complement ?? existing.complement,
        nextNeighborhood,
        city,
        state,
        body.notes ?? existing.notes,
        body.delivery_window ?? existing.delivery_window ?? '',
        lat,
        lng,
        geocodeStatus,
        body.is_depot !== undefined ? (body.is_depot ? 1 : 0) : existing.is_depot,
        id,
      ]
    );

    const updated = await db.get('SELECT * FROM addresses WHERE id = ?', [id]);
    return res.json(updated);
  });

  router.delete('/:id', async (req, res) => {
    const idCheck = parsePositiveIntId(req.params.id, 'ID do endereço');
    if (!idCheck.ok) {
      return res.status(400).json({ error: idCheck.error });
    }
    const id = idCheck.value;
    const info = await db.run(
      "UPDATE addresses SET active = 0, updated_at = datetime('now') WHERE id = ?",
      [id]
    );
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Endereço não encontrado.' });
    }
    return res.json({ deleted: true, id });
  });

  router.post('/:id/geocode', async (req, res) => {
    const idCheck = parsePositiveIntId(req.params.id, 'ID do endereço');
    if (!idCheck.ok) {
      return res.status(400).json({ error: idCheck.error });
    }
    const id = idCheck.value;
    const existing = await db.get('SELECT * FROM addresses WHERE id = ? AND active = 1', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Endereço não encontrado.' });
    }

    const geo = await geoQueue.resolveStop(existing);
    if (geo.lat === null || geo.lng === null) {
      await db.run(
        "UPDATE addresses SET geocode_status = 'failed', updated_at = datetime('now') WHERE id = ?",
        [id]
      );
      const updated = await db.get('SELECT * FROM addresses WHERE id = ?', [id]);
      return res.status(404).json({ error: 'Coordenadas não encontradas.', address: updated });
    }

    await db.run(
      "UPDATE addresses SET lat = ?, lng = ?, geocode_status = 'ok', updated_at = datetime('now') WHERE id = ?",
      [geo.lat, geo.lng, id]
    );

    const updated = await db.get('SELECT * FROM addresses WHERE id = ?', [id]);
    return res.json({
      address: updated,
      precision: geo.precision_type,
      status_geo: geo.status_geo,
      fromCache: geo.fromCache,
    });
  });

  return router;
}
