import { useEffect, useRef } from 'react';
import L from 'leaflet';

interface PinPickerMapProps {
  lat: number | null;
  lng: number | null;
  onChange: (lat: number, lng: number) => void;
}

export function PinPickerMap({ lat, lng, onChange }: PinPickerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialLat = lat ?? -23.55052;
    const initialLng = lng ?? -46.633309;

    const map = L.map(containerRef.current, {
      center: [initialLat, initialLng],
      zoom: lat !== null && lng !== null ? 16 : 11,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      onChangeRef.current(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    });

    mapRef.current = map;
    setTimeout(() => map.invalidateSize(), 120);

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (lat === null || lng === null) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }

    const icon = L.divIcon({
      className: 'custom-pin-icon',
      html: `<div class="custom-pin-badge" style="background-color:#009c3b">★</div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
    });

    if (!markerRef.current) {
      const marker = L.marker([lat, lng], { icon, draggable: true }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onChangeRef.current(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng([lat, lng]);
    }

    map.setView([lat, lng], Math.max(map.getZoom(), 15));
  }, [lat, lng]);

  return (
    <div className="space-y-1.5">
      <div
        ref={containerRef}
        className="h-56 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-hidden"
      />
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Dica: clique em qualquer ponto do mapa ou arraste o pino para ajustar manualmente a posição.
      </p>
    </div>
  );
}
