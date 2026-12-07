import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  GripVertical,
  Loader2,
  Navigation,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { api } from '../api';
import { AnimatedNumber } from '../components/AnimatedNumber';
import {
  RouteMap,
  splitReturnPolyline,
  type MapAvailablePin,
  type MapLegendItem,
  type MapPolyline,
  type MapStopMarker,
} from '../components/RouteMap';
import { useToast } from '../components/Toast';
import type { Address, Driver, PlannedRoute } from '../types';
import { formatAddressLine, formatDistance, formatDuration } from '../utils/format';
import { buildGoogleMapsLegs, buildWazeUrl, buildWhatsAppRouteText } from '../utils/navigationLinks';

interface PlannerPageProps {
  onRouteSaved: (routeId: number) => void;
}

export function PlannerPage({ onRouteSaved }: PlannerPageProps) {
  const toast = useToast();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const [depotId, setDepotId] = useState<number | ''>('');
  const [selectedDriverIds, setSelectedDriverIds] = useState<number[]>([]);
  const [selectedAddressIds, setSelectedAddressIds] = useState<number[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [optimize, setOptimize] = useState(true);
  const [returnToDepot, setReturnToDepot] = useState(true);

  const [panelMode, setPanelMode] = useState<'config' | 'result'>('config');
  const [plannedRoutes, setPlannedRoutes] = useState<PlannedRoute[]>([]);
  const [activeRouteIdx, setActiveRouteIdx] = useState(0);
  const [hoveredStopId, setHoveredStopId] = useState<string | null>(null);
  const [focusStopRequest, setFocusStopRequest] = useState<{ id: string; seq: number } | null>(
    null
  );
  const [draggedStopIdx, setDraggedStopIdx] = useState<number | null>(null);
  const [dragOverStopIdx, setDragOverStopIdx] = useState<number | null>(null);
  const stopCardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const [routeBaseName, setRouteBaseName] = useState(
    () => `Entregas ${new Date().toLocaleDateString('pt-BR')}`
  );
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [planning, setPlanning] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    async function load() {
      setLoadingData(true);
      try {
        const [addrList, driverList] = await Promise.all([api.getAddresses(), api.getDrivers()]);
        setAddresses(addrList);
        setDrivers(driverList);

        const firstDepot = addrList.find((a) => a.is_depot && a.lat !== null && a.lng !== null);
        if (firstDepot) setDepotId(firstDepot.id);
        if (driverList.length > 0) setSelectedDriverIds([driverList[0].id]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao carregar cadastros.');
      } finally {
        setLoadingData(false);
      }
    }
    void load();
  }, []);

  const geocodedAddresses = useMemo(
    () => addresses.filter((a) => a.lat !== null && a.lng !== null),
    [addresses]
  );

  const depots = useMemo(() => geocodedAddresses, [geocodedAddresses]);

  const deliveryCandidates = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return geocodedAddresses.filter((a) => {
      if (a.id === depotId) return false;
      if (!term) return true;
      return (
        a.name.toLowerCase().includes(term) ||
        a.street.toLowerCase().includes(term) ||
        a.neighborhood.toLowerCase().includes(term) ||
        a.city.toLowerCase().includes(term)
      );
    });
  }, [geocodedAddresses, depotId, searchTerm]);

  const selectedDepot = useMemo(
    () => geocodedAddresses.find((a) => a.id === depotId) || null,
    [geocodedAddresses, depotId]
  );

  function toggleAddress(id: number) {
    setSelectedAddressIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function toggleDriver(id: number) {
    setSelectedDriverIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function toggleSelectAllVisible() {
    const visibleIds = deliveryCandidates.map((a) => a.id);
    const allSelected = visibleIds.every((id) => selectedAddressIds.includes(id));
    if (allSelected) {
      setSelectedAddressIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedAddressIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  }

  async function handlePlan() {
    if (!depotId) {
      setError('Selecione um ponto de partida (depósito).');
      return;
    }
    if (selectedAddressIds.length === 0) {
      setError('Selecione pelo menos um endereço de entrega.');
      return;
    }
    setError('');
    setPlanning(true);
    try {
      const res = await api.planRoutes({
        depotId: Number(depotId),
        addressIds: selectedAddressIds,
        driverIds: selectedDriverIds,
        returnToDepot,
        optimize,
      });
      setPlannedRoutes(res.routes);
      setActiveRouteIdx(0);
      setPanelMode('result');
      toast.success(
        res.routes.length > 1
          ? `${res.routes.length} rotas traçadas e otimizadas!`
          : 'Rota traçada e otimizada!'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao traçar rota.');
    } finally {
      setPlanning(false);
    }
  }

  async function reorderStop(routeIdx: number, fromIdx: number, toIdx: number) {
    const targetRoute = plannedRoutes[routeIdx];
    if (!targetRoute || !depotId) return;
    if (toIdx < 0 || toIdx >= targetRoute.stops.length || fromIdx === toIdx) return;

    const reordered = [...targetRoute.stops];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);

    setRecalculating(true);
    try {
      const updated = await api.recalculateRoute({
        depotId: Number(depotId),
        stopAddressIds: reordered.map((s) => s.id),
        driverId: targetRoute.driver?.id ?? null,
        returnToDepot,
      });
      setPlannedRoutes((prev) => prev.map((r, idx) => (idx === routeIdx ? updated : r)));
      toast.info('Ordem atualizada e rota recalculada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao recalcular ordem.');
    } finally {
      setRecalculating(false);
    }
  }

  async function moveStop(routeIdx: number, stopIdx: number, direction: -1 | 1) {
    await reorderStop(routeIdx, stopIdx, stopIdx + direction);
  }

  async function handleSaveRoutes() {
    if (plannedRoutes.length === 0 || !selectedDepot) return;
    setSaving(true);
    setError('');
    try {
      const payload = plannedRoutes.map((r, idx) => {
        const suffix =
          plannedRoutes.length > 1
            ? ` — ${r.driver ? r.driver.name : `Rota ${idx + 1}`}`
            : '';
        return {
          name: `${routeBaseName.trim() || 'Rota'}${suffix}`,
          scheduled_date: scheduledDate,
          driver_id: r.driver?.id ?? null,
          depot_id: selectedDepot.id,
          return_to_depot: r.returnToDepot,
          total_distance_m: r.totalDistanceM,
          total_duration_s: r.totalDurationS,
          polyline: r.polyline,
          stops: r.stops.map((s) => ({
            address_id: s.id,
            stop_order: s.stopOrder,
            recipient_name: s.name,
            full_address: formatAddressLine(s),
            phone: s.phone,
            notes: s.notes,
            lat: s.lat!,
            lng: s.lng!,
            leg_distance_m: s.legDistanceM,
            leg_duration_s: s.legDurationS,
          })),
        };
      });

      const res = await api.saveRoutes(payload);
      if (res.createdIds.length > 0) {
        toast.success(
          res.createdIds.length > 1
            ? `${res.createdIds.length} rotas salvas com sucesso!`
            : 'Rota salva com sucesso!'
        );
        onRouteSaved(res.createdIds[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar rotas.');
    } finally {
      setSaving(false);
    }
  }

  function handleCopyWhatsApp(route: PlannedRoute, idx: number) {
    if (!selectedDepot) return;
    const text = buildWhatsAppRouteText({
      routeName:
        plannedRoutes.length > 1 && route.driver
          ? `${routeBaseName} — ${route.driver.name}`
          : routeBaseName,
      scheduledDate,
      driverName: route.driver?.name,
      depotName: selectedDepot.name,
      depotLat: selectedDepot.lat,
      depotLng: selectedDepot.lng,
      totalDistanceM: route.totalDistanceM,
      totalDurationS: route.totalDurationS,
      returnToDepot: route.returnToDepot,
      stops: route.stops.map((s) => ({
        stopOrder: s.stopOrder,
        name: s.name,
        addressLine: formatAddressLine(s),
        phone: s.phone,
        notes: s.notes,
        lat: s.lat!,
        lng: s.lng!,
      })),
    });

    void navigator.clipboard.writeText(text);
    setCopiedIdx(idx);
    toast.success('Roteiro copiado para enviar no WhatsApp!');
    setTimeout(() => setCopiedIdx(null), 2200);
  }

  const mapPolylines: MapPolyline[] = plannedRoutes.flatMap((r, idx) => {
    const color = r.driver?.color || '#009c3b';
    const dimmed = plannedRoutes.length > 1 && idx !== activeRouteIdx;
    if (r.returnToDepot && r.stops.length > 0) {
      const lastStop = r.stops[r.stops.length - 1];
      const { delivery, returnLeg } = splitReturnPolyline(r.polyline, {
        lat: lastStop.lat!,
        lng: lastStop.lng!,
      });
      const result: MapPolyline[] = [{ points: delivery, color, dimmed }];
      if (returnLeg.length >= 2) {
        result.push({ points: returnLeg, color, dimmed, dashed: true });
      }
      return result;
    }
    return [{ points: r.polyline, color, dimmed }];
  });

  const mapStops: MapStopMarker[] = plannedRoutes.flatMap((r, idx) =>
    r.stops.map((s) => ({
      id: `${idx}-${s.id}`,
      order: s.stopOrder,
      name: s.name,
      addressLine: formatAddressLine(s),
      phone: s.phone,
      notes: s.notes,
      lat: s.lat!,
      lng: s.lng!,
      color: r.driver?.color || '#009c3b',
      dimmed: plannedRoutes.length > 1 && idx !== activeRouteIdx,
    }))
  );

  const availablePins: MapAvailablePin[] = useMemo(() => {
    const routedIds = new Set(plannedRoutes.flatMap((r) => r.stops.map((s) => s.id)));
    return deliveryCandidates
      .filter((a) => !routedIds.has(a.id))
      .map((a) => ({
        id: a.id,
        name: a.name,
        addressLine: formatAddressLine(a),
        lat: a.lat!,
        lng: a.lng!,
      }));
  }, [deliveryCandidates, plannedRoutes]);

  const mapLegend: MapLegendItem[] = useMemo(() => {
    const items: MapLegendItem[] = [];
    if (selectedDepot) {
      items.push({ label: 'Depósito', color: '#002776', isSquare: true });
    }
    if (plannedRoutes.length > 0) {
      plannedRoutes.forEach((r, idx) => {
        items.push({
          label: r.driver ? r.driver.name : `Rota ${idx + 1}`,
          color: r.driver?.color || '#009c3b',
        });
      });
      const active = plannedRoutes[activeRouteIdx];
      if (active?.returnToDepot) {
        items.push({
          label: 'Retorno ao depósito',
          color: active.driver?.color || '#009c3b',
          isDashed: true,
        });
      }
    } else if (availablePins.length > 0) {
      items.push({ label: 'Disponível (clique p/ incluir)', color: '#64748b' });
    }
    return items;
  }, [selectedDepot, plannedRoutes, activeRouteIdx, availablePins.length]);

  function handleMapStopClick(rawId: number | string) {
    const idStr = String(rawId);
    const dashIdx = idStr.indexOf('-');
    if (dashIdx > 0) {
      const routeIdx = Number(idStr.slice(0, dashIdx));
      if (Number.isInteger(routeIdx) && routeIdx >= 0 && routeIdx < plannedRoutes.length) {
        setActiveRouteIdx(routeIdx);
      }
    }
    setPanelMode('result');
    setHoveredStopId(idStr);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        stopCardRefs.current.get(idStr)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });
  }

  const activeRoute = plannedRoutes[activeRouteIdx] || null;
  const activeRouteColor = activeRoute?.driver?.color || '#009c3b';
  const gmapsLinks =
    activeRoute && selectedDepot
      ? buildGoogleMapsLegs(
          selectedDepot,
          activeRoute.stops.map((s) => ({ lat: s.lat!, lng: s.lng! })),
          activeRoute.returnToDepot
        )
      : [];

  if (loadingData) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-br-green" />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col lg:flex-row overflow-hidden">
      {/* Painel Esquerdo */}
      <div className="w-full lg:w-[470px] shrink-0 flex flex-col border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card overflow-hidden">
        {/* Cabeçalho e Abas de Etapa (Região Comum) */}
        <div className="shrink-0 border-b border-slate-200 dark:border-br-navy-border p-4 space-y-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Traçador de Rotas</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Configure a saída e visualize a sequência otimizada no mapa.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-br-navy p-1">
            <button
              type="button"
              onClick={() => setPanelMode('config')}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                panelMode === 'config'
                  ? 'bg-white dark:bg-br-navy-card text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              1. Configurar
              <span className="rounded-full bg-br-yellow px-1.5 py-0.5 text-[10px] font-bold text-br-blue">
                {selectedAddressIds.length}
              </span>
            </button>

            <button
              type="button"
              disabled={plannedRoutes.length === 0}
              onClick={() => setPanelMode('result')}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                panelMode === 'result'
                  ? 'bg-white dark:bg-br-navy-card text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              2. Rota Traçada
              {plannedRoutes.length > 0 && (
                <span className="rounded-full bg-br-green px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {plannedRoutes.length}
                </span>
              )}
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
        </div>

        {/* Conteúdo da Etapa */}
        {panelMode === 'config' ? (
          <div key="config" className="flex-1 overflow-y-auto p-4 space-y-4 animate-page-enter">
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-br-navy-border bg-slate-50/70 dark:bg-br-navy/50 p-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Ponto de Partida (Depósito)
                </label>
                <select
                  value={depotId}
                  onChange={(e) => setDepotId(e.target.value ? Number(e.target.value) : '')}
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                >
                  <option value="">Selecione o local de saída...</option>
                  {depots.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.is_depot ? '[Depósito] ' : ''}
                      {d.name} — {d.city}/{d.state}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Motoristas ({selectedDriverIds.length} selecionado
                    {selectedDriverIds.length === 1 ? '' : 's'})
                  </label>
                  <span className="text-[11px] text-slate-400">Opcional: divide rotas</span>
                </div>
                {drivers.length === 0 ? (
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Nenhum motorista cadastrado (usará rota única).
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {drivers.map((d) => {
                      const selected = selectedDriverIds.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => toggleDriver(d.id)}
                          style={
                            selected
                              ? {
                                  borderColor: d.color,
                                  backgroundColor: `${d.color}20`,
                                }
                              : undefined
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all ${
                            selected
                              ? 'text-slate-900 dark:text-white shadow-xs'
                              : 'border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: d.color }}
                          />
                          {d.name}
                          {selected && (
                            <Check className="h-3 w-3 shrink-0" style={{ color: d.color }} />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={optimize}
                    onChange={(e) => setOptimize(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-br-green"
                  />
                  Otimizar ordem (menor trajeto)
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={returnToDepot}
                    onChange={(e) => setReturnToDepot(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-br-green"
                  />
                  Retornar ao depósito
                </label>
              </div>
            </div>

            {/* Lista de endereços */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Endereços de Entrega ({selectedAddressIds.length}/{deliveryCandidates.length})
                </span>
                <button
                  type="button"
                  onClick={toggleSelectAllVisible}
                  className="text-xs font-semibold text-br-green dark:text-br-yellow hover:opacity-80"
                >
                  {deliveryCandidates.length > 0 &&
                  deliveryCandidates.every((a) => selectedAddressIds.includes(a.id))
                    ? 'Desmarcar todos'
                    : 'Selecionar todos'}
                </button>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Filtrar endereços..."
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy py-1.5 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                />
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-br-navy-border rounded-xl border border-slate-200 dark:border-br-navy-border">
                {deliveryCandidates.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                    Nenhum endereço com coordenadas disponível.
                  </div>
                ) : (
                  deliveryCandidates.map((addr) => {
                    const checked = selectedAddressIds.includes(addr.id);
                    return (
                      <label
                        key={addr.id}
                        className={`flex items-start gap-3 px-3 py-2.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5 ${
                          checked ? 'bg-emerald-50/60 dark:bg-emerald-950/30' : ''
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAddress(addr.id)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-br-green"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {addr.name}
                          </div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {formatAddressLine(addr)}
                          </div>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        ) : (
          activeRoute && (
            <div key="result" className="flex flex-1 flex-col overflow-hidden animate-page-enter">
              {/* Resumo Fixo no Topo */}
              <div className="shrink-0 border-b border-slate-200 dark:border-br-navy-border p-4 space-y-3 bg-white dark:bg-br-navy-card">
                {plannedRoutes.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {plannedRoutes.map((r, idx) => {
                      const color = r.driver?.color || '#009c3b';
                      const active = activeRouteIdx === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveRouteIdx(idx)}
                          style={
                            active
                              ? { borderColor: color, backgroundColor: `${color}1f` }
                              : undefined
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all ${
                            active
                              ? 'text-slate-900 dark:text-white shadow-xs'
                              : 'border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/10'
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: color }}
                          />
                          {r.driver ? r.driver.name : `Rota ${idx + 1}`} ({r.stops.length})
                        </button>
                      );
                    })}
                  </div>
                )}

                {activeRoute.fallback && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      O servidor OSRM está indisponível no momento. Traçado estimado em linha reta
                      (modo contingência).
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-br-blue dark:bg-[#081b44] border border-br-blue-light/40 p-3 text-white">
                  <div>
                    <div className="text-[10px] uppercase text-blue-200">Paradas</div>
                    <div className="text-base font-bold text-br-yellow">
                      <AnimatedNumber value={activeRoute.stops.length} />
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-blue-200">Distância</div>
                    <div className="text-base font-bold">
                      <AnimatedNumber
                        value={activeRoute.totalDistanceM}
                        format={(n) => formatDistance(n)}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-blue-200">Tempo Est.</div>
                    <div className="text-base font-bold">
                      <AnimatedNumber
                        value={activeRoute.totalDurationS}
                        format={(n) => formatDuration(n)}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {gmapsLinks.map((link, lIdx) => (
                    <a
                      key={lIdx}
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3 py-2 text-xs font-semibold text-br-blue dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {link.label}
                    </a>
                  ))}

                  <button
                    type="button"
                    onClick={() => handleCopyWhatsApp(activeRoute, activeRouteIdx)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-2 text-xs font-semibold text-br-green-dark dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
                  >
                    {copiedIdx === activeRouteIdx ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        WhatsApp
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Timeline Rolável */}
              <div className="flex-1 overflow-y-auto p-4 space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                  <span>Linha do Tempo da Rota</span>
                  {recalculating && (
                    <span className="inline-flex items-center gap-1 text-br-green dark:text-br-yellow">
                      <Loader2 className="h-3 w-3 animate-spin" /> Recalculando...
                    </span>
                  )}
                </div>

                {/* Nó Saída */}
                {selectedDepot && (
                  <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-br-navy-border bg-slate-50 dark:bg-br-navy/60 px-3 py-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-br-blue border border-br-yellow/70 text-[11px] font-extrabold text-white">
                      D
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Saída
                      </div>
                      <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {selectedDepot.name}
                      </div>
                    </div>
                  </div>
                )}

                {activeRoute.stops.map((stop, sIdx) => {
                  const markerKey = `${activeRouteIdx}-${stop.id}`;
                  const isHighlighted = hoveredStopId === markerKey;
                  return (
                    <div key={stop.id}>
                      {/* Conector de trecho */}
                      <div
                        className="ml-5 border-l-2 pl-4 py-1.5"
                        style={{ borderColor: activeRouteColor }}
                      >
                        <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-br-navy px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          ↓ {formatDistance(stop.legDistanceM)} • {formatDuration(stop.legDurationS)}
                        </span>
                      </div>

                      {/* Card da parada (com Drag & Drop) */}
                      <div
                        ref={(el) => {
                          if (el) {
                            stopCardRefs.current.set(markerKey, el);
                          } else {
                            stopCardRefs.current.delete(markerKey);
                          }
                        }}
                        draggable={!recalculating}
                        onDragStart={(e) => {
                          setDraggedStopIdx(sIdx);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverStopIdx !== sIdx) {
                            setDragOverStopIdx(sIdx);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverStopIdx === sIdx) {
                            setDragOverStopIdx(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const from = draggedStopIdx;
                          setDraggedStopIdx(null);
                          setDragOverStopIdx(null);
                          if (from !== null && from !== sIdx) {
                            void reorderStop(activeRouteIdx, from, sIdx);
                          }
                        }}
                        onDragEnd={() => {
                          setDraggedStopIdx(null);
                          setDragOverStopIdx(null);
                        }}
                        onMouseEnter={() => setHoveredStopId(markerKey)}
                        onMouseLeave={() => setHoveredStopId(null)}
                        onClick={() =>
                          setFocusStopRequest((prev) => ({
                            id: markerKey,
                            seq: (prev?.seq ?? 0) + 1,
                          }))
                        }
                        className={`flex items-start gap-2 rounded-xl border p-2.5 cursor-pointer transition-all ${
                          draggedStopIdx === sIdx
                            ? 'opacity-45 scale-[0.98] border-slate-300 dark:border-br-navy-border'
                            : dragOverStopIdx === sIdx && draggedStopIdx !== null
                              ? 'border-br-green ring-2 ring-br-yellow bg-emerald-50/60 dark:bg-emerald-950/40'
                              : isHighlighted
                                ? 'border-br-green ring-2 ring-br-green/25 bg-emerald-50/40 dark:bg-emerald-950/30'
                                : 'border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy/50 hover:border-slate-300 dark:hover:border-blue-700'
                        }`}
                      >
                        <div
                          className="mt-1 shrink-0 cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-500 dark:text-slate-600 dark:hover:text-slate-400"
                          title="Arraste para reordenar"
                        >
                          <GripVertical className="h-4 w-4" />
                        </div>
                        <div
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white mt-0.5"
                          style={{ backgroundColor: activeRouteColor }}
                        >
                          {stop.stopOrder}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                            {stop.name}
                          </div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {formatAddressLine(stop)}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                            <a
                              href={buildWazeUrl(stop.lat!, stop.lng!)}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-0.5 font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                            >
                              <Navigation className="h-3 w-3" /> Waze
                            </a>
                          </div>
                        </div>
                        <div
                          className="flex flex-col gap-0.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={sIdx === 0 || recalculating}
                            onClick={() => moveStop(activeRouteIdx, sIdx, -1)}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                            title="Subir parada"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={sIdx === activeRoute.stops.length - 1 || recalculating}
                            onClick={() => moveStop(activeRouteIdx, sIdx, 1)}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                            title="Descer parada"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Nó Retorno */}
                {activeRoute.returnToDepot && selectedDepot && (
                  <div>
                    <div
                      className="ml-5 border-l-2 border-dashed pl-4 py-1.5"
                      style={{ borderColor: activeRouteColor }}
                    >
                      <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-br-navy px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        ↓ Retorno
                        {activeRoute.returnLeg
                          ? ` • ${formatDistance(activeRoute.returnLeg.distanceM)} • ${formatDuration(activeRoute.returnLeg.durationS)}`
                          : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 rounded-lg border border-dashed border-slate-300 dark:border-br-navy-border bg-slate-50 dark:bg-br-navy/40 px-3 py-2">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-br-blue border border-br-yellow/70 text-[11px] font-extrabold text-white">
                        D
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Retorno ao Depósito
                        </div>
                        <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {selectedDepot.name}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )
        )}

        {/* Rodapé Fixo de Ação Principal */}
        <div className="shrink-0 border-t border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card p-4">
          {panelMode === 'config' ? (
            <button
              type="button"
              onClick={handlePlan}
              disabled={planning || selectedAddressIds.length === 0 || !depotId}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-br-green px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-br-green-dark disabled:opacity-50"
            >
              {planning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {planning ? 'Calculando melhor rota...' : 'Traçar e Otimizar Rota(s)'}
            </button>
          ) : (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    Nome da Rota
                  </label>
                  <input
                    type="text"
                    value={routeBaseName}
                    onChange={(e) => setRouteBaseName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    Data Prevista
                  </label>
                  <input
                    type="date"
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleSaveRoutes}
                disabled={saving}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-br-green px-4 py-2.5 text-xs font-bold text-white hover:bg-br-green-dark disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {saving
                  ? 'Salvando...'
                  : `Salvar ${plannedRoutes.length > 1 ? `${plannedRoutes.length} Rotas` : 'Rota'}`}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mapa Direito */}
      <div className="relative flex-1 min-h-[360px] bg-slate-100 dark:bg-br-navy">
        <RouteMap
          depot={
            selectedDepot
              ? {
                  name: selectedDepot.name,
                  addressLine: formatAddressLine(selectedDepot),
                  lat: selectedDepot.lat!,
                  lng: selectedDepot.lng!,
                }
              : null
          }
          stops={mapStops}
          polylines={mapPolylines}
          availablePins={availablePins}
          onToggleAvailablePin={toggleAddress}
          highlightedStopId={hoveredStopId}
          focusStopRequest={focusStopRequest}
          onStopHover={(id) => setHoveredStopId(id === null ? null : String(id))}
          onStopClick={handleMapStopClick}
          legend={mapLegend}
        />
      </div>
    </div>
  );
}
