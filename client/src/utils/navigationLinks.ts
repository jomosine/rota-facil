import { formatAddressLine, formatDatePtBr, formatDistance, formatDuration } from './format.ts';

export interface NavPoint {
  lat: number;
  lng: number;
  name?: string;
  address?: string;
  phone?: string;
  notes?: string;
}

export interface GoogleMapsLegLink {
  label: string;
  url: string;
}

export function buildWazeUrl(lat: number, lng: number): string {
  return `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
}

export function buildGoogleMapsStopUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

export function buildGoogleMapsLegs(
  depot: { lat: number | null; lng: number | null },
  stops: NavPoint[],
  returnToDepot: boolean
): GoogleMapsLegLink[] {
  if (depot.lat === null || depot.lng === null || stops.length === 0) {
    return [];
  }

  const originPoint: NavPoint = { lat: depot.lat, lng: depot.lng };
  const fullChain: NavPoint[] = [originPoint, ...stops, ...(returnToDepot ? [originPoint] : [])];

  // Google Maps aceita 1 origem + até 9 waypoints + 1 destino = 11 pontos por URL (10 saltos)
  const MAX_POINTS_PER_URL = 11;
  if (fullChain.length <= MAX_POINTS_PER_URL) {
    const origin = `${fullChain[0].lat},${fullChain[0].lng}`;
    const destination = `${fullChain[fullChain.length - 1].lat},${fullChain[fullChain.length - 1].lng}`;
    const waypoints = fullChain
      .slice(1, -1)
      .map((p) => `${p.lat},${p.lng}`)
      .join('|');

    const params = new URLSearchParams({
      api: '1',
      origin,
      destination,
      travelmode: 'driving',
    });
    if (waypoints) params.set('waypoints', waypoints);

    return [{ label: 'Abrir Rota no Google Maps', url: `https://www.google.com/maps/dir/?${params.toString()}` }];
  }

  const links: GoogleMapsLegLink[] = [];
  let startIdx = 0;
  let part = 1;

  while (startIdx < fullChain.length - 1) {
    const endIdx = Math.min(fullChain.length - 1, startIdx + MAX_POINTS_PER_URL - 1);
    const slice = fullChain.slice(startIdx, endIdx + 1);
    const origin = `${slice[0].lat},${slice[0].lng}`;
    const destination = `${slice[slice.length - 1].lat},${slice[slice.length - 1].lng}`;
    const waypoints = slice
      .slice(1, -1)
      .map((p) => `${p.lat},${p.lng}`)
      .join('|');

    const params = new URLSearchParams({
      api: '1',
      origin,
      destination,
      travelmode: 'driving',
    });
    if (waypoints) params.set('waypoints', waypoints);

    links.push({
      label: `Google Maps — Parte ${part}`,
      url: `https://www.google.com/maps/dir/?${params.toString()}`,
    });

    startIdx = endIdx;
    part++;
  }

  return links;
}

export function buildWhatsAppRouteText(params: {
  routeName: string;
  scheduledDate: string;
  driverName?: string | null;
  depotName: string;
  depotLat: number | null;
  depotLng: number | null;
  totalDistanceM: number;
  totalDurationS: number;
  returnToDepot: boolean;
  stops: Array<{
    stopOrder: number;
    name: string;
    addressLine: string;
    phone?: string;
    notes?: string;
    deliveryWindow?: string;
    lat: number;
    lng: number;
  }>;
}): string {
  const lines: string[] = [];
  lines.push(`*${params.routeName}*`);
  lines.push(`Data: ${formatDatePtBr(params.scheduledDate)}`);
  if (params.driverName) lines.push(`Motorista: ${params.driverName}`);
  lines.push(`Saída: ${params.depotName}`);
  lines.push(
    `Resumo: ${params.stops.length} entregas | ${formatDistance(params.totalDistanceM)} | ~${formatDuration(params.totalDurationS)}`
  );
  lines.push('');
  lines.push('*Ordem das entregas:*');

  for (const s of params.stops) {
    lines.push(`${s.stopOrder}. *${s.name}*`);
    lines.push(`   ${s.addressLine}`);
    if (s.deliveryWindow) lines.push(`   Janela: ${s.deliveryWindow}`);
    if (s.phone) lines.push(`   Tel: ${s.phone}`);
    if (s.notes) lines.push(`   Obs: ${s.notes}`);
    lines.push(`   Waze: ${buildWazeUrl(s.lat, s.lng)}`);
  }

  const gmapsLinks = buildGoogleMapsLegs(
    { lat: params.depotLat, lng: params.depotLng },
    params.stops.map((s) => ({ lat: s.lat, lng: s.lng })),
    params.returnToDepot
  );

  if (gmapsLinks.length > 0) {
    lines.push('');
    lines.push('*Rota completa no Google Maps:*');
    for (const l of gmapsLinks) {
      lines.push(gmapsLinks.length === 1 ? l.url : `${l.label}: ${l.url}`);
    }
  }

  return lines.join('\n');
}

export { formatAddressLine };
