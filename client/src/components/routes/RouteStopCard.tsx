import { Clock, MessageSquarePlus, Navigation } from 'lucide-react';
import type { RouteStop, StopStatus } from '../../types';
import { formatDistance, formatDuration, STOP_STATUS_INFO } from '../../utils/format';
import { buildWazeUrl } from '../../utils/navigationLinks';

const STOP_STATUS_ACTIVE_CLASSES: Record<StopStatus, string> = {
  pendente: 'bg-slate-600 text-white shadow-xs',
  em_rota: 'bg-br-blue-light text-white shadow-xs',
  entregue: 'bg-br-green text-white shadow-xs',
  falha: 'bg-rose-600 text-white shadow-xs',
};

interface RouteStopCardProps {
  stop: RouteStop;
  routeLineColor: string;
  isHighlighted: boolean;
  isUpdating: boolean;
  showNoteInput: boolean;
  cardRef: (el: HTMLDivElement | null) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onClick: () => void;
  onStatusChange: (status: StopStatus) => void;
  onNotesSave: (notes: string) => void;
  onExpandNotes: () => void;
}

export function RouteStopCard({
  stop,
  routeLineColor,
  isHighlighted,
  isUpdating,
  showNoteInput,
  cardRef,
  onMouseEnter,
  onMouseLeave,
  onClick,
  onStatusChange,
  onNotesSave,
  onExpandNotes,
}: RouteStopCardProps) {
  const info = STOP_STATUS_INFO[stop.status];
  const isDelivered = stop.status === 'entregue';

  return (
    <div>
      <div className="ml-5 border-l-2 pl-4 py-1" style={{ borderColor: routeLineColor }}>
        {stop.leg_distance_m > 0 && (
          <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-br-navy px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            ↓ {formatDistance(stop.leg_distance_m)} • {formatDuration(stop.leg_duration_s)}
          </span>
        )}
      </div>

      <div
        ref={cardRef}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onClick={onClick}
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
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {stop.recipient_name}
                </span>
                {stop.delivery_window && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 text-[10px] font-semibold text-br-blue dark:text-blue-300">
                    <Clock className="h-3 w-3" />
                    {stop.delivery_window}
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">{stop.full_address}</div>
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

        {/* Controle Segmentado de Status */}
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
                disabled={isUpdating}
                onClick={() => onStatusChange(btn.id)}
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

        {/* Observação sob demanda */}
        <div onClick={(e) => e.stopPropagation()}>
          {showNoteInput ? (
            <input
              type="text"
              defaultValue={stop.delivery_notes}
              onBlur={(e) => {
                if (e.target.value !== stop.delivery_notes) {
                  onNotesSave(e.target.value);
                }
              }}
              placeholder="Registrar observação da entrega (ex: Recebido por João)..."
              className="animate-page-enter w-full rounded-lg border border-slate-200 dark:border-br-navy-border bg-slate-50 dark:bg-br-navy px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-br-green focus:bg-white dark:focus:bg-br-navy-card focus:outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={onExpandNotes}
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
}
