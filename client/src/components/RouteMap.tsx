import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Play, Square } from 'lucide-react';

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
  pulsing?: boolean;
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
  onStopDragEnd?: (id: number | string, lat: number, lng: number) => void;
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

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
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
  onStopDragEnd,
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
  const lastRouteAnimKeyRef = useRef<string>('');
  const onStopHoverRef = useRef(onStopHover);
  const onStopClickRef = useRef(onStopClick);
  const onStopDragEndRef = useRef(onStopDragEnd);
  const onToggleAvailablePinRef = useRef(onToggleAvailablePin);

  const [simulating, setSimulating] = useState(false);
  const [simProgressPct, setSimProgressPct] = useState(0);
  const simMarkerRef = useRef<L.Marker | null>(null);
  const simRafRef = useRef<number | null>(null);

  onStopHoverRef.current = onStopHover;
  onStopClickRef.current = onStopClick;
  onStopDragEndRef.current = onStopDragEnd;
  onToggleAvailablePinRef.current = onToggleAvailablePin;

  const activeSimPoints = useMemo<[number, number][]>(() => {
    const activeLines = polylines.filter((p) => !p.dimmed && p.points.length >= 2);
    const merged: [number, number][] = [];
    for (const line of activeLines) {
      for (const pt of line.points) {
        const last = merged[merged.length - 1];
        if (!last || last[0] !== pt[0] || last[1] !== pt[1]) {
          merged.push(pt);
        }
      }
    }
    return merged;
  }, [polylines]);

  const activeStops = useMemo(() => stops.filter((s) => !s.dimmed), [stops]);

  function stopSimulation() {
    if (simRafRef.current !== null) {
      cancelAnimationFrame(simRafRef.current);
      simRafRef.current = null;
    }
    if (simMarkerRef.current) {
      simMarkerRef.current.remove();
      simMarkerRef.current = null;
    }
    setSimulating(false);
    setSimProgressPct(0);
    onStopHoverRef.current?.(null);
  }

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
      if (simRafRef.current !== null) {
        cancelAnimationFrame(simRafRef.current);
        simRafRef.current = null;
      }
      if (simMarkerRef.current) {
        simMarkerRef.current.remove();
        simMarkerRef.current = null;
      }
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

    // Se a rota ativa mudar durante simulação, encerra a simulação anterior
    stopSimulation();

    group.clearLayers();
    markersByIdRef.current.clear();
    const boundsPoints: [number, number][] = [];
    const reducedMotion = prefersReducedMotion();

    const routeAnimKey = [
      ...polylines
        .filter((p) => !p.dimmed)
        .map((p) => `${p.points.length}:${p.points[0]?.[0] ?? 0}:${p.points[p.points.length - 1]?.[0] ?? 0}`),
      ...stops.filter((s) => !s.dimmed).map((s) => `${s.id}:${s.order}`),
    ].join('|');
    const isNewRouteAnim = Boolean(routeAnimKey) && routeAnimKey !== lastRouteAnimKeyRef.current;
    lastRouteAnimKeyRef.current = routeAnimKey;

    const excludeArrowPoints: Array<{ lat: number; lng: number }> = [
      ...(depot ? [{ lat: depot.lat, lng: depot.lng }] : []),
      ...stops.map((s) => ({ lat: s.lat, lng: s.lng })),
    ];

    // Figura e fundo: desenha primeiro rotas em segundo plano (dimmed) e depois as rotas em foco
    const orderedPolylines = [
      ...polylines.filter((p) => p.dimmed),
      ...polylines.filter((p) => !p.dimmed),
    ];

    const cleanupTimers: number[] = [];

    for (const poly of orderedPolylines) {
      if (poly.points.length >= 2) {
        const lineColor = poly.color || '#009c3b';
        const lineLayer = L.polyline(poly.points, {
          color: lineColor,
          weight: poly.dashed ? (poly.dimmed ? 2.5 : 4) : poly.dimmed ? 3 : 5.5,
          opacity: poly.dashed ? (poly.dimmed ? 0.2 : 0.72) : poly.dimmed ? 0.25 : 0.92,
          dashArray: poly.dashed ? '8, 8' : undefined,
        }).addTo(group);

        // Traçado animado nas ruas quando entra uma nova rota sólida ativa
        if (isNewRouteAnim && !poly.dimmed && !poly.dashed && !reducedMotion) {
          const pathEl = lineLayer.getElement() as SVGPathElement | undefined;
          if (pathEl && typeof pathEl.getTotalLength === 'function') {
            const totalLength = pathEl.getTotalLength();
            if (totalLength > 0) {
              pathEl.style.strokeDasharray = `${totalLength}`;
              pathEl.style.strokeDashoffset = `${totalLength}`;
              pathEl.getBoundingClientRect();
              pathEl.style.transition = 'stroke-dashoffset 750ms cubic-bezier(0.22, 1, 0.36, 1)';
              pathEl.style.strokeDashoffset = '0';
              const timerId = window.setTimeout(() => {
                pathEl.style.transition = '';
                pathEl.style.strokeDasharray = '';
                pathEl.style.strokeDashoffset = '';
              }, 800);
              cleanupTimers.push(timerId);
            }
          }
        }

        // Fluxo contínuo sobre a rota ativa
        if (!poly.dimmed && !poly.dashed && !reducedMotion) {
          L.polyline(poly.points, {
            color: '#ffffff',
            weight: 2.2,
            opacity: 0.55,
            dashArray: '6, 16',
            interactive: false,
            className: 'route-flow-overlay',
          }).addTo(group);
        }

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
      const pinColor = escapeHtml(stop.color || '#009c3b');
      const popStyle =
        isNewRouteAnim && !stop.dimmed && !reducedMotion
          ? `animation-delay:${Math.min(stop.order * 45, 500)}ms;`
          : '';
      const popClass = isNewRouteAnim && !stop.dimmed && !reducedMotion ? ' custom-pin-pop' : '';
      const pulseHtml =
        stop.pulsing && !reducedMotion
          ? `<span class="custom-pin-pulse-ring" style="background-color:${pinColor}"></span>`
          : '';

      const icon = L.divIcon({
        className: `custom-pin-icon${stop.dimmed ? ' custom-pin-dimmed' : ''}`,
        html: `<div class="custom-pin-wrapper${popClass}" style="${popStyle}">${pulseHtml}<div class="custom-pin-badge" style="background-color:${pinColor}">${stop.order}</div></div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
      const marker = L.marker([stop.lat, stop.lng], {
        icon,
        zIndexOffset: baseZ,
        draggable: Boolean(onStopDragEndRef.current) && !stop.dimmed,
      }).addTo(group);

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
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onStopDragEndRef.current?.(
          stop.id,
          Number(pos.lat.toFixed(6)),
          Number(pos.lng.toFixed(6))
        );
      });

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
      const hadPreviousBounds = Boolean(lastBoundsKeyRef.current);
      lastBoundsKeyRef.current = boundsKey;
      if (boundsPoints.length === 1) {
        if (hadPreviousBounds && !reducedMotion) {
          map.flyTo(boundsPoints[0], 14, { duration: 0.85 });
        } else {
          map.setView(boundsPoints[0], 14);
        }
      } else if (boundsPoints.length > 1) {
        const bounds = L.latLngBounds(boundsPoints);
        if (hadPreviousBounds && !reducedMotion) {
          map.flyToBounds(bounds, { padding: [44, 44], maxZoom: 15, duration: 0.85 });
        } else {
          map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15 });
        }
      }
    }

    return () => {
      cleanupTimers.forEach((id) => clearTimeout(id));
    };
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
    if (prefersReducedMotion()) {
      mapRef.current.panTo(entry.marker.getLatLng(), { animate: false });
    } else {
      mapRef.current.flyTo(
        entry.marker.getLatLng(),
        Math.max(mapRef.current.getZoom(), 14),
        { duration: 0.65 }
      );
    }
    entry.marker.openPopup();
  }, [focusStopRequest]);

  function startSimulation() {
    const map = mapRef.current;
    if (!map || activeSimPoints.length < 2) return;

    stopSimulation();

    const cumLengths: number[] = [0];
    for (let i = 1; i < activeSimPoints.length; i++) {
      const dLat = activeSimPoints[i][0] - activeSimPoints[i - 1][0];
      const dLng = activeSimPoints[i][1] - activeSimPoints[i - 1][1];
      cumLengths.push(cumLengths[i - 1] + Math.hypot(dLat, dLng));
    }
    const totalLength = cumLengths[cumLengths.length - 1];
    if (totalLength <= 1e-9) return;

    const vehicleIcon = L.divIcon({
      className: 'custom-pin-icon',
      html: `<div class="custom-sim-vehicle-badge"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg></div>`,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    });

    const marker = L.marker(activeSimPoints[0], {
      icon: vehicleIcon,
      interactive: false,
      zIndexOffset: 1400,
    }).addTo(map);
    simMarkerRef.current = marker;
    setSimulating(true);
    setSimProgressPct(0);

    const durationMs = Math.min(10000, Math.max(4500, activeSimPoints.length * 16));
    const startTime = performance.now();
    let lastHighlighted: number | string | null = null;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const targetLen = totalLength * progress;

      let segIdx = 0;
      while (segIdx < cumLengths.length - 2 && cumLengths[segIdx + 1] < targetLen) {
        segIdx++;
      }

      const segStart = cumLengths[segIdx];
      const segEnd = cumLengths[segIdx + 1];
      const segSpan = segEnd - segStart;
      const t = segSpan > 1e-9 ? (targetLen - segStart) / segSpan : 0;

      const p1 = activeSimPoints[segIdx];
      const p2 = activeSimPoints[segIdx + 1];
      const lat = p1[0] + (p2[0] - p1[0]) * t;
      const lng = p1[1] + (p2[1] - p1[1]) * t;

      marker.setLatLng([lat, lng]);
      setSimProgressPct(Math.round(progress * 100));

      let nearStopId: number | string | null = null;
      let bestDistSq = 0.0014 * 0.0014;
      for (const s of activeStops) {
        const dLat = s.lat - lat;
        const dLng = s.lng - lng;
        const distSq = dLat * dLat + dLng * dLng;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          nearStopId = s.id;
        }
      }

      if (nearStopId !== lastHighlighted) {
        lastHighlighted = nearStopId;
        onStopHoverRef.current?.(nearStopId);
      }

      if (progress < 1) {
        simRafRef.current = requestAnimationFrame(tick);
      } else {
        window.setTimeout(() => {
          stopSimulation();
        }, 650);
      }
    };

    simRafRef.current = requestAnimationFrame(tick);
  }

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className={className} />

      {activeSimPoints.length >= 2 && (
        <div className="absolute top-4 right-4 z-[400]">
          <button
            type="button"
            onClick={simulating ? stopSimulation : startSimulation}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold shadow-lg transition-all active:scale-[0.97] cursor-pointer ${
              simulating
                ? 'bg-br-blue text-white border border-br-yellow'
                : 'bg-br-green hover:bg-br-green-dark text-white border border-white/20'
            }`}
          >
            {simulating ? (
              <>
                <Square className="h-3.5 w-3.5 fill-current text-br-yellow" />
                Parar Simulação ({simProgressPct}%)
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current text-br-yellow" />
                Simular Trajeto
              </>
            )}
          </button>
        </div>
      )}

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
