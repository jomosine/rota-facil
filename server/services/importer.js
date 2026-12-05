import * as XLSX from 'xlsx';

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

function parseCoord(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const normalized = Number(String(value).trim().replace(',', '.'));
  return Number.isFinite(normalized) ? normalized : null;
}

function parseBoolFlag(value) {
  const str = String(value || '')
    .trim()
    .toLowerCase();
  return ['1', 'sim', 's', 'true', 'yes', 'y', 'deposito'].includes(str) ? 1 : 0;
}

export function parseSpreadsheetBuffer(buffer, filename = 'upload.csv') {
  const ext = String(filename || '').toLowerCase().split('.').pop();
  let workbook;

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
    workbook = XLSX.read(text, { type: 'string', FS: delimiter, raw: false });
  } else {
    workbook = XLSX.read(buffer, { type: 'buffer', raw: false });
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('Planilha vazia ou sem abas legíveis.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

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
      lat: null,
      lng: null,
      is_depot: 0,
    };

    for (const [key, val] of Object.entries(rawRow)) {
      const field = COLUMN_MAP[normalizeHeaderKey(key)];
      if (!field) continue;

      if (field === 'lat' || field === 'lng') {
        mapped[field] = parseCoord(val);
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
  const header = 'nome;telefone;cep;rua;numero;complemento;bairro;cidade;uf;observacoes;deposito';
  const row1 =
    'Padaria Central;(11) 99999-1111;01310-100;Avenida Paulista;1000;Loja 2;Bela Vista;São Paulo;SP;Entregar na recepção;nao';
  const row2 =
    'Mercado Bom Preço;(11) 98888-2222;04547-005;Rua Funchal;418;;Vila Olímpia;São Paulo;SP;Portão lateral;nao';
  return `\uFEFF${header}\n${row1}\n${row2}\n`;
}
