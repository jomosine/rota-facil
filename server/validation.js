import { z } from 'zod';

const trimStr = (max = 500) =>
  z.preprocess(
    (v) => (v === undefined || v === null ? '' : String(v).trim()),
    z.string().max(max)
  );

const optionalTrimStr = (max = 500) =>
  z.preprocess(
    (v) => (v === undefined || v === null ? undefined : String(v).trim()),
    z.string().max(max).optional()
  );

const nullableCoord = (min, max, label) =>
  z.preprocess(
    (v) => {
      if (v === undefined) return undefined;
      if (v === null || v === '') return null;
      const num = Number(v);
      return Number.isFinite(num) ? num : NaN;
    },
    z
      .number({ message: `${label} inválida.` })
      .min(min, `${label} fora do intervalo válido (${min} a ${max}).`)
      .max(max, `${label} fora do intervalo válido (${min} a ${max}).`)
      .nullable()
      .optional()
  );

const boolFlag = z.preprocess((v) => {
  if (v === undefined) return undefined;
  if (typeof v === 'boolean') return v;
  if (v === 1 || v === '1' || v === 'true') return true;
  if (v === 0 || v === '0' || v === 'false') return false;
  return v;
}, z.boolean().optional());

const positiveInt = (label = 'ID') =>
  z.coerce
    .number({ message: `${label} inválido.` })
    .int(`${label} deve ser um número inteiro.`)
    .positive(`${label} deve ser um inteiro positivo.`);

export const ROUTE_STATUS_VALUES = ['planejada', 'em_rota', 'concluida', 'cancelada'];
export const STOP_STATUS_VALUES = ['pendente', 'em_rota', 'entregue', 'falha'];
export const GEOCODE_STATUS_VALUES = ['ok', 'manual', 'pending', 'failed'];

export const authSetupSchema = z.object({
  name: z
    .string({ message: 'Nome é obrigatório.' })
    .trim()
    .min(2, 'Nome deve ter pelo menos 2 caracteres.')
    .max(120, 'Nome muito longo.'),
  email: z
    .string({ message: 'E-mail é obrigatório.' })
    .trim()
    .toLowerCase()
    .email('Informe um e-mail válido.')
    .max(180),
  password: z
    .string({ message: 'Senha é obrigatória.' })
    .min(8, 'A senha deve ter no mínimo 8 caracteres.')
    .max(128, 'Senha muito longa.'),
});

export const authLoginSchema = z.object({
  email: z
    .string({ message: 'E-mail é obrigatório.' })
    .trim()
    .toLowerCase()
    .email('Informe um e-mail válido.')
    .max(180),
  password: z
    .string({ message: 'Senha é obrigatória.' })
    .min(1, 'Senha é obrigatória.')
    .max(128),
});

export const addressCreateSchema = z.object({
  name: trimStr(200).refine((v) => v.length > 0, 'Nome, rua, cidade e UF são obrigatórios.'),
  phone: trimStr(40).default(''),
  email: trimStr(180).default(''),
  cep: trimStr(20).default(''),
  street: trimStr(250).refine((v) => v.length > 0, 'Nome, rua, cidade e UF são obrigatórios.'),
  number: trimStr(40).default(''),
  complement: trimStr(120).default(''),
  neighborhood: trimStr(120).default(''),
  city: trimStr(120).refine((v) => v.length > 0, 'Nome, rua, cidade e UF são obrigatórios.'),
  state: z.preprocess(
    (v) => (v === undefined || v === null ? '' : String(v).trim().toUpperCase().slice(0, 2)),
    z.string().min(2, 'Nome, rua, cidade e UF são obrigatórios.').max(2)
  ),
  notes: trimStr(1000).default(''),
  delivery_window: trimStr(80).default(''),
  lat: nullableCoord(-90, 90, 'Latitude'),
  lng: nullableCoord(-180, 180, 'Longitude'),
  geocode_status: z.enum(GEOCODE_STATUS_VALUES).optional(),
  is_depot: boolFlag,
  autoGeocode: z.boolean().optional(),
});

