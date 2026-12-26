import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Navigation,
  Phone,
  Play,
  XCircle,
} from 'lucide-react';
import type { SavedRouteDetail, StopStatus } from '../../types';
import { formatDatePtBr, formatDistance, formatDuration, STOP_STATUS_INFO } from '../../utils/format';
import { buildGoogleMapsStopUrl, buildWazeUrl } from '../../utils/navigationLinks';

interface DriverModeViewProps {
  detail: SavedRouteDetail;
  updatingStopId: number | null;
  onExitDriverMode: () => void;
  onStopStatusChange: (stopId: number, status: StopStatus) => Promise<void>;
  onStopNotesSave: (stopId: number, notes: string) => Promise<void>;
}

export function DriverModeView({
  detail,
  updatingStopId,
  onExitDriverMode,
  onStopStatusChange,
  onStopNotesSave,
}: DriverModeViewProps) {
  const [noteDraft, setNoteDraft] = useState<Record<number, string>>({});

  const totalStops = detail.stops.length;
  const deliveredCount = detail.stops.filter((s) => s.status === 'entregue').length;
  const failedCount = detail.stops.filter((s) => s.status === 'falha').length;
  const finishedCount = deliveredCount + failedCount;
  const progressPct = totalStops > 0 ? Math.round((finishedCount / totalStops) * 100) : 0;

  const currentStop =
    detail.stops.find((s) => s.status === 'em_rota') ||
    detail.stops.find((s) => s.status === 'pendente') ||
    null;

  async function handleQuickAction(stopId: number, nextStatus: StopStatus) {
    const draft = noteDraft[stopId];
    if (draft !== undefined && draft.trim() !== '') {
      await onStopNotesSave(stopId, draft.trim());
    }
    await onStopStatusChange(stopId, nextStatus);
  }

  return (
    <div className="min-h-full bg-[#f5f8fc] dark:bg-br-navy pb-10">
      <div className="mx-auto max-w-xl px-4 py-5 space-y-5">
        {/* Cabeçalho Compacto */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onExitDriverMode}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao Mapa
          </button>

          <span className="rounded-full bg-br-blue px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-br-yellow">
            Modo Motorista
          </span>
        </div>

        {/* Progresso da Rota */}
        <div className="rounded-2xl bg-br-blue dark:bg-[#081b44] border border-br-blue-light/40 p-4 text-white space-y-3 shadow-sm">
          <div>
            <h1 className="text-lg font-bold leading-snug">{detail.name}</h1>
            <p className="text-xs text-blue-200 mt-0.5">
              {formatDatePtBr(detail.scheduled_date)}
              {detail.driver_name ? ` • ${detail.driver_name}` : ''} •{' '}
              {formatDistance(detail.total_distance_m)} • {formatDuration(detail.total_duration_s)}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-blue-200">Progresso</span>
              <span className="font-bold text-br-yellow">
                {finishedCount}/{totalStops} finalizadas ({progressPct}%)
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-br-green transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Card Principal: Próxima Entrega */}
        {currentStop ? (
          <div className="rounded-2xl border-2 border-br-green bg-white dark:bg-br-navy-card p-5 shadow-md space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-br-green dark:text-emerald-400">
                  <span>
                    Parada #{currentStop.stop_order} de {totalStops}
                  </span>
                  <span>•</span>
                  <span>{STOP_STATUS_INFO[currentStop.status].label}</span>
                </div>
                <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                  {currentStop.recipient_name}
                </h2>
              </div>

              {currentStop.delivery_window && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-2.5 py-1 text-xs font-bold text-br-blue dark:text-blue-300">
                  <Clock className="h-3.5 w-3.5" />
                  {currentStop.delivery_window}
                </span>
              )}
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-br-navy/60 p-3.5 text-sm text-slate-700 dark:text-slate-200 space-y-1.5">
              <div className="font-medium">{currentStop.full_address}</div>
              {currentStop.notes && (
                <div className="flex items-start gap-1.5 text-xs font-medium text-amber-700 dark:text-br-yellow pt-1">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{currentStop.notes}</span>
                </div>
              )}
            </div>

            {/* Navegação e Contato em 1 Toque */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <a
                href={buildWazeUrl(currentStop.lat, currentStop.lng)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-3 text-sm font-bold text-white shadow-xs hover:bg-sky-700"
              >
                <Navigation className="h-4 w-4" />
                Waze
              </a>
              <a
                href={buildGoogleMapsStopUrl(currentStop.lat, currentStop.lng)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-br-blue px-4 py-3 text-sm font-bold text-white shadow-xs hover:opacity-90"
              >
                <ExternalLink className="h-4 w-4" />
                Maps
              </a>
              {currentStop.phone && (
                <a
                  href={`tel:${currentStop.phone.replace(/[^\d+]/g, '')}`}
                  className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-4 py-3 text-sm font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/10"
                >
                  <Phone className="h-4 w-4 text-br-green" />
                  Ligar
                </a>
              )}
            </div>

            {/* Observação / Recebedor */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Comprovante / Observação da Entrega
              </label>
              <input
                type="text"
                value={noteDraft[currentStop.id] ?? currentStop.delivery_notes ?? ''}
                onChange={(e) =>
                  setNoteDraft((prev) => ({ ...prev, [currentStop.id]: e.target.value }))
                }
                placeholder="Ex: Entregue para Maria (Portaria)"
                className="w-full rounded-xl border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
              />
            </div>

            {/* Ações de Baixa */}
            <div className="space-y-2.5 pt-1">
              {currentStop.status === 'pendente' && (
                <button
                  type="button"
                  disabled={updatingStopId === currentStop.id}
                  onClick={() => void handleQuickAction(currentStop.id, 'em_rota')}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-br-blue-light px-4 py-3 text-sm font-bold text-white shadow-xs hover:opacity-90 disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  Iniciar Deslocamento (Em Rota)
                </button>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={updatingStopId === currentStop.id}
                  onClick={() => void handleQuickAction(currentStop.id, 'entregue')}
                  className="flex items-center justify-center gap-2 rounded-xl bg-br-green px-4 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-br-green-dark disabled:opacity-50"
                >
                  <CheckCircle2 className="h-5 w-5" />
                  Entregue
                </button>
                <button
                  type="button"
                  disabled={updatingStopId === currentStop.id}
                  onClick={() => void handleQuickAction(currentStop.id, 'falha')}
                  className="flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
                >
                  <XCircle className="h-5 w-5" />
                  Falha
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-6 text-center space-y-2">
            <CheckCircle2 className="mx-auto h-10 w-10 text-br-green" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Todas as paradas foram finalizadas!
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {deliveredCount} entregue(s) • {failedCount} falha(s)
            </p>
          </div>
        )}

        {/* Lista Completa da Rota */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Todas as Paradas ({totalStops})
          </h3>
          <div className="space-y-2">
            {detail.stops.map((stop) => {
              const info = STOP_STATUS_INFO[stop.status];
              const isCurrent = currentStop?.id === stop.id;
              return (
                <div
                  key={stop.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 ${
                    isCurrent
                      ? 'border-br-green bg-emerald-50/40 dark:bg-emerald-950/25'
                      : 'border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white mt-0.5"
                      style={{ backgroundColor: info.mapColor }}
                    >
                      {stop.stop_order}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                        {stop.recipient_name}
                      </div>
                      <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {stop.full_address}
                      </div>
                      {stop.delivery_notes && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Obs: {stop.delivery_notes}
                        </div>
                      )}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${info.badgeClass}`}
                  >
                    {info.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
