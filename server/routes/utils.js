import { Router } from 'express';
import { lookupCep } from '../services/viacep.js';
import { NominatimQueue } from '../services/geoQueueAndCache.js';
import { geocodeRequestSchema, validateBody } from '../validation.js';

const SEED_ADDRESSES = [
  {
    name: 'Depósito Central - Centro',
    phone: '(11) 3100-1000',
    cep: '01001-000',
    street: 'Praça da Sé',
    number: '100',
    neighborhood: 'Sé',
    city: 'São Paulo',
    state: 'SP',
    notes: 'Base principal de expedição',
    lat: -23.55052,
    lng: -46.633309,
    geocode_status: 'ok',
    is_depot: 1,
  },
  {
    name: 'Café Paulista',
    phone: '(11) 99123-4501',
    cep: '01310-100',
    street: 'Avenida Paulista',
    number: '1374',
    neighborhood: 'Bela Vista',
    city: 'São Paulo',
    state: 'SP',
    notes: 'Entregar na recepção térreo',
    lat: -23.56241,
    lng: -46.65445,
    geocode_status: 'ok',
    is_depot: 0,
  },
  {
    name: 'Empório Pinheiros',
    phone: '(11) 99123-4502',
    cep: '05422-001',
    street: 'Rua dos Pinheiros',
    number: '820',
    neighborhood: 'Pinheiros',
    city: 'São Paulo',
    state: 'SP',
    notes: 'Horário comercial até 18h',
    delivery_window: '09:00 - 18:00',
    lat: -23.56668,
    lng: -46.68894,
    geocode_status: 'ok',
    is_depot: 0,
  },
  {
    name: 'Farmácia Vila Mariana',
    phone: '(11) 99123-4503',
    cep: '04101-000',
    street: 'Rua Domingos de Morais',
    number: '1800',
    neighborhood: 'Vila Mariana',
    city: 'São Paulo',
    state: 'SP',
    notes: 'Carga frágil',
    lat: -23.59129,
    lng: -46.63689,
    geocode_status: 'ok',
    is_depot: 0,
  },
  {
    name: 'Mercado Moema',
    phone: '(11) 99123-4504',
    cep: '04077-001',
    street: 'Avenida Ibirapuera',
    number: '2400',
    neighborhood: 'Moema',
    city: 'São Paulo',
    state: 'SP',
    notes: 'Doca de descarga nos fundos',
    lat: -23.60259,
    lng: -46.66341,
    geocode_status: 'ok',
    is_depot: 0,
  },
  {
    name: 'Restaurante Tatuapé',
    phone: '(11) 99123-4505',
    cep: '03316-000',
    street: 'Rua Tuiuti',
    number: '2100',
    neighborhood: 'Tatuapé',
    city: 'São Paulo',
    state: 'SP',
    notes: 'Procurar gerente Marcos',
    lat: -23.54135,
    lng: -46.57503,
    geocode_status: 'ok',
    is_depot: 0,
  },
  {
    name: 'Loja Santana Norte',
    phone: '(11) 99123-4506',
    cep: '02011-000',
    street: 'Rua Voluntários da Pátria',
    number: '2050',
    neighborhood: 'Santana',
    city: 'São Paulo',
    state: 'SP',
    notes: 'Tocar interfone 2',
    lat: -23.50195,
    lng: -46.62541,
    geocode_status: 'ok',
    is_depot: 0,
  },
  {
    name: 'Distribuidora Lapa',
    phone: '(11) 99123-4507',
    cep: '05074-000',
    street: 'Rua Doze de Outubro',
    number: '450',
    neighborhood: 'Lapa',
    city: 'São Paulo',
    state: 'SP',
    notes: 'Recebimento até 17h',
    delivery_window: '08:00 - 17:00',
    lat: -23.52184,
    lng: -46.70428,
    geocode_status: 'ok',
    is_depot: 0,
  },
  {
    name: 'Atacado Ipiranga',
    phone: '(11) 99123-4508',
    cep: '04261-000',
    street: 'Avenida Nazaré',
    number: '900',
    neighborhood: 'Ipiranga',
    city: 'São Paulo',
    state: 'SP',
    notes: 'Conferir nota fiscal na entrega',
    lat: -23.58821,
    lng: -46.61291,
    geocode_status: 'ok',
    is_depot: 0,
  },
];

const SEED_DRIVERS = [
  {
    name: 'Carlos Silva',
    phone: '(11) 98001-1001',
    vehicle_type: 'Moto',
    vehicle_plate: 'ABC-1D23',
    max_stops: 15,
    color: '#009c3b',
  },
  {
    name: 'Mariana Costa',
    phone: '(11) 98002-2002',
    vehicle_type: 'Van',
    vehicle_plate: 'DEF-4G56',
    max_stops: 30,
    color: '#0041b8',
  },
  {
    name: 'Roberto Alves',
    phone: '(11) 98003-3003',
    vehicle_type: 'Carro',
    vehicle_plate: 'GHI-7J89',
    max_stops: 20,
    color: '#d4a100',
  },
];

