const cache = new Map();
let queue = Promise.resolve();
let lastRequestTime = 0;
const MIN_INTERVAL_MS = 1100;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function enqueue(fn) {
  const task = queue.then(async () => {
    const elapsed = Date.now() - lastRequestTime;
    if (elapsed < MIN_INTERVAL_MS) {
      await sleep(MIN_INTERVAL_MS - elapsed);
    }
    lastRequestTime = Date.now();
    return fn();
  });
  queue = task.catch(() => {});
  return task;
}

async function queryNominatim(params) {
  const search = new URLSearchParams({
    format: 'jsonv2',
    limit: '1',
    countrycodes: 'br',
    ...params,
  });
  const cacheKey = search.toString();
  if (cache.has(cacheKey)) {
    return cache.get(cacheKey);
  }

  const result = await enqueue(async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?${cacheKey}`, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'RotaFacil-DeliveryRouter/1.0 (local-desktop-app)',
          'Accept-Language': 'pt-BR,pt;q=0.9',
        },
      });
      if (!res.ok) return null;
      const list = await res.json();
      if (!Array.isArray(list) || list.length === 0) return null;
      const first = list[0];
      return {
        lat: Number(first.lat),
        lng: Number(first.lon),
        displayName: first.display_name || '',
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  });

  if (result) {
    cache.set(cacheKey, result);
  }
  return result;
}

export async function geocodeAddress({ street, number, neighborhood, city, state, cep }) {
  const cleanStreet = String(street || '').trim();
  const cleanNumber = String(number || '').trim();
  const cleanNeighborhood = String(neighborhood || '').trim();
  const cleanCity = String(city || '').trim();
  const cleanState = String(state || '').trim();
  const cleanCep = String(cep || '').replace(/\D/g, '');

  if (!cleanCity || !cleanState) {
    return null;
  }

  const attempts = [];

  if (cleanStreet) {
    const streetWithNumber = [cleanStreet, cleanNumber].filter(Boolean).join(' ');
    attempts.push({
      precision: 'exact',
      params: {
        street: streetWithNumber,
        city: cleanCity,
        state: cleanState,
        ...(cleanCep.length === 8 ? { postalcode: cleanCep } : {}),
      },
    });

    const fullFreeText = [
      [cleanStreet, cleanNumber].filter(Boolean).join(', '),
      cleanNeighborhood,
      cleanCity,
      cleanState,
      'Brasil',
    ]
      .filter(Boolean)
      .join(', ');
    attempts.push({
      precision: 'street_free',
      params: { q: fullFreeText },
    });

    if (cleanNumber) {
      const noNumberText = [cleanStreet, cleanNeighborhood, cleanCity, cleanState, 'Brasil']
        .filter(Boolean)
        .join(', ');
      attempts.push({
        precision: 'street_approx',
        params: { q: noNumberText },
      });
    }
  }

  if (cleanCep.length === 8) {
    attempts.push({
      precision: 'cep',
      params: { q: `${cleanCep}, ${cleanCity}, ${cleanState}, Brasil` },
    });
  }

  for (const attempt of attempts) {
    const found = await queryNominatim(attempt.params);
    if (found && Number.isFinite(found.lat) && Number.isFinite(found.lng)) {
      return {
        ...found,
        precision: attempt.precision,
      };
    }
  }

  return null;
}
