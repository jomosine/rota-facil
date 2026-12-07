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

function tourCost(order, matrix, returnToDepot) {
  if (order.length === 0) return 0;
  let cost = matrix[0][order[0]];
  for (let i = 0; i < order.length - 1; i++) {
    cost += matrix[order[i]][order[i + 1]];
  }
  if (returnToDepot) {
    cost += matrix[order[order.length - 1]][0];
  }
  return cost;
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

  // Melhoria local 2-Opt
  if (route.length >= 3) {
    let improved = true;
    let iterations = 0;
    const maxIterations = 200;

    while (improved && iterations < maxIterations) {
      improved = false;
      iterations++;
      let currentCost = tourCost(route, durationMatrix, returnToDepot);

      for (let i = 0; i < route.length - 1; i++) {
        for (let k = i + 1; k < route.length; k++) {
          const candidate = [
            ...route.slice(0, i),
            ...route.slice(i, k + 1).reverse(),
            ...route.slice(k + 1),
          ];
          const candidateCost = tourCost(candidate, durationMatrix, returnToDepot);
          if (candidateCost + 1e-6 < currentCost) {
            route.splice(0, route.length, ...candidate);
            currentCost = candidateCost;
            improved = true;
          }
        }
      }
    }
  }

  return route;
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

  const activeDrivers = drivers.map((d) => ({
    driver: d,
    capacity: Math.max(1, Number(d.max_stops) || 25),
    stops: [],
  }));

  const totalCapacity = activeDrivers.reduce((sum, item) => sum + item.capacity, 0);
  let cursor = 0;

  for (let i = 0; i < activeDrivers.length; i++) {
    const remainingStops = sortedStops.length - cursor;
    if (remainingStops <= 0) break;

    if (i === activeDrivers.length - 1) {
      activeDrivers[i].stops = sortedStops.slice(cursor);
      cursor = sortedStops.length;
      break;
    }

    const remainingCap = activeDrivers.slice(i).reduce((sum, item) => sum + item.capacity, 0);
    const share = Math.round((remainingStops * activeDrivers[i].capacity) / Math.max(1, remainingCap));
    const minNeededForRest = Math.max(
      0,
      remainingStops - activeDrivers.slice(i + 1).reduce((sum, item) => sum + item.capacity, 0)
    );
    const count = Math.min(
      activeDrivers[i].capacity,
      Math.max(minNeededForRest, Math.min(remainingStops, Math.max(1, share)))
    );

    activeDrivers[i].stops = sortedStops.slice(cursor, cursor + count);
    cursor += count;
  }

  if (cursor < sortedStops.length && totalCapacity > 0) {
    activeDrivers[activeDrivers.length - 1].stops.push(...sortedStops.slice(cursor));
  }

  return activeDrivers
    .filter((item) => item.stops.length > 0)
    .map((item) => ({ driver: item.driver, stops: item.stops }));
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
