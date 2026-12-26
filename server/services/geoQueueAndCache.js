export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function buildCacheKey({
  cep = '',
  address = '',
  street = '',
  number = '',
  neighborhood = '',
  city = '',
  uf = '',
  state = '',
}) {
  const norm = (str) =>
    String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const cleanCep = String(cep || '').replace(/\D/g, '');
  const resolvedAddress = address || street;
  const resolvedUf = uf || state;

  return [
    cleanCep,
    norm(resolvedAddress),
    norm(number),
    norm(neighborhood),
    norm(city),
    norm(resolvedUf),
  ].join('|');
}

function toGeoStatus(precisionType) {
  return precisionType === 'exact' || precisionType === 'manual' ? 'geocoded' : 'fallback';
}

export class NominatimQueue {
  constructor(db, minIntervalMs = 1100, options = {}) {
    this.db = db;
    this.minIntervalMs = minIntervalMs;
    this.fetcher = options.fetch || globalThis.fetch;
    this.lastRequestAt = 0;
    this.queue = Promise.resolve();
  }

  async getFromCache(cacheKey) {
    return this.db.get('SELECT lat, lng, precision_type FROM geo_cache WHERE cache_key = ?', [
      cacheKey,
    ]);
  }

  async saveToCache(cacheKey, stop, result) {
    const resolvedAddress = stop.address || stop.street || '';
    const resolvedUf = stop.uf || stop.state || '';
    await this.db.run(
      `
        INSERT OR REPLACE INTO geo_cache
        (cache_key, cep, address, number, neighborhood, city, uf, lat, lng, precision_type, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        cacheKey,
        String(stop.cep || '').replace(/\D/g, ''),
        String(resolvedAddress),
        String(stop.number || ''),
        String(stop.neighborhood || ''),
        String(stop.city || ''),
        String(resolvedUf),
        Number(result.lat),
        Number(result.lng),
        result.precision_type || 'exact',
        new Date().toISOString(),
      ]
    );
  }

  async enqueueNominatim(fn) {
    const run = this.queue.then(async () => {
      const now = Date.now();
      const elapsed = now - this.lastRequestAt;
      if (this.lastRequestAt > 0 && elapsed < this.minIntervalMs) {
        await sleep(this.minIntervalMs - elapsed);
      }
      this.lastRequestAt = Date.now();
      return fn();
    });
    this.queue = run.catch(() => {});
    return run;
  }

  async searchNominatim(paramsOrQuery) {
    const params =
      typeof paramsOrQuery === 'string' ? { q: paramsOrQuery } : { ...(paramsOrQuery || {}) };

    const search = new URLSearchParams({
      format: 'jsonv2',
      limit: '1',
      countrycodes: 'br',
      ...params,
    });
    const url = `https://nominatim.openstreetmap.org/search?${search.toString()}`;

    return this.enqueueNominatim(async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 9000);
      try {
        const res = await this.fetcher(url, {
          signal: controller.signal,
          headers: {
            'Accept-Language': 'pt-BR,pt;q=0.9',
            'User-Agent': 'RotaFacil-MotaNeto/1.0',
          },
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (!Array.isArray(data) || data.length === 0) return null;
        const lat = parseFloat(data[0].lat);
        const lng = parseFloat(data[0].lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        return { lat, lng, displayName: data[0].display_name || '' };
      } catch {
        return null;
      } finally {
        clearTimeout(timeoutId);
      }
    });
  }

  buildAttempts({ address, number, neighborhood, city, uf, cleanCep }) {
    const attempts = [];
    const seen = new Set();

    const addAttempt = (precision_type, params) => {
      const signature = new URLSearchParams(params).toString();
      if (!signature || seen.has(signature)) return;
      seen.add(signature);
      attempts.push({ precision_type, params });
    };

    if (address && city && uf) {
      const streetWithNumber = [address, number].filter(Boolean).join(' ');
      addAttempt('exact', {
        street: streetWithNumber,
        city,
        state: uf,
        ...(cleanCep.length === 8 ? { postalcode: cleanCep } : {}),
      });

      const fullFreeText = [
        [address, number].filter(Boolean).join(', '),
        neighborhood,
        city,
        uf,
        cleanCep,
        'Brasil',
      ]
        .filter(Boolean)
        .join(', ');
      addAttempt('exact', { q: fullFreeText });

      if (number) {
        const noNumberText = [address, neighborhood, city, uf, 'Brasil'].filter(Boolean).join(', ');
        addAttempt('street_approx', { q: noNumberText });
      }
    } else {
      const fullQuery = [address, number, neighborhood, city, uf, cleanCep, 'Brasil']
        .filter(Boolean)
        .join(', ');
      if (fullQuery && fullQuery !== 'Brasil') {
        addAttempt('exact', { q: fullQuery });
      }
    }

    if (cleanCep.length === 8) {
      const cepQuery = [cleanCep, city, uf, 'Brasil'].filter(Boolean).join(', ');
      addAttempt('cep', { q: cepQuery });
    }

    if (neighborhood && city) {
      const broadQuery = [neighborhood, city, uf, 'Brasil'].filter(Boolean).join(', ');
      addAttempt('fallback', { q: broadQuery });
    }

    return attempts;
  }

  async resolveStop(stop) {
    let address = String(stop.address ?? stop.street ?? '').trim();
    const number = String(stop.number ?? '').trim();
    let neighborhood = String(stop.neighborhood ?? '').trim();
    let city = String(stop.city ?? '').trim();
    let uf = String(stop.uf ?? stop.state ?? '').trim();
    const cleanCep = String(stop.cep ?? '').replace(/\D/g, '');

    const initialNormalized = {
      cep: cleanCep,
      address,
      number,
      neighborhood,
      city,
      uf,
    };
    const cacheKey = buildCacheKey(initialNormalized);
    const cached = await this.getFromCache(cacheKey);

    if (cached) {
      return {
        lat: cached.lat,
        lng: cached.lng,
        precision_type: cached.precision_type,
        status_geo: toGeoStatus(cached.precision_type),
        fromCache: true,
      };
    }

    // Enriquece via ViaCEP antes de entrar na fila do Nominatim
    if (cleanCep.length === 8 && (!address || !city)) {
      const viaController = new AbortController();
      const viaTimeout = setTimeout(() => viaController.abort(), 6000);
      try {
        const viaRes = await this.fetcher(`https://viacep.com.br/ws/${cleanCep}/json/`, {
          signal: viaController.signal,
        });
        if (viaRes.ok) {
          const viaCep = await viaRes.json();
          if (!viaCep.erro) {
            address = address || viaCep.logradouro || '';
            neighborhood = neighborhood || viaCep.bairro || '';
            city = city || viaCep.localidade || '';
            uf = uf || viaCep.uf || '';
          }
        }
      } catch {
        // segue com os campos disponíveis
      } finally {
        clearTimeout(viaTimeout);
      }
    }

    const enrichedStop = { cep: cleanCep, address, number, neighborhood, city, uf };
    const enrichedCacheKey = buildCacheKey(enrichedStop);
    if (enrichedCacheKey !== cacheKey) {
      const enrichedCached = await this.getFromCache(enrichedCacheKey);
      if (enrichedCached) {
        return {
          lat: enrichedCached.lat,
          lng: enrichedCached.lng,
          precision_type: enrichedCached.precision_type,
          status_geo: toGeoStatus(enrichedCached.precision_type),
          fromCache: true,
        };
      }
    }

    const attempts = this.buildAttempts({ address, number, neighborhood, city, uf, cleanCep });
    for (const attempt of attempts) {
      const hit = await this.searchNominatim(attempt.params);
      if (hit) {
        const found = {
          lat: hit.lat,
          lng: hit.lng,
          precision_type: attempt.precision_type,
        };
        await this.saveToCache(cacheKey, enrichedStop, found);
        if (enrichedCacheKey !== cacheKey) {
          await this.saveToCache(enrichedCacheKey, enrichedStop, found);
        }
        return {
          ...found,
          status_geo: toGeoStatus(attempt.precision_type),
          fromCache: false,
        };
      }
    }

    return { lat: null, lng: null, precision_type: null, status_geo: 'error', fromCache: false };
  }
}
