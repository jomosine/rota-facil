const DEFAULT_OSRM_BASE_URL = process.env.OSRM_BASE_URL || 'https://router.project-osrm.org';
const EARTH_RADIUS_KM = 6371;
const URBAN_FACTOR = 1.35;
const AVG_SPEED_KMH = 30;

export function haversineKm(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h))) * URBAN_FACTOR;
}

export function buildHaversineMatrix(points) {
  const n = points.length;
  const durationsSec = Array.from({ length: n }, () => Array(n).fill(0));
  const distancesKm = Array.from({ length: n }, () => Array(n).fill(0));

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const km = haversineKm(points[i], points[j]);
      distancesKm[i][j] = km;
      durationsSec[i][j] = (km / AVG_SPEED_KMH) * 3600;
    }
  }

  return { durationsSec, distancesKm, source: 'haversine-fallback' };
}

export async function getOsrmMatrix(points, baseUrl = DEFAULT_OSRM_BASE_URL) {
  if (!Array.isArray(points) || points.length < 2) {
    return buildHaversineMatrix(points || []);
  }

  // OSRM público costuma limitar matrizes grandes; acima de 80 pontos usa fallback direto
  if (points.length > 80) {
    return buildHaversineMatrix(points);
  }

  const coords = points.map((p) => `${p.lng},${p.lat}`).join(';');
  const url = `${baseUrl}/table/v1/driving/${coords}?annotations=duration,distance`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
    const data = await res.json();

    if (data.code !== 'Ok' || !data.durations || !data.distances) {
      throw new Error('Resposta OSRM inválida');
    }

    const distancesKm = data.distances.map((row) => row.map((m) => (m ?? 0) / 1000));
    return { durationsSec: data.durations, distancesKm, source: 'osrm' };
  } catch {
    return buildHaversineMatrix(points);
  } finally {
    clearTimeout(timeoutId);
  }
}

export function buildFallbackRouteGeometry(wayPoints) {
  const coordinates = wayPoints.map((p) => [p.lat, p.lng]);
  const legs = [];
  let totalKm = 0;

  for (let i = 0; i < wayPoints.length - 1; i++) {
    const km = haversineKm(wayPoints[i], wayPoints[i + 1]);
    const distanceM = Math.round(km * 1000);
    const durationS = Math.round((km / AVG_SPEED_KMH) * 3600);
    legs.push({ distanceM, durationS });
    totalKm += km;
  }

  const totalDistanceM = Math.round(totalKm * 1000);
  const totalDurationS = Math.round((totalKm / AVG_SPEED_KMH) * 3600);

  return {
    coordinates,
    legs,
    distanceKm: Number(totalKm.toFixed(2)),
    durationMin: Math.round(totalDurationS / 60),
    totalDistanceM,
    totalDurationS,
    source: 'haversine-fallback',
  };
}

export async function getOsrmRouteGeometry(
  depot,
  orderedStops,
  options = {}
) {
  const {
    returnToDepot = false,
    baseUrl = DEFAULT_OSRM_BASE_URL,
    useExternalOsrm = true,
  } = typeof options === 'string' ? { baseUrl: options } : options;

  const wayPoints = [depot, ...orderedStops, ...(returnToDepot ? [depot] : [])];

  if (!useExternalOsrm || wayPoints.length < 2) {
    return buildFallbackRouteGeometry(wayPoints);
  }

  const coordsStr = wayPoints.map((p) => `${p.lng},${p.lat}`).join(';');
  const url = `${baseUrl}/route/v1/driving/${coordsStr}?overview=full&geometries=geojson`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`OSRM Route HTTP ${res.status}`);
    const data = await res.json();
    const route = data.routes?.[0];

    if (!route?.geometry?.coordinates) throw new Error('Sem geometria');

    const coordinates = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    const legs = (route.legs || []).map((leg) => ({
      distanceM: Math.round(leg.distance || 0),
      durationS: Math.round(leg.duration || 0),
    }));
    const totalDistanceM = Math.round(route.distance || 0);
    const totalDurationS = Math.round(route.duration || 0);

    return {
      coordinates,
      legs,
      distanceKm: Number((totalDistanceM / 1000).toFixed(2)),
      durationMin: Math.round(totalDurationS / 60),
      totalDistanceM,
      totalDurationS,
      source: 'osrm',
    };
  } catch {
    return buildFallbackRouteGeometry(wayPoints);
  } finally {
    clearTimeout(timeoutId);
  }
}
