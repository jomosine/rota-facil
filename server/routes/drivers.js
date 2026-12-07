import { Router } from 'express';

export function createDriversRouter(db) {
  const router = Router();

  router.get('/', async (_req, res) => {
    const rows = await db.all('SELECT * FROM drivers WHERE active = 1 ORDER BY name ASC');
    res.json(rows);
  });

  router.post('/', async (req, res) => {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    if (!name) {
      return res.status(400).json({ error: 'Nome do motorista é obrigatório.' });
    }

    const maxStops = Math.max(1, Number(body.max_stops) || 25);
    const result = await db.run(
      `INSERT INTO drivers (name, phone, vehicle_type, vehicle_plate, max_stops, color)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        name,
        String(body.phone || '').trim(),
        String(body.vehicle_type || 'Carro').trim(),
        String(body.vehicle_plate || '').trim().toUpperCase(),
        maxStops,
        String(body.color || '#2563eb').trim(),
      ]
    );

    const created = await db.get('SELECT * FROM drivers WHERE id = ?', [Number(result.lastInsertRowid)]);
    return res.status(201).json(created);
  });

  router.put('/:id', async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db.get('SELECT * FROM drivers WHERE id = ? AND active = 1', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Motorista não encontrado.' });
    }

    const body = req.body || {};
    const name = String(body.name ?? existing.name).trim();
    if (!name) {
      return res.status(400).json({ error: 'Nome do motorista é obrigatório.' });
    }

    await db.run(
      `UPDATE drivers SET
        name = ?, phone = ?, vehicle_type = ?, vehicle_plate = ?, max_stops = ?, color = ?
       WHERE id = ?`,
      [
        name,
        String(body.phone ?? existing.phone).trim(),
        String(body.vehicle_type ?? existing.vehicle_type).trim(),
        String(body.vehicle_plate ?? existing.vehicle_plate).trim().toUpperCase(),
        Math.max(1, Number(body.max_stops ?? existing.max_stops) || 25),
        String(body.color ?? existing.color).trim(),
        id,
      ]
    );

    const updated = await db.get('SELECT * FROM drivers WHERE id = ?', [id]);
    return res.json(updated);
  });

  router.delete('/:id', async (req, res) => {
    const id = Number(req.params.id);
    const info = await db.run('UPDATE drivers SET active = 0 WHERE id = ?', [id]);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Motorista não encontrado.' });
    }
    return res.json({ deleted: true, id });
  });

  return router;
}
