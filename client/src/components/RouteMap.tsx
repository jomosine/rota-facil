import { useEffect, useRef } from 'react';
import L from 'leaflet';

export interface MapStopMarker {
  id: number | string;
  order: number;
  name: string;
  addressLine: string;
  phone?: string;
  notes?: string;
  lat: number;
  lng: number;
  color: string;
  statusLabel?: string;
  dimmed?: boolean;
}

export interface MapDepotMarker {
  name: string;
  addressLine?: string;
  lat: number;
  lng: number;
}

export interface MapPolyline {
  points: [number, number][];
  color: string;
  dimmed?: boolean;
  dashed?: boolean;
  showArrows?: boolean;
}

export interface MapAvailablePin {
  id: number;
  name: string;
  addressLine: string;
  lat: number;
  lng: number;
}

export interface MapLegendItem {
  label: string;
  color: string;
  isSquare?: boolean;
  isDashed?: boolean;
}

interface RouteMapProps {
  depot?: MapDepotMarker | null;
  stops: MapStopMarker[];
  polylines: MapPolyline[];
  availablePins?: MapAvailablePin[];
  onToggleAvailablePin?: (id: number) => void;
  highlightedStopId?: number | string | null;
  focusStopRequest?: { id: number | string; seq: number } | null;
  onStopHover?: (id: number | string | null) => void;
  onStopClick?: (id: number | string) => void;
  legend?: MapLegendItem[];
  className?: string;
}

export function splitReturnPolyline(
  points: [number, number][],
  lastStop: { lat: number; lng: number }
): { delivery: [number, number][]; returnLeg: [number, number][] } {
  if (points.length < 3) {
    return { delivery: points, returnLeg: [] };
  }

  let bestIdx = points.length - 2;
  let bestDistSq = Infinity;

  for (let i = 1; i <= points.length - 2; i++) {
    const dLat = points[i][0] - lastStop.lat;
    const dLng = points[i][1] - lastStop.lng;
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq <= bestDistSq) {
      bestDistSq = distSq;
      bestIdx = i;
    }
  }

  return {
    delivery: points.slice(0, bestIdx + 1),
    returnLeg: points.slice(bestIdx),
  };
}