export const addressUpdateSchema = z.object({
  name: optionalTrimStr(200),
  phone: optionalTrimStr(40),
  email: optionalTrimStr(180),
  cep: optionalTrimStr(20),
  street: optionalTrimStr(250),
  number: optionalTrimStr(40),
  complement: optionalTrimStr(120),
  neighborhood: optionalTrimStr(120),
  city: optionalTrimStr(120),
  state: z.preprocess(
    (v) =>
      v === undefined || v === null ? undefined : String(v).trim().toUpperCase().slice(0, 2),
    z.string().min(2, 'UF inválida.').max(2).optional()
  ),
  notes: optionalTrimStr(1000),
  delivery_window: optionalTrimStr(80),
  lat: nullableCoord(-90, 90, 'Latitude'),
  lng: nullableCoord(-180, 180, 'Longitude'),
  geocode_status: z.enum(GEOCODE_STATUS_VALUES).optional(),
  is_depot: boolFlag,
  autoGeocode: z.boolean().optional(),
});

const importItemSchema = z.object({
  name: trimStr(200).refine((v) => v.length > 0, 'Nome obrigatório em item importado.'),
  phone: trimStr(40).default(''),
  email: trimStr(180).default(''),
  cep: trimStr(20).default(''),
  street: trimStr(250).refine((v) => v.length > 0, 'Rua obrigatória em item importado.'),
  number: trimStr(40).default(''),
  complement: trimStr(120).default(''),
  neighborhood: trimStr(120).default(''),
  city: trimStr(120).refine((v) => v.length > 0, 'Cidade obrigatória em item importado.'),
  state: z.preprocess(
    (v) => (v === undefined || v === null ? '' : String(v).trim().toUpperCase().slice(0, 2)),
    z.string().min(2, 'UF obrigatória em item importado.').max(2)
  ),
  notes: trimStr(1000).default(''),
  delivery_window: trimStr(80).default(''),
  lat: nullableCoord(-90, 90, 'Latitude'),
  lng: nullableCoord(-180, 180, 'Longitude'),
  geocode_status: z.enum(GEOCODE_STATUS_VALUES).optional(),
  is_depot: boolFlag,
});

export const importConfirmSchema = z.object({
  items: z
    .array(importItemSchema, { message: 'Nenhum endereço válido para importar.' })
    .min(1, 'Nenhum endereço válido para importar.')
    .max(2000, 'Limite máximo de 2000 endereços por importação.'),
});

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{3,8}$/, 'Cor inválida. Use formato hexadecimal (ex: #2563eb).');

export const driverCreateSchema = z.object({
  name: trimStr(120).refine((v) => v.length > 0, 'Nome do motorista é obrigatório.'),
  phone: trimStr(40).default(''),
  vehicle_type: trimStr(60).default('Carro'),
  vehicle_plate: z.preprocess(
    (v) => (v === undefined || v === null ? '' : String(v).trim().toUpperCase()),
    z.string().max(20).default('')
  ),
  max_stops: z.coerce.number().int().min(1, 'Máx. paradas deve ser ao menos 1.').max(500).default(25),
  color: hexColorSchema.default('#2563eb'),
});

export const driverUpdateSchema = z.object({
  name: optionalTrimStr(120),
  phone: optionalTrimStr(40),
  vehicle_type: optionalTrimStr(60),
  vehicle_plate: z.preprocess(
    (v) => (v === undefined || v === null ? undefined : String(v).trim().toUpperCase()),
    z.string().max(20).optional()
  ),
  max_stops: z.coerce.number().int().min(1).max(500).optional(),
  color: hexColorSchema.optional(),
});

export const planRoutesSchema = z.object({
  depotId: positiveInt('Ponto de partida (depósito)'),
  addressIds: z
    .array(positiveInt('Endereço'))
    .min(1, 'Selecione pelo menos um endereço de entrega.')
    .max(500, 'Limite máximo de 500 paradas por planejamento.'),
  driverIds: z.array(positiveInt('Motorista')).max(100).default([]),
  returnToDepot: z.boolean().default(true),
  optimize: z.boolean().default(true),
  useExternalOsrm: z.boolean().optional(),
});

