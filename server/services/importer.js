import { readSheet } from 'read-excel-file/node';

function normalizeHeaderKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const COLUMN_MAP = {
  nome: 'name',
  cliente: 'name',
  destinatario: 'name',
  razaosocial: 'name',
  name: 'name',
  telefone: 'phone',
  celular: 'phone',
  whatsapp: 'phone',
  fone: 'phone',
  phone: 'phone',
  email: 'email',
  cep: 'cep',
  codigopostal: 'cep',
  rua: 'street',
  logradouro: 'street',
  endereco: 'street',
  avenida: 'street',
  street: 'street',
  numero: 'number',
  num: 'number',
  n: 'number',
  nro: 'number',
  number: 'number',
  complemento: 'complement',
  comp: 'complement',
  complement: 'complement',
  bairro: 'neighborhood',
  neighborhood: 'neighborhood',
  cidade: 'city',
  municipio: 'city',
  localidade: 'city',
  city: 'city',
  estado: 'state',
  uf: 'state',
  state: 'state',
  observacoes: 'notes',
  observacao: 'notes',
  obs: 'notes',
  notas: 'notes',
  notes: 'notes',
  janela: 'delivery_window',
  janelahorario: 'delivery_window',
  janeladeentrega: 'delivery_window',
  horario: 'delivery_window',
  horarioentrega: 'delivery_window',
  deliverywindow: 'delivery_window',
  lat: 'lat',
  latitude: 'lat',
  lng: 'lng',
  lon: 'lng',
  long: 'lng',
  longitude: 'lng',
  deposito: 'is_depot',
  origem: 'is_depot',
  isdepot: 'is_depot',
};

function parseCoord(value, min, max) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const normalized = Number(String(value).trim().replace(',', '.'));
  if (!Number.isFinite(normalized) || normalized < min || normalized > max) return null;
  return normalized;
}

function parseBoolFlag(value) {
  const str = String(value || '')
    .trim()
    .toLowerCase();
  return ['1', 'sim', 's', 'true', 'yes', 'y', 'deposito'].includes(str) ? 1 : 0;
}

function parseCsvRows(text, delimiter) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
}

function matrixToObjects(matrix) {
  if (!Array.isArray(matrix) || matrix.length === 0) {
    throw new Error('Planilha vazia ou sem abas legíveis.');
  }

  const headers = matrix[0].map((cell, idx) => {
    const val = String(cell ?? '').trim();
    return val || `col_${idx}`;
  });

  const objects = [];
  for (let i = 1; i < matrix.length; i++) {
    const cells = matrix[i];
    if (!Array.isArray(cells) || !cells.some((c) => c !== null && c !== undefined && String(c).trim() !== '')) {
      continue;
    }
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      const val = cells[j];
      obj[headers[j]] = val === null || val === undefined ? '' : val;
    }
    objects.push(obj);
  }

  return objects;
}

export async function parseSpreadsheetBuffer(buffer, filename = 'upload.csv') {
  const ext = String(filename || '').toLowerCase().split('.').pop();
  let rawRows = [];

  if (ext === 'csv' || ext === 'txt') {
    let text = buffer.toString('utf8');
    if (text.includes('\uFFFD')) {
      text = buffer.toString('latin1');
    }
    text = text.replace(/^\uFEFF/, '');
    const firstLine = text.split(/\r?\n/)[0] || '';
    const semiCount = (firstLine.match(/;/g) || []).length;
    const commaCount = (firstLine.match(/,/g) || []).length;
    const delimiter = semiCount >= commaCount ? ';' : ',';
    const matrix = parseCsvRows(text, delimiter);
    rawRows = matrixToObjects(matrix);
  } else if (ext === 'xlsx') {
    const matrix = await readSheet(buffer);
    rawRows = matrixToObjects(matrix);
  } else if (ext === 'xls') {
    throw new Error(
      'Formato legado .xls não é mais suportado por segurança. Salve a planilha como .xlsx ou .csv e tente novamente.'
    );
  } else {
    throw new Error('Formato de arquivo não suportado. Envie um arquivo .csv ou .xlsx.');
  }

  const valid = [];
  const invalid = [];

  rawRows.forEach((rawRow, idx) => {
    const rowNum = idx + 2; // 1 = cabeçalho
    const mapped = {
      name: '',
      phone: '',
      email: '',
      cep: '',
      street: '',
      number: '',
      complement: '',
      neighborhood: '',
      city: '',
      state: '',
      notes: '',
      delivery_window: '',
      lat: null,
      lng: null,
      is_depot: 0,
    };

    for (const [key, val] of Object.entries(rawRow)) {
      const field = COLUMN_MAP[normalizeHeaderKey(key)];
      if (!field) continue;

      if (field === 'lat') {
        mapped.lat = parseCoord(val, -90, 90);
      } else if (field === 'lng') {
        mapped.lng = parseCoord(val, -180, 180);
      } else if (field === 'is_depot') {
        mapped[field] = parseBoolFlag(val);
      } else {
        mapped[field] = String(val ?? '').trim();
      }
    }

    if (mapped.cep) {
      const digits = mapped.cep.replace(/\D/g, '');
      if (digits.length === 8) {
        mapped.cep = digits.replace(/^(\d{5})(\d{3})$/, '$1-$2');
      }
    }
    if (mapped.state) {
      mapped.state = mapped.state.toUpperCase().slice(0, 2);
    }

    const errors = [];
    if (!mapped.name) errors.push('Nome obrigatório');
    if (!mapped.street) errors.push('Rua/Logradouro obrigatório');
    if (!mapped.city) errors.push('Cidade obrigatória');
    if (!mapped.state) errors.push('UF/Estado obrigatório');

    const hasCoords = mapped.lat !== null && mapped.lng !== null;
    mapped.geocode_status = hasCoords ? 'ok' : 'pending';

    if (errors.length > 0) {
      invalid.push({ row: rowNum, data: mapped, errors });
    } else {
      valid.push({ row: rowNum, ...mapped });
    }
  });

  return {
    totalRows: rawRows.length,
    valid,
    invalid,
  };
}

export function getCsvTemplate() {
  const header =
    'nome;telefone;cep;rua;numero;complemento;bairro;cidade;uf;observacoes;janela;deposito';
  const row1 =
    'Padaria Central;(11) 99999-1111;01310-100;Avenida Paulista;1000;Loja 2;Bela Vista;São Paulo;SP;Entregar na recepção;08:00 - 12:00;nao';
  const row2 =
    'Mercado Bom Preço;(11) 98888-2222;04547-005;Rua Funchal;418;;Vila Olímpia;São Paulo;SP;Portão lateral;13:00 - 17:00;nao';
  return `\uFEFF${header}\n${row1}\n${row2}\n`;
}
