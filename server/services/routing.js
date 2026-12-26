import {
  buildHaversineMatrix as buildOsrmHaversineMatrix,
  getOsrmMatrix,
  getOsrmRouteGeometry,
} from './osrmService.js';

const EARTH_RADIUS_M = 6371000;

export function haversineMeters(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function buildHaversineMatrix(points) {
  const { durationsSec, distancesKm } = buildOsrmHaversineMatrix(points);
  return {
    durations: durationsSec,
    distances: distancesKm.map((row) => row.map((km) => km * 1000)),
  };
}

function buildPrefixCosts(route, matrix) {
  const m = route.length;
  const fwd = new Float64Array(m);
  const rev = new Float64Array(m);
  for (let p = 1; p < m; p++) {
    fwd[p] = fwd[p - 1] + matrix[route[p - 1]][route[p]];
    rev[p] = rev[p - 1] + matrix[route[p]][route[p - 1]];
  }
  return { fwd, rev };
}

function reverseInPlace(arr, start, end) {
  let left = start;
  let right = end;
  while (left < right) {
    const tmp = arr[left];
    arr[left] = arr[right];
    arr[right] = tmp;
    left++;
    right--;
  }
}

export function solveTspOrder(durationMatrix, returnToDepot = true) {
  const totalPoints = durationMatrix.length;
  if (totalPoints <= 1) return [];
  if (totalPoints === 2) return [1];

  const unvisited = new Set();
  for (let i = 1; i < totalPoints; i++) {
    unvisited.add(i);
  }

  const route = [];
  let current = 0;

  while (unvisited.size > 0) {
    let bestNext = -1;
    let bestCost = Infinity;
    for (const candidate of unvisited) {
      const c = durationMatrix[current][candidate];
      if (c < bestCost) {
        bestCost = c;
        bestNext = candidate;
      }
    }
    route.push(bestNext);
    unvisited.delete(bestNext);
    current = bestNext;
  }

  // Melhoria local 2-Opt com avaliação exata em O(1) por candidato (inclusive matrizes assimétricas)
  const m = route.length;
  if (m >= 3) {
    let improved = true;
    let iterations = 0;
    const maxIterations = 200;

    while (improved && iterations < maxIterations) {
      improved = false;
      iterations++;
      let { fwd, rev } = buildPrefixCosts(route, durationMatrix);

      for (let i = 0; i < m - 1; i++) {
        const prevNode = i === 0 ? 0 : route[i - 1];
        for (let k = i + 1; k < m; k++) {
          const nextNode = k === m - 1 ? (returnToDepot ? 0 : -1) : route[k + 1];

          const oldCost =
            durationMatrix[prevNode][route[i]] +
            (fwd[k] - fwd[i]) +
            (nextNode !== -1 ? durationMatrix[route[k]][nextNode] : 0);

          const newCost =
            durationMatrix[prevNode][route[k]] +
            (rev[k] - rev[i]) +
            (nextNode !== -1 ? durationMatrix[route[i]][nextNode] : 0);

          if (newCost + 1e-6 < oldCost) {
            reverseInPlace(route, i, k);
            ({ fwd, rev } = buildPrefixCosts(route, durationMatrix));
            improved = true;
          }
        }
      }
    }
  }

  return route;
}

function partitionOrderedStops(orderedStops, drivers) {
  const activeDrivers = drivers.map((d) => ({
    driver: d,
    capacity: Math.max(1, Number(d.max_stops) || 25),
    stops: [],
  }));

  const totalCapacity = activeDrivers.reduce((sum, item) => sum + item.capacity, 0);
  let cursor = 0;

  for (let i = 0; i < activeDrivers.length; i++) {
    const remainingStops = orderedStops.length - cursor;
    if (remainingStops <= 0) break;

    if (i === activeDrivers.length - 1) {
      activeDrivers[i].stops = orderedStops.slice(cursor);
      cursor = orderedStops.length;
      break;
    }

    const remainingCap = activeDrivers.slice(i).reduce((sum, item) => sum + item.capacity, 0);
    const share = Math.round(
      (remainingStops * activeDrivers[i].capacity) / Math.max(1, remainingCap)
    );
    const minNeededForRest = Math.max(
      0,
      remainingStops - activeDrivers.slice(i + 1).reduce((sum, item) => sum + item.capacity, 0)
    );
    const count = Math.min(
      activeDrivers[i].capacity,
      Math.max(minNeededForRest, Math.min(remainingStops, Math.max(1, share)))
    );

    activeDrivers[i].stops = orderedStops.slice(cursor, cursor + count);
    cursor += count;
  }

  if (cursor < orderedStops.length && totalCapacity > 0) {
    activeDrivers[activeDrivers.length - 1].stops.push(...orderedStops.slice(cursor));
  }

  return activeDrivers
    .filter((item) => item.stops.length > 0)
    .map((item) => ({ driver: item.driver, stops: item.stops }));
}

function scoreClusters(depot, clusters) {
  let total = 0;
  for (const cluster of clusters) {
    const list = cluster.stops;
    if (list.length === 0) continue;
    total += haversineMeters(depot, list[0]);
    for (let i = 0; i < list.length - 1; i++) {
      total += haversineMeters(list[i], list[i + 1]);
    }
    total += haversineMeters(list[list.length - 1], depot);
  }
  return total;
}

export function clusterStopsForDrivers(depot, stops, drivers) {
  if (!drivers || drivers.length <= 1) {
    return [
      {
        driver: drivers?.[0] || null,
        stops: [...stops],
      },
    ];
  }

  const sortedStops = [...stops].sort((a, b) => {
    const angleA = Math.atan2(a.lat - depot.lat, a.lng - depot.lng);
    const angleB = Math.atan2(b.lat - depot.lat, b.lng - depot.lng);
    if (angleA !== angleB) return angleA - angleB;
    return haversineMeters(depot, a) - haversineMeters(depot, b);
  });

  const n = sortedStops.length;
  if (n <= 1) {
    return partitionOrderedStops(sortedStops, drivers);
  }

  // Sweep angular com múltiplos pontos de corte para evitar dividir grupos na linha oeste (-π/+π)
  const maxCandidates = Math.min(n, 36);
  const step = n / maxCandidates;
  let bestClusters = null;
  let bestScore = Infinity;

  for (let c = 0; c < maxCandidates; c++) {
    const offset = Math.floor(c * step) % n;
    const rotated =
      offset === 0 ? sortedStops : [...sortedStops.slice(offset), ...sortedStops.slice(0, offset)];
    const candidate = partitionOrderedStops(rotated, drivers);
    const score = scoreClusters(depot, candidate);
    if (score + 1e-6 < bestScore) {
      bestScore = score;
      bestClusters = candidate;
    }
  }

  return bestClusters || partitionOrderedStops(sortedStops, drivers);
}

export async function calculateSingleRoute({
  depot,
  stops,
  driver = null,
  returnToDepot = true,
  optimize = true,
  useExternalOsrm = true,
}) {
  if (!stops || stops.length === 0) {
    return {
      driver,
      depot,
      returnToDepot,
      stops: [],
      polyline: [],
      totalDistanceM: 0,
      totalDurationS: 0,
      source: 'osrm',
      fallback: false,
    };
  }

  let orderedStops = [...stops];
  let usedFallback = false;

  if (optimize && orderedStops.length >= 2) {
    const points = [depot, ...orderedStops];
    const matrix = useExternalOsrm
      ? await getOsrmMatrix(points)
      : buildOsrmHaversineMatrix(points);

    if (matrix.source !== 'osrm') {
      usedFallback = true;
    }

    const normalizedDurations = matrix.durationsSec.map((row) =>
      row.map((val) => (typeof val === 'number' && Number.isFinite(val) ? val : 1e9))
    );
    const indices = solveTspOrder(normalizedDurations, returnToDepot);
    orderedStops = indices.map((idx) => points[idx]);
  }

  const routeMetrics = await getOsrmRouteGeometry(depot, orderedStops, {
    returnToDepot,
    useExternalOsrm,
  });
  const routeFallback = routeMetrics.source !== 'osrm';

  const enrichedStops = orderedStops.map((stop, index) => ({
    ...stop,
    stopOrder: index + 1,
    legDistanceM: routeMetrics.legs[index]?.distanceM ?? 0,
    legDurationS: routeMetrics.legs[index]?.durationS ?? 0,
  }));

  return {
    driver,
    depot,
    returnToDepot,
    stops: enrichedStops,
    polyline: routeMetrics.coordinates,
    totalDistanceM: routeMetrics.totalDistanceM,
    totalDurationS: routeMetrics.totalDurationS,
    returnLeg: returnToDepot ? routeMetrics.legs[orderedStops.length] || null : null,
    source: routeMetrics.source,
    fallback: routeFallback || usedFallback,
  };
}

export async function planRoutes({
  depot,
  stops,
  drivers = [],
  returnToDepot = true,
  optimize = true,
  useExternalOsrm = true,
}) {
  const clusters = clusterStopsForDrivers(depot, stops, drivers);
  const results = [];

  for (const cluster of clusters) {
    const planned = await calculateSingleRoute({
      depot,
      stops: cluster.stops,
      driver: cluster.driver,
      returnToDepot,
      optimize,
      useExternalOsrm,
    });
    results.push(planned);
  }

  return results;
}