export function createUtilsRouter(db, geoQueue = new NominatimQueue(db)) {
  const router = Router();

  router.get('/dashboard', async (_req, res) => {
    const addrStats = await db.get(
      `SELECT
        COUNT(*) AS totalAddresses,
        SUM(CASE WHEN lat IS NOT NULL AND lng IS NOT NULL THEN 1 ELSE 0 END) AS geocodedAddresses,
        SUM(CASE WHEN is_depot = 1 THEN 1 ELSE 0 END) AS depotsCount
       FROM addresses WHERE active = 1`
    );

    const driverStats = await db.get('SELECT COUNT(*) AS activeDrivers FROM drivers WHERE active = 1');

    const routeStatusRows = await db.all('SELECT status, COUNT(*) AS count FROM routes GROUP BY status');

    const routesByStatus = {
      planejada: 0,
      em_rota: 0,
      concluida: 0,
      cancelada: 0,
    };
    for (const r of routeStatusRows) {
      routesByStatus[r.status] = r.count;
    }

    const deliveryRow = await db.get(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'entregue' THEN 1 ELSE 0 END) AS delivered,
        SUM(CASE WHEN status = 'pendente' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'em_rota' THEN 1 ELSE 0 END) AS inRoute,
        SUM(CASE WHEN status = 'falha' THEN 1 ELSE 0 END) AS failed
       FROM route_stops`
    );

    const recentRoutes = await db.all(
      `SELECT r.id, r.name, r.scheduled_date, r.status, r.total_distance_m, r.total_duration_s,
              d.name AS driver_name, d.color AS driver_color,
              COUNT(rs.id) AS total_stops,
              SUM(CASE WHEN rs.status = 'entregue' THEN 1 ELSE 0 END) AS delivered_stops
       FROM routes r
       LEFT JOIN drivers d ON d.id = r.driver_id
       LEFT JOIN route_stops rs ON rs.route_id = r.id
       GROUP BY r.id
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 5`
    );

    res.json({
      totalAddresses: addrStats?.totalAddresses || 0,
      geocodedAddresses: addrStats?.geocodedAddresses || 0,
      depotsCount: addrStats?.depotsCount || 0,
      activeDrivers: driverStats?.activeDrivers || 0,
      routesByStatus,
      deliveryStats: {
        total: deliveryRow?.total || 0,
        delivered: deliveryRow?.delivered || 0,
        pending: deliveryRow?.pending || 0,
        inRoute: deliveryRow?.inRoute || 0,
        failed: deliveryRow?.failed || 0,
      },
      recentRoutes,
    });
  });

  router.get('/cep/:cep', async (req, res) => {
    try {
      const data = await lookupCep(req.params.cep);
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/geocode', async (req, res) => {
    const validated = validateBody(geocodeRequestSchema, req.body);
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error, details: validated.details });
    }
    try {
      const result = await geoQueue.resolveStop(validated.data);
      if (result.lat === null || result.lng === null) {
        return res
          .status(404)
          .json({ error: 'Não foi possível localizar coordenadas para este endereço.' });
      }
      return res.json({
        lat: result.lat,
        lng: result.lng,
        precision: result.precision_type,
        status_geo: result.status_geo,
        fromCache: result.fromCache,
      });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Erro ao geocodificar endereço.' });
    }
  });

  router.post('/seed', async (_req, res) => {
    const isProduction = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
    if (isProduction && process.env.ALLOW_SEED !== 'true') {
      return res.status(403).json({
        error: 'Endpoint de dados de exemplo desabilitado em produção (defina ALLOW_SEED=true para habilitar).',
      });
    }
    const insertAddrSql = `
      INSERT INTO addresses (
        name, phone, cep, street, number, neighborhood, city, state, notes,
        delivery_window, lat, lng, geocode_status, is_depot
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const insertDriverSql = `
      INSERT INTO drivers (name, phone, vehicle_type, vehicle_plate, max_stops, color)
      VALUES (?, ?, ?, ?, ?, ?)
    `;

    try {
      const { insertedAddresses, insertedDrivers } = await db.transaction(async (tx) => {
        let addrCount = 0;
        let driverCount = 0;

        for (const a of SEED_ADDRESSES) {
          const existing = await tx.get('SELECT id FROM addresses WHERE name = ? AND active = 1', [
            a.name,
          ]);
          if (!existing) {
            await tx.run(insertAddrSql, [
              a.name,
              a.phone,
              a.cep,
              a.street,
              a.number,
              a.neighborhood,
              a.city,
              a.state,
              a.notes,
              a.delivery_window || '',
              a.lat,
              a.lng,
              a.geocode_status,
              a.is_depot,
            ]);
            addrCount++;
          }
        }

        for (const d of SEED_DRIVERS) {
          const existing = await tx.get('SELECT id FROM drivers WHERE name = ? AND active = 1', [
            d.name,
          ]);
          if (!existing) {
            await tx.run(insertDriverSql, [
              d.name,
              d.phone,
              d.vehicle_type,
              d.vehicle_plate,
              d.max_stops,
              d.color,
            ]);
            driverCount++;
          }
        }

        return { insertedAddresses: addrCount, insertedDrivers: driverCount };
      });

      return res.json({
        message: 'Dados de exemplo carregados com sucesso.',
        insertedAddresses,
        insertedDrivers,
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  return router;
}
