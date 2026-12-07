import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  MessageSquarePlus,
  Navigation,
  Trash2,
  Truck,
} from 'lucide-react';
import { api } from '../api';
import {
  RouteMap,
  splitReturnPolyline,
  type MapLegendItem,
  type MapPolyline,
  type MapStopMarker,
} from '../components/RouteMap';
import { RoutesListSkeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import type { RouteStatus, SavedRouteDetail, SavedRouteSummary, StopStatus } from '../types';
import {
  formatDatePtBr,
  formatDistance,
  formatDuration,
  ROUTE_STATUS_INFO,
  STOP_STATUS_INFO,
} from '../utils/format';
import { buildGoogleMapsLegs, buildWazeUrl, buildWhatsAppRouteText } from '../utils/navigationLinks';

interface RoutesPageProps {
  selectedRouteId: number | null;
  onSelectRouteId: (id: number | null) => void;
}

const STOP_STATUS_ACTIVE_CLASSES: Record<StopStatus, string> = {
  pendente: 'bg-slate-600 text-white shadow-xs',
  em_rota: 'bg-br-blue-light text-white shadow-xs',
  entregue: 'bg-br-green text-white shadow-xs',
  falha: 'bg-rose-600 text-white shadow-xs',
};

export function RoutesPage({ selectedRouteId, onSelectRouteId }: RoutesPageProps) {
  const toast = useToast();
  const [routes, setRoutes] = useState<SavedRouteSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [loadingList, setLoadingList] = useState(true);

  const [detail, setDetail] = useState<SavedRouteDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [updatingStopId, setUpdatingStopId] = useState<number | null>(null);
  const [expandedNoteStopIds, setExpandedNoteStopIds] = useState<Record<number, boolean>>({});
  const [hoveredStopId, setHoveredStopId] = useState<number | null>(null);
  const [focusStopRequest, setFocusStopRequest] = useState<{ id: number; seq: number } | null>(
    null
  );
  const [copied, setCopied] = useState(false);
  const stopCardRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  async function loadRoutes() {
    setLoadingList(true);
    try {
      const data = await api.getRoutes();
      setRoutes(data);
    } finally {
      setLoadingList(false);
    }
  }

  async function loadDetail(id: number) {
    setLoadingDetail(true);
    try {
      const data = await api.getRouteDetail(id);
      setDetail(data);
    } finally {
      setLoadingDetail(false);
    }
  }

  useEffect(() => {
    void loadRoutes();
  }, []);

  useEffect(() => {
    if (selectedRouteId) {
      void loadDetail(selectedRouteId);
    } else {
      setDetail(null);
      setHoveredStopId(null);
    }
  }, [selectedRouteId]);

  const statusCounts = useMemo(() => {
    return {
      all: routes.length,
      planejada: routes.filter((r) => r.status === 'planejada').length,
      em_rota: routes.filter((r) => r.status === 'em_rota').length,
      concluida: routes.filter((r) => r.status === 'concluida').length,
    };
  }, [routes]);

  const filteredRoutes = useMemo(() => {
    if (!statusFilter) return routes;
    return routes.filter((r) => r.status === statusFilter);
  }, [routes, statusFilter]);

  async function handleStopStatusChange(stopId: number, status: StopStatus) {
    if (!detail) return;
    setUpdatingStopId(stopId);
    try {
      const res = await api.updateStopStatus(detail.id, stopId, { status });
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              status: res.routeStatus,
              stops: prev.stops.map((s) => (s.id === stopId ? res.stop : s)),
            }
          : null
      );
      if (status === 'falha') {
        setExpandedNoteStopIds((prev) => ({ ...prev, [stopId]: true }));
        toast.info('Entrega marcada como falha. Registre o motivo se necessário.');
      } else if (status === 'entregue') {
        if (res.routeStatus === 'concluida') {
          toast.success('Rota concluída! Todas as entregas foram finalizadas.');
        } else {
          toast.success('Entrega marcada como concluída.');
        }
      }
      void loadRoutes();
    } finally {
      setUpdatingStopId(null);
    }
  }

  async function handleStopNotesSave(stopId: number, deliveryNotes: string) {
    if (!detail) return;
    const res = await api.updateStopStatus(detail.id, stopId, { delivery_notes: deliveryNotes });
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            stops: prev.stops.map((s) => (s.id === stopId ? res.stop : s)),
          }
        : null
    );
    toast.success('Observação salva.');
  }

  async function handleRouteStatusChange(nextStatus: RouteStatus) {
    if (!detail) return;
    await api.updateRoute(detail.id, { status: nextStatus });
    setDetail((prev) => (prev ? { ...prev, status: nextStatus } : null));
    toast.info('Status da rota atualizado.');
    void loadRoutes();
  }

  async function handleDeleteRoute(id: number) {
    if (!window.confirm('Excluir esta rota salva permanentemente?')) return;
    await api.deleteRoute(id);
    if (selectedRouteId === id) {
      onSelectRouteId(null);
    }
    toast.info('Rota excluída.');
    await loadRoutes();
  }

  function handleCopyWhatsApp() {
    if (!detail) return;
    const text = buildWhatsAppRouteText({
      routeName: detail.name,
      scheduledDate: detail.scheduled_date,
      driverName: detail.driver_name,
      depotName: detail.depot_name || 'Depósito',
      depotLat: detail.depot_lat,
      depotLng: detail.depot_lng,
      totalDistanceM: detail.total_distance_m,
      totalDurationS: detail.total_duration_s,
      returnToDepot: Boolean(detail.return_to_depot),
      stops: detail.stops.map((s) => ({
        stopOrder: s.stop_order,
        name: s.recipient_name,
        addressLine: s.full_address,
        phone: s.phone,
        notes: s.notes,
        lat: s.lat,
        lng: s.lng,
      })),
    });
    void navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success('Roteiro copiado para enviar no WhatsApp!');
    setTimeout(() => setCopied(false), 2200);
  }

  // Visão de Execução de uma Rota
  if (selectedRouteId) {
    if (loadingDetail || !detail) {
      return (
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-br-green" />
        </div>
      );
    }

    const gmapsLinks = buildGoogleMapsLegs(
      { lat: detail.depot_lat, lng: detail.depot_lng },
      detail.stops.map((s) => ({ lat: s.lat, lng: s.lng })),
      Boolean(detail.return_to_depot)
    );

    const mapStops: MapStopMarker[] = detail.stops.map((s) => ({
      id: s.id,
      order: s.stop_order,
      name: s.recipient_name,
      addressLine: s.full_address,
      phone: s.phone,
      notes: s.notes,
      lat: s.lat,
      lng: s.lng,
      color: STOP_STATUS_INFO[s.status].mapColor,
      statusLabel: STOP_STATUS_INFO[s.status].label,
      pulsing: s.status === 'em_rota',
    }));

    const routeLineColor = detail.driver_color || '#009c3b';
    const statusLegend: MapLegendItem[] = [
      ...(detail.depot_lat !== null ? [{ label: 'Depósito', color: '#002776', isSquare: true }] : []),
      { label: 'Pendente', color: STOP_STATUS_INFO.pendente.mapColor },
      { label: 'Em Rota', color: STOP_STATUS_INFO.em_rota.mapColor },
      { label: 'Entregue', color: STOP_STATUS_INFO.entregue.mapColor },
      { label: 'Falha', color: STOP_STATUS_INFO.falha.mapColor },
      ...(Boolean(detail.return_to_depot)
        ? [{ label: 'Retorno ao depósito', color: routeLineColor, isDashed: true }]
        : []),
    ];

    const mapPolylines: MapPolyline[] = (() => {
      if (Boolean(detail.return_to_depot) && detail.stops.length > 0) {
        const lastStop = detail.stops[detail.stops.length - 1];
        const { delivery, returnLeg } = splitReturnPolyline(detail.polyline, {
          lat: lastStop.lat,
          lng: lastStop.lng,
        });
        const list: MapPolyline[] = [{ points: delivery, color: routeLineColor }];
        if (returnLeg.length >= 2) {
          list.push({ points: returnLeg, color: routeLineColor, dashed: true });
        }
        return list;
      }
      return [{ points: detail.polyline, color: routeLineColor }];
    })();

    const totalStops = detail.stops.length;
    const deliveredCount = detail.stops.filter((s) => s.status === 'entregue').length;
    const inRouteCount = detail.stops.filter((s) => s.status === 'em_rota').length;
    const failedCount = detail.stops.filter((s) => s.status === 'falha').length;
    const pendingCount = detail.stops.filter((s) => s.status === 'pendente').length;

    return (
      <div className="flex h-full flex-col lg:flex-row overflow-hidden">
        <div className="w-full lg:w-[500px] shrink-0 flex flex-col border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card overflow-hidden">
          {/* Cabeçalho e Progresso Fixos no Topo */}
          <div className="shrink-0 border-b border-slate-200 dark:border-br-navy-border p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSelectRouteId(null)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <ArrowLeft className="h-4 w-4" />
                Voltar ao Histórico
              </button>

              <select
                value={detail.status}
                onChange={(e) => handleRouteStatusChange(e.target.value as RouteStatus)}
                className="rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <option value="planejada">Planejada</option>
                <option value="em_rota">Em Rota</option>
                <option value="concluida">Concluída</option>
                <option value="cancelada">Cancelada</option>
              </select>
            </div>

            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">{detail.name}</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {formatDatePtBr(detail.scheduled_date)} •{' '}
                {detail.driver_name || 'Sem motorista definido'} •{' '}
                {formatDistance(detail.total_distance_m)} • {formatDuration(detail.total_duration_s)}
              </p>
            </div>

            {/* Barra de Progresso Segmentada por Status (Conectividade Uniforme) */}
            <div className="rounded-xl bg-br-blue dark:bg-[#081b44] border border-br-blue-light/40 p-3.5 text-white space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-blue-200">Progresso das Entregas</span>
                <span className="font-bold text-br-yellow">
                  {deliveredCount} de {totalStops} entregues
                </span>
              </div>
              <div className="flex h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
                {totalStops > 0 && (
                  <>
                    {deliveredCount > 0 && (
                      <div
                        className="h-full bg-br-green transition-all"
                        style={{ width: `${(deliveredCount / totalStops) * 100}%` }}
                      />
                    )}
                    {inRouteCount > 0 && (
                      <div
                        className="h-full bg-blue-400 transition-all"
                        style={{ width: `${(inRouteCount / totalStops) * 100}%` }}
                      />
                    )}
                    {failedCount > 0 && (
                      <div
                        className="h-full bg-rose-500 transition-all"
                        style={{ width: `${(failedCount / totalStops) * 100}%` }}
                      />
                    )}
                  </>
                )}
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-blue-100">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-br-green" />
                  Entregues: {deliveredCount}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-blue-400" />
                  Em Rota: {inRouteCount}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-slate-300" />
                  Pendentes: {pendingCount}
                </span>
                {failedCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-rose-300">
                    <span className="h-2 w-2 rounded-full bg-rose-500" />
                    Falhas: {failedCount}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {gmapsLinks.map((link, i) => (
                <a
                  key={i}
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
                onClick={handleCopyWhatsApp}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-2 text-xs font-semibold text-br-green-dark dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copiado!' : 'WhatsApp'}
              </button>
            </div>
          </div>

          {/* Linha do Tempo Rolável das Paradas */}
          <div className="flex-1 overflow-y-auto p-5 space-y-1">
            {detail.depot_name && (
              <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-br-navy-border bg-slate-50 dark:bg-br-navy/60 px-3 py-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-br-blue border border-br-yellow/70 text-[11px] font-extrabold text-white">
                  D
                </span>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Saída
                  </div>
                  <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {detail.depot_name}
                  </div>
                </div>
              </div>
            )}

            {detail.stops.map((stop) => {
              const info = STOP_STATUS_INFO[stop.status];
              const isHighlighted = hoveredStopId === stop.id;
              const isDelivered = stop.status === 'entregue';
              const showNoteInput =
                Boolean(stop.delivery_notes) ||
                stop.status === 'falha' ||
                Boolean(expandedNoteStopIds[stop.id]);

              return (
                <div key={stop.id}>
                  <div
                    className="ml-5 border-l-2 pl-4 py-1"
                    style={{ borderColor: routeLineColor }}
                  >
                    {stop.leg_distance_m > 0 && (
                      <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-br-navy px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        ↓ {formatDistance(stop.leg_distance_m)} •{' '}
                        {formatDuration(stop.leg_duration_s)}
                      </span>
                    )}
                  </div>

                  <div
                    ref={(el) => {
                      if (el) {
                        stopCardRefs.current.set(stop.id, el);
                      } else {
                        stopCardRefs.current.delete(stop.id);
                      }
                    }}
                    onMouseEnter={() => setHoveredStopId(stop.id)}
                    onMouseLeave={() => setHoveredStopId(null)}
                    onClick={() =>
                      setFocusStopRequest((prev) => ({
                        id: stop.id,
                        seq: (prev?.seq ?? 0) + 1,
                      }))
                    }
                    className={`rounded-xl border p-3.5 space-y-2.5 cursor-pointer transition-all ${
                      isHighlighted
                        ? 'border-br-green ring-2 ring-br-green/25 bg-emerald-50/40 dark:bg-emerald-950/30 opacity-100'
                        : isDelivered
                          ? 'border-slate-200 dark:border-br-navy-border bg-slate-50/60 dark:bg-br-navy/30 opacity-75 hover:opacity-100'
                          : 'border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy/50 hover:border-slate-300 dark:hover:border-blue-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                          style={{ backgroundColor: info.mapColor }}
                        >
                          {stop.stop_order}
                        </span>
                        <div>
                          <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {stop.recipient_name}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-300">
                            {stop.full_address}
                          </div>
                          {stop.phone && (
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              Tel: {stop.phone}
                            </div>
                          )}
                          {stop.notes && (
                            <div className="text-xs text-amber-700 dark:text-br-yellow mt-0.5">
                              Obs: {stop.notes}
                            </div>
                          )}
                        </div>
                      </div>

                      <a
                        href={buildWazeUrl(stop.lat, stop.lng)}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 px-2.5 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60"
                      >
                        <Navigation className="h-3 w-3" /> Waze
                      </a>
                    </div>

                    {/* Controle Segmentado de Status (Semelhança) */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="grid grid-cols-4 gap-1 rounded-lg border border-slate-200 dark:border-br-navy-border bg-slate-100 dark:bg-br-navy p-1"
                    >
                      {(
                        [
                          { id: 'pendente', label: 'Pendente' },
                          { id: 'em_rota', label: 'Em Rota' },
                          { id: 'entregue', label: 'Entregue' },
                          { id: 'falha', label: 'Falha' },
                        ] as const
                      ).map((btn) => {
                        const active = stop.status === btn.id;
                        return (
                          <button
                            key={btn.id}
                            type="button"
                            disabled={updatingStopId === stop.id}
                            onClick={() => handleStopStatusChange(stop.id, btn.id)}
                            className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-all ${
                              active
                                ? STOP_STATUS_ACTIVE_CLASSES[btn.id]
                                : 'text-slate-600 dark:text-slate-400 hover:bg-white/70 dark:hover:bg-white/10'
                            }`}
                          >
                            {btn.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Observação sob demanda (Prägnanz) */}
                    <div onClick={(e) => e.stopPropagation()}>
                      {showNoteInput ? (
                        <input
                          type="text"
                          defaultValue={stop.delivery_notes}
                          onBlur={(e) => {
                            if (e.target.value !== stop.delivery_notes) {
                              void handleStopNotesSave(stop.id, e.target.value);
                            }
                          }}
                          placeholder="Registrar observação da entrega (ex: Recebido por João)..."
                          className="animate-page-enter w-full rounded-lg border border-slate-200 dark:border-br-navy-border bg-slate-50 dark:bg-br-navy px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-br-green focus:bg-white dark:focus:bg-br-navy-card focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedNoteStopIds((prev) => ({ ...prev, [stop.id]: true }))
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-br-green dark:hover:text-br-yellow"
                        >
                          <MessageSquarePlus className="h-3.5 w-3.5" />
                          Adicionar observação
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {Boolean(detail.return_to_depot) && detail.depot_name && (
              <div>
                <div
                  className="ml-5 border-l-2 border-dashed pl-4 py-1"
                  style={{ borderColor: routeLineColor }}
                />
                <div className="flex items-center gap-2.5 rounded-lg border border-dashed border-slate-300 dark:border-br-navy-border bg-slate-50 dark:bg-br-navy/40 px-3 py-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-br-blue border border-br-yellow/70 text-[11px] font-extrabold text-white">
                    D
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Retorno ao Depósito
                    </div>
                    <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {detail.depot_name}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="relative flex-1 min-h-[360px] bg-slate-100 dark:bg-br-navy">
          <RouteMap
            depot={
              detail.depot_lat !== null && detail.depot_lng !== null
                ? {
                    name: detail.depot_name || 'Depósito',
                    lat: detail.depot_lat,
                    lng: detail.depot_lng,
                  }
                : null
            }
            stops={mapStops}
            polylines={mapPolylines}
            highlightedStopId={hoveredStopId}
            focusStopRequest={focusStopRequest}
            onStopHover={(id) => setHoveredStopId(id === null ? null : Number(id))}
            onStopClick={(id) => {
              const numId = Number(id);
              setHoveredStopId(numId);
              stopCardRefs.current
                .get(numId)
                ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }}
            legend={statusLegend}
          />
        </div>
      </div>
    );
  }

  // Lista do Histórico de Rotas
  return (
    <div className="space-y-5 p-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Rotas e Entregas</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Acompanhe o status das entregas em andamento e consulte o histórico.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: '', label: 'Todas', count: statusCounts.all },
            { id: 'planejada', label: 'Planejadas', count: statusCounts.planejada },
            { id: 'em_rota', label: 'Em Rota', count: statusCounts.em_rota },
            { id: 'concluida', label: 'Concluídas', count: statusCounts.concluida },
          ].map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-br-green text-white'
                    : 'bg-white dark:bg-br-navy-card border border-slate-200 dark:border-br-navy-border text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/10'
                }`}
              >
                {tab.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    active
                      ? 'bg-br-yellow text-br-blue'
                      : 'bg-slate-100 dark:bg-br-navy text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {loadingList ? (
        <RoutesListSkeleton />
      ) : filteredRoutes.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Nenhuma rota encontrada.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRoutes.map((route) => {
            const info = ROUTE_STATUS_INFO[route.status];
            const pct =
              route.total_stops > 0
                ? Math.round((route.delivered_stops / route.total_stops) * 100)
                : 0;
            return (
              <div
                key={route.id}
                onClick={() => onSelectRouteId(route.id)}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card p-5 shadow-xs hover:border-br-green dark:hover:border-br-green cursor-pointer transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {route.name}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${info.badgeClass}`}
                    >
                      {info.label}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                    <span>Data: {formatDatePtBr(route.scheduled_date)}</span>
                    {route.driver_name && (
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                        <Truck
                          className="h-3.5 w-3.5"
                          style={{ color: route.driver_color || undefined }}
                        />
                        {route.driver_name}
                      </span>
                    )}
                    <span>{formatDistance(route.total_distance_m)}</span>
                    <span>{formatDuration(route.total_duration_s)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="w-40 space-y-1">
                    <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <span>Entregas</span>
                      <span>
                        {route.delivered_stops}/{route.total_stops}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-br-navy overflow-hidden">
                      <div className="h-full bg-br-green" style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteRoute(route.id);
                    }}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-600 dark:hover:text-rose-400"
                    title="Excluir rota"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