export const recalculateRouteSchema = z.object({
  depotId: positiveInt('Depósito'),
  stopAddressIds: z
    .array(positiveInt('Parada'))
    .min(1, 'Nenhuma parada informada para recálculo.')
    .max(500),
  driverId: z
    .preprocess((v) => (v === '' || v === null || v === undefined ? null : v), positiveInt('Motorista').nullable())
    .default(null),
  returnToDepot: z.boolean().default(true),
  useExternalOsrm: z.boolean().optional(),
});

const dateIsoSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data agendada deve estar no formato AAAA-MM-DD.');

const saveRouteStopSchema = z.object({
  address_id: z
    .preprocess((v) => (v === '' || v === null || v === undefined ? null : v), positiveInt('Endereço').nullable())
    .default(null),
  stop_order: z.coerce.number().int().positive().optional(),
  recipient_name: optionalTrimStr(200),
  full_address: optionalTrimStr(500),
  phone: optionalTrimStr(40),
  notes: optionalTrimStr(1000),
  delivery_window: optionalTrimStr(80),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  leg_distance_m: z.coerce.number().min(0).default(0),
  leg_duration_s: z.coerce.number().min(0).default(0),
});

const singleSaveRouteSchema = z.object({
  name: optionalTrimStr(200),
  scheduled_date: dateIsoSchema.optional(),
  driver_id: z
    .preprocess((v) => (v === '' || v === null || v === undefined ? null : v), positiveInt('Motorista').nullable())
    .default(null),
  depot_id: z
    .preprocess((v) => (v === '' || v === null || v === undefined ? null : v), positiveInt('Depósito').nullable())
    .default(null),
  return_to_depot: boolFlag,
  status: z.enum(ROUTE_STATUS_VALUES, { message: 'Status da rota inválido.' }).default('planejada'),
  total_distance_m: z.coerce.number().min(0).default(0),
  total_duration_s: z.coerce.number().min(0).default(0),
  polyline: z
    .array(z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]))
    .max(50000)
    .default([]),
  notes: trimStr(1000).default(''),
  stops: z.array(saveRouteStopSchema).min(1, 'A rota deve conter ao menos uma parada.').max(500),
});

export const saveRoutesSchema = z.object({
  routes: z
    .array(singleSaveRouteSchema)
    .min(1, 'Nenhuma rota enviada para salvar.')
    .max(50, 'Limite máximo de 50 rotas por envio.'),
});

export const updateRouteSchema = z.object({
  name: optionalTrimStr(200),
  scheduled_date: dateIsoSchema.optional(),
  driver_id: z
    .preprocess(
      (v) => (v === undefined ? undefined : v === null || v === '' ? null : v),
      positiveInt('Motorista').nullable().optional()
    ),
  status: z.enum(ROUTE_STATUS_VALUES, { message: 'Status da rota inválido.' }).optional(),
  notes: optionalTrimStr(1000),
});

export const updateStopSchema = z.object({
  status: z.enum(STOP_STATUS_VALUES, { message: 'Status de entrega inválido.' }).optional(),
  delivery_notes: optionalTrimStr(1000),
});

export const geocodeRequestSchema = z
  .object({
    street: optionalTrimStr(250),
    address: optionalTrimStr(250),
    number: optionalTrimStr(40),
    neighborhood: optionalTrimStr(120),
    city: optionalTrimStr(120),
    state: optionalTrimStr(4),
    uf: optionalTrimStr(4),
    cep: optionalTrimStr(20),
  })
  .refine(
    (d) => Boolean(d.street || d.address || d.city || d.cep),
    'Informe ao menos logradouro, cidade ou CEP para geocodificar.'
  );

export function parsePositiveIntId(raw, label = 'ID') {
  const str = String(raw ?? '').trim();
  if (!/^\d+$/.test(str)) {
    return { ok: false, error: `${label} inválido.` };
  }
  const value = Number(str);
  if (!Number.isSafeInteger(value) || value <= 0) {
    return { ok: false, error: `${label} inválido.` };
  }
  return { ok: true, value };
}

export function validateBody(schema, body) {
  const result = schema.safeParse(body ?? {});
  if (result.success) {
    return { ok: true, data: result.data };
  }
  const firstIssue = result.error.issues?.[0];
  return {
    ok: false,
    error: firstIssue?.message || 'Dados de entrada inválidos.',
    details: result.error.issues.map((i) => ({
      path: i.path.join('.'),
      message: i.message,
    })),
  };
}