function getSegmentScreenAngle(p1: [number, number], p2: [number, number]): number {
  const midLatRad = ((p1[0] + p2[0]) / 2) * (Math.PI / 180);
  const dx = (p2[1] - p1[1]) * Math.cos(midLatRad);
  const dy = -(p2[0] - p1[0]);
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

function samplePolylineArrows(
  points: [number, number][],
  fractions: number[],
  excludePoints: Array<{ lat: number; lng: number }>
): Array<{ lat: number; lng: number; angleDeg: number }> {
  if (points.length < 2) return [];

  const cumLengths: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const dLat = points[i][0] - points[i - 1][0];
    const dLng = points[i][1] - points[i - 1][1];
    cumLengths.push(cumLengths[i - 1] + Math.hypot(dLat, dLng));
  }

  const totalLen = cumLengths[cumLengths.length - 1];
  if (totalLen <= 1e-6) return [];

  const minSqDistFromMarkers = 0.0012 * 0.0012;
  const arrows: Array<{ lat: number; lng: number; angleDeg: number }> = [];

  for (const frac of fractions) {
    const target = totalLen * frac;
    let segIdx = 0;
    while (segIdx < cumLengths.length - 2 && cumLengths[segIdx + 1] < target) {
      segIdx++;
    }

    const segStart = cumLengths[segIdx];
    const segEnd = cumLengths[segIdx + 1];
    const segLen = segEnd - segStart;
    const t = segLen > 1e-9 ? (target - segStart) / segLen : 0;

    const p1 = points[segIdx];
    const p2 = points[segIdx + 1];
    const lat = p1[0] + (p2[0] - p1[0]) * t;
    const lng = p1[1] + (p2[1] - p1[1]) * t;

    const tooClose = excludePoints.some((ex) => {
      const dLat = ex.lat - lat;
      const dLng = ex.lng - lng;
      return dLat * dLat + dLng * dLng < minSqDistFromMarkers;
    });
    if (tooClose) continue;

    arrows.push({
      lat,
      lng,
      angleDeg: getSegmentScreenAngle(p1, p2),
    });
  }

  return arrows;
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function RouteMap({
  depot,
  stops,
  polylines,
  availablePins = [],
  onToggleAvailablePin,
  highlightedStopId = null,
  focusStopRequest = null,
  onStopHover,
  onStopClick,
  legend = [],
  className = 'h-full w-full',
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const markersByIdRef = useRef<Map<string | number, { marker: L.Marker; baseZ: number }>>(
    new Map()
  );
  const lastBoundsKeyRef = useRef<string>('');
  const onStopHoverRef = useRef(onStopHover);
  const onStopClickRef = useRef(onStopClick);
  const onToggleAvailablePinRef = useRef(onToggleAvailablePin);

  onStopHoverRef.current = onStopHover;
  onStopClickRef.current = onStopClick;
  onToggleAvailablePinRef.current = onToggleAvailablePin;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [-23.55052, -46.633309],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      markersByIdRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    markersByIdRef.current.clear();
    const boundsPoints: [number, number][] = [];

    const excludeArrowPoints: Array<{ lat: number; lng: number }> = [
      ...(depot ? [{ lat: depot.lat, lng: depot.lng }] : []),
      ...stops.map((s) => ({ lat: s.lat, lng: s.lng })),
    ];

    // Figura e fundo: desenha primeiro rotas em segundo plano (dimmed) e depois as rotas em foco
    const orderedPolylines = [
      ...polylines.filter((p) => p.dimmed),
      ...polylines.filter((p) => !p.dimmed),
    ];

    for (const poly of orderedPolylines) {
      if (poly.points.length >= 2) {
        const lineColor = poly.color || '#009c3b';
        L.polyline(poly.points, {
          color: lineColor,
          weight: poly.dashed ? (poly.dimmed ? 2.5 : 4) : poly.dimmed ? 3 : 5.5,
          opacity: poly.dashed ? (poly.dimmed ? 0.2 : 0.72) : poly.dimmed ? 0.25 : 0.92,
          dashArray: poly.dashed ? '8, 8' : undefined,
        }).addTo(group);

        if (poly.showArrows !== false && !poly.dimmed) {
          const fractions = poly.dashed ? [0.35, 0.65] : [0.16, 0.32, 0.48, 0.64, 0.8];
          const arrows = samplePolylineArrows(poly.points, fractions, excludeArrowPoints);
          for (const arrow of arrows) {
            const arrowIcon = L.divIcon({
              className: 'custom-arrow-icon',
              html: `<svg width="16" height="16" viewBox="0 0 16 16" style="transform: rotate(${arrow.angleDeg.toFixed(1)}deg); filter: drop-shadow(0 1px 2px rgba(15,23,42,0.5));"><path d="M3 3 L13 8 L3 13 L5.8 8 Z" fill="#ffffff" stroke="${escapeHtml(lineColor)}" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
              iconSize: [16, 16],
              iconAnchor: [8, 8],
            });
            L.marker([arrow.lat, arrow.lng], {
              icon: arrowIcon,
              interactive: false,
              zIndexOffset: 350,
            }).addTo(group);
          }
        }

        for (const pt of poly.points) {
          boundsPoints.push(pt);
        }
      }
    }

    for (const avail of availablePins) {
      const icon = L.divIcon({
        className: 'custom-pin-icon',
        html: `<div class="custom-available-badge" title="${escapeHtml(avail.name)}"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      const marker = L.marker([avail.lat, avail.lng], { icon }).addTo(group);
      marker.bindTooltip(`${avail.name} (clique para incluir)`, { direction: 'top', offset: [0, -8] });
      marker.on('click', () => onToggleAvailablePinRef.current?.(avail.id));
      boundsPoints.push([avail.lat, avail.lng]);
    }

    if (depot) {
      const depotIcon = L.divIcon({
        className: 'custom-pin-icon',
        html: `<div class="custom-depot-badge">D</div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });
      const marker = L.marker([depot.lat, depot.lng], { icon: depotIcon, zIndexOffset: 900 }).addTo(
        group
      );
      marker.bindPopup(
        `<div style="min-width:180px">
          <div class="map-popup-title" style="margin-bottom:2px;">Depósito / Saída</div>
          <div class="map-popup-meta" style="font-size:12px;">${escapeHtml(depot.name)}</div>
          ${depot.addressLine ? `<div class="map-popup-sub" style="margin-top:2px;">${escapeHtml(depot.addressLine)}</div>` : ''}
        </div>`
      );
      boundsPoints.push([depot.lat, depot.lng]);
    }

    const orderedStops = [
      ...stops.filter((s) => s.dimmed),
      ...stops.filter((s) => !s.dimmed),
    ];

    for (const stop of orderedStops) {
      const baseZ = (stop.dimmed ? 200 : 500) + stop.order;
      const icon = L.divIcon({
        className: `custom-pin-icon${stop.dimmed ? ' custom-pin-dimmed' : ''}`,
        html: `<div class="custom-pin-badge" style="background-color:${escapeHtml(stop.color || '#009c3b')}">${stop.order}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
      const marker = L.marker([stop.lat, stop.lng], { icon, zIndexOffset: baseZ }).addTo(group);

      const wazeUrl = `https://waze.com/ul?ll=${stop.lat},${stop.lng}&navigate=yes`;
      const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${stop.lat},${stop.lng}`;

      marker.bindPopup(
        `<div style="min-width:210px;line-height:1.4">
          <div class="map-popup-title">#${stop.order} — ${escapeHtml(stop.name)}</div>
          ${stop.statusLabel ? `<div class="map-popup-meta">Status: ${escapeHtml(stop.statusLabel)}</div>` : ''}
          <div class="map-popup-sub">${escapeHtml(stop.addressLine)}</div>
          ${stop.phone ? `<div class="map-popup-meta" style="margin-top:3px;">Tel: ${escapeHtml(stop.phone)}</div>` : ''}
          ${stop.notes ? `<div class="map-popup-notes">Obs: ${escapeHtml(stop.notes)}</div>` : ''}
          <div style="display:flex;gap:8px;margin-top:8px;font-size:12px;font-weight:600;">
            <a href="${mapsUrl}" target="_blank" rel="noreferrer" style="color:#60a5fa;text-decoration:none;">Google Maps</a>
            <a href="${wazeUrl}" target="_blank" rel="noreferrer" style="color:#38bdf8;text-decoration:none;">Waze</a>
          </div>
        </div>`
      );

      marker.on('mouseover', () => onStopHoverRef.current?.(stop.id));
      marker.on('mouseout', () => onStopHoverRef.current?.(null));
      marker.on('click', () => onStopClickRef.current?.(stop.id));

      markersByIdRef.current.set(stop.id, { marker, baseZ });
      boundsPoints.push([stop.lat, stop.lng]);
    }

    const boundsKey = [
      depot ? `D:${depot.lat.toFixed(5)},${depot.lng.toFixed(5)}` : 'D:none',
      ...stops.map((s) => `S:${s.id}:${s.lat.toFixed(5)},${s.lng.toFixed(5)}`),
      ...polylines.map((p) => `P:${p.points.length}:${p.points[0]?.[0] ?? 0}`),
      ...availablePins.map((a) => `A:${a.id}`),
    ].join('|');

    if (boundsKey !== lastBoundsKeyRef.current) {
      lastBoundsKeyRef.current = boundsKey;
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 14);
      } else if (boundsPoints.length > 1) {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [44, 44], maxZoom: 15 });
      }
    }
  }, [depot, stops, polylines, availablePins]);

  useEffect(() => {
    for (const [id, entry] of markersByIdRef.current.entries()) {
      const el = entry.marker.getElement();
      const isHighlighted = highlightedStopId !== null && id === highlightedStopId;
      if (el) {
        el.classList.toggle('custom-pin-highlighted', isHighlighted);
      }
      entry.marker.setZIndexOffset(isHighlighted ? 1200 : entry.baseZ);
    }
  }, [highlightedStopId, stops]);

  useEffect(() => {
    if (!focusStopRequest || !mapRef.current) return;
    const entry = markersByIdRef.current.get(focusStopRequest.id);
    if (!entry) return;
    mapRef.current.panTo(entry.marker.getLatLng(), { animate: true });
    entry.marker.openPopup();
  }, [focusStopRequest]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className={className} />
      {legend.length > 0 && (
        <div className="pointer-events-none absolute bottom-4 left-4 z-[400] max-w-[300px] rounded-xl border border-slate-200 dark:border-br-navy-border bg-white/95 dark:bg-br-navy-card/95 px-3 py-2 shadow-lg backdrop-blur-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {legend.map((item, idx) => (
              <div
                key={idx}
                className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200"
              >
                {item.isDashed ? (
                  <span
                    className="inline-block w-4 shrink-0 border-t-2 border-dashed"
                    style={{ borderColor: item.color }}
                  />
                ) : (
                  <span
                    className={`inline-block shrink-0 ${item.isSquare ? 'h-3 w-3 rounded-[3px]' : 'h-2.5 w-2.5 rounded-full'}`}
                    style={{ backgroundColor: item.color }}
                  />
                )}
                <span className="truncate max-w-[150px]">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
