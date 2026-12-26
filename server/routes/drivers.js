import { Router } from 'express';
import {
  driverCreateSchema,
  driverUpdateSchema,
  parsePositiveIntId,
  validateBody,
} from '../validation.js';

export function createDriversRouter(db) {
  const router = Router();

  router.get('/', async (_req, res) => {
    const rows = await db.all('SELECT * FROM drivers WHERE active = 1 ORDER BY name ASC');
    res.json(rows);
  });

  router.post('/', async (req, res) => {
    const validated = validateBody(driverCreateSchema, req.body);
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error, details: validated.details });
    }

    const body = validated.data;
    const result = await db.run(
      `INSERT INTO drivers (name, phone, vehicle_type, vehicle_plate, max_stops, color)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [body.name, body.phone, body.vehicle_type, body.vehicle_plate, body.max_stops, body.color]
    );

    const created = await db.get('SELECT * FROM drivers WHERE id = ?', [
      Number(result.lastInsertRowid),
    ]);
    return res.status(201).json(created);
  });

  router.put('/:id', async (req, res) => {
    const idCheck = parsePositiveIntId(req.params.id, 'ID do motorista');
    if (!idCheck.ok) {
      return res.status(400).json({ error: idCheck.error });
    }
    const id = idCheck.value;

    const existing = await db.get('SELECT * FROM drivers WHERE id = ? AND active = 1', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Motorista não encontrado.' });
    }

    const validated = validateBody(driverUpdateSchema, req.body);
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error, details: validated.details });
    }

    const body = validated.data;
    const name = body.name ?? existing.name;
    if (!name) {
      return res.status(400).json({ error: 'Nome do motorista é obrigatório.' });
    }

    await db.run(
      `UPDATE drivers SET
        name = ?, phone = ?, vehicle_type = ?, vehicle_plate = ?, max_stops = ?, color = ?
       WHERE id = ?`,
      [
        name,
        body.phone ?? existing.phone,
        body.vehicle_type ?? existing.vehicle_type,
        body.vehicle_plate ?? existing.vehicle_plate,
        body.max_stops ?? existing.max_stops,
        body.color ?? existing.color,
        id,
      ]
    );

    const updated = await db.get('SELECT * FROM drivers WHERE id = ?', [id]);
    return res.json(updated);
  });

  router.delete('/:id', async (req, res) => {
    const idCheck = parsePositiveIntId(req.params.id, 'ID do motorista');
    if (!idCheck.ok) {
      return res.status(400).json({ error: idCheck.error });
    }
    const id = idCheck.value;
    const info = await db.run('UPDATE drivers SET active = 0 WHERE id = ?', [id]);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Motorista não encontrado.' });
    }
    return res.json({ deleted: true, id });
  });

  return router;
}
