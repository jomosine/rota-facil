import { Router } from 'express';
import multer from 'multer';
import { buildCacheKey, NominatimQueue } from '../services/geoQueueAndCache.js';
import { getCsvTemplate, parseSpreadsheetBuffer } from '../services/importer.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function toNullableNumber(val) {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

export function createAddressesRouter(db, geoQueue = new NominatimQueue(db)) {
  const router = Router();

  router.get('/import-template', (_req, res) => {
    const csv = getCsvTemplate();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="modelo_enderecos.csv"');
    res.send(csv);
  });

  router.post('/import/preview', upload.single('file'), (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
      }
      const parsed = parseSpreadsheetBuffer(req.file.buffer, req.file.originalname);
      return res.json(parsed);
    } catch (err) {
      return res.status(400).json({ error: err.message || 'Erro ao ler a planilha.' });
    }
  });

  router.post('/import/confirm', (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) {
      return res.status(400).json({ error: 'Nenhum endereço válido para importar.' });
    }

    const insert = db.prepare(`
      INSERT INTO addresses (
        name, phone, email, cep, street, number, complement, neighborhood,
        city, state, notes, lat, lng, geocode_status, is_depot
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const inserted = [];
    db.exec('BEGIN');
    try {
      for (const item of items) {
        const lat = toNullableNumber(item.lat);
        const lng = toNullableNumber(item.lng);
        const hasCoords = lat !== null && lng !== null;
        const result = insert.run(
          String(item.name || '').trim(),
          String(item.phone || '').trim(),
          String(item.email || '').trim(),
          String(item.cep || '').trim(),
          String(item.street || '').trim(),
          String(item.number || '').trim(),
          String(item.complement || '').trim(),
          String(item.neighborhood || '').trim(),
          String(item.city || '').trim(),
          String(item.state || '').trim().toUpperCase().slice(0, 2),
          String(item.notes || '').trim(),
          lat,
          lng,
          hasCoords ? item.geocode_status || 'ok' : 'pending',
          item.is_depot ? 1 : 0
        );
        inserted.push({
          id: Number(result.lastInsertRowid),
          needsGeocode: !hasCoords,
        });
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      return res.status(500).json({ error: err.message });
    }

    return res.status(201).json({
      insertedCount: inserted.length,
      inserted,
    });
  });

  router.get('/', (req, res) => {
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
      conditions.push('geocode_status = ?');
      params.push(String(geocode_status));
    }

    const sql = `SELECT * FROM addresses WHERE ${conditions.join(' AND ')} ORDER BY is_depot DESC, name ASC`;
    const rows = db.prepare(sql).all(...params);
    res.json(rows);
  });

  router.post('/', async (req, res) => {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    const street = String(body.street || '').trim();
    const city = String(body.city || '').trim();
    const state = String(body.state || '').trim().toUpperCase().slice(0, 2);

    if (!name || !street || !city || !state) {
      return res.status(400).json({ error: 'Nome, rua, cidade e UF são obrigatórios.' });
    }

    let lat = toNullableNumber(body.lat);
    let lng = toNullableNumber(body.lng);
    let geocodeStatus = body.geocode_status || 'pending';

    if (lat !== null && lng !== null) {
      geocodeStatus = body.geocode_status === 'manual' ? 'manual' : 'ok';
      if (geocodeStatus === 'manual') {
        const stopForCache = {
          cep: body.cep,
          street,
          number: body.number,
          neighborhood: body.neighborhood,
          city,
          state,
        };
        geoQueue.saveToCache(buildCacheKey(stopForCache), stopForCache, {
          lat,
          lng,
          precision_type: 'manual',
        });
      }
    } else if (body.autoGeocode !== false) {
      const geo = await geoQueue.resolveStop({
        street,
        number: body.number,
        neighborhood: body.neighborhood,
        city,
        state,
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

    const result = db
      .prepare(
        `INSERT INTO addresses (
          name, phone, email, cep, street, number, complement, neighborhood,
          city, state, notes, lat, lng, geocode_status, is_depot
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        name,
        String(body.phone || '').trim(),
        String(body.email || '').trim(),
        String(body.cep || '').trim(),
        street,
        String(body.number || '').trim(),
        String(body.complement || '').trim(),
        String(body.neighborhood || '').trim(),
        city,
        state,
        String(body.notes || '').trim(),
        lat,
        lng,
        geocodeStatus,
        body.is_depot ? 1 : 0
      );

    const created = db
      .prepare('SELECT * FROM addresses WHERE id = ?')
      .get(Number(result.lastInsertRowid));
    return res.status(201).json(created);
  });

  router.put('/:id', async (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM addresses WHERE id = ? AND active = 1').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Endereço não encontrado.' });
    }

    const body = req.body || {};
    const name = String(body.name ?? existing.name).trim();
    const street = String(body.street ?? existing.street).trim();
    const city = String(body.city ?? existing.city).trim();
    const state = String(body.state ?? existing.state).trim().toUpperCase().slice(0, 2);

    if (!name || !street || !city || !state) {
      return res.status(400).json({ error: 'Nome, rua, cidade e UF são obrigatórios.' });
    }

    let lat = body.lat !== undefined ? toNullableNumber(body.lat) : existing.lat;
    let lng = body.lng !== undefined ? toNullableNumber(body.lng) : existing.lng;
    let geocodeStatus = body.geocode_status ?? existing.geocode_status;

    if (lat !== null && lng !== null) {
      if (body.geocode_status === 'manual') {
        geocodeStatus = 'manual';
        const stopForCache = {
          cep: body.cep ?? existing.cep,
          street,
          number: body.number ?? existing.number,
          neighborhood: body.neighborhood ?? existing.neighborhood,
          city,
          state,
        };
        geoQueue.saveToCache(buildCacheKey(stopForCache), stopForCache, {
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
        number: body.number ?? existing.number,
        neighborhood: body.neighborhood ?? existing.neighborhood,
        city,
        state,
        cep: body.cep ?? existing.cep,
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

    db.prepare(
      `UPDATE addresses SET
        name = ?, phone = ?, email = ?, cep = ?, street = ?, number = ?, complement = ?,
        neighborhood = ?, city = ?, state = ?, notes = ?, lat = ?, lng = ?,
        geocode_status = ?, is_depot = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      name,
      String(body.phone ?? existing.phone).trim(),
      String(body.email ?? existing.email).trim(),
      String(body.cep ?? existing.cep).trim(),
      street,
      String(body.number ?? existing.number).trim(),
      String(body.complement ?? existing.complement).trim(),
      String(body.neighborhood ?? existing.neighborhood).trim(),
      city,
      state,
      String(body.notes ?? existing.notes).trim(),
      lat,
      lng,
      geocodeStatus,
      body.is_depot !== undefined ? (body.is_depot ? 1 : 0) : existing.is_depot,
      id
    );

    const updated = db.prepare('SELECT * FROM addresses WHERE id = ?').get(id);
    return res.json(updated);
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    const info = db.prepare("UPDATE addresses SET active = 0, updated_at = datetime('now') WHERE id = ?").run(id);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Endereço não encontrado.' });
    }
    return res.json({ deleted: true, id });
  });

  router.post('/:id/geocode', async (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM addresses WHERE id = ? AND active = 1').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Endereço não encontrado.' });
    }

    const geo = await geoQueue.resolveStop(existing);
    if (geo.lat === null || geo.lng === null) {
      db.prepare("UPDATE addresses SET geocode_status = 'failed', updated_at = datetime('now') WHERE id = ?").run(id);
      const updated = db.prepare('SELECT * FROM addresses WHERE id = ?').get(id);
      return res.status(404).json({ error: 'Coordenadas não encontradas.', address: updated });
    }

    db.prepare(
      "UPDATE addresses SET lat = ?, lng = ?, geocode_status = 'ok', updated_at = datetime('now') WHERE id = ?"
    ).run(geo.lat, geo.lng, id);

    const updated = db.prepare('SELECT * FROM addresses WHERE id = ?').get(id);
    return res.json({
      address: updated,
      precision: geo.precision_type,
      status_geo: geo.status_geo,
      fromCache: geo.fromCache,
    });
  });

  return router;
}
