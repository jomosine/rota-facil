import { Check, Clock, Search } from 'lucide-react';
import type { Address, Driver } from '../../types';
import { formatAddressLine } from '../../utils/format';

interface PlannerConfigPanelProps {
  depotId: number | '';
  onDepotChange: (id: number | '') => void;
  depots: Address[];
  drivers: Driver[];
  selectedDriverIds: number[];
  onToggleDriver: (id: number) => void;
  optimize: boolean;
  onOptimizeChange: (val: boolean) => void;
  returnToDepot: boolean;
  onReturnToDepotChange: (val: boolean) => void;
  deliveryCandidates: Address[];
  selectedAddressIds: number[];
  onToggleAddress: (id: number) => void;
  onToggleSelectAllVisible: () => void;
  searchTerm: string;
  onSearchTermChange: (term: string) => void;
}

export function PlannerConfigPanel({
  depotId,
  onDepotChange,
  depots,
  drivers,
  selectedDriverIds,
  onToggleDriver,
  optimize,
  onOptimizeChange,
  returnToDepot,
  onReturnToDepotChange,
  deliveryCandidates,
  selectedAddressIds,
  onToggleAddress,
  onToggleSelectAllVisible,
  searchTerm,
  onSearchTermChange,
}: PlannerConfigPanelProps) {
  const allVisibleSelected =
    deliveryCandidates.length > 0 &&
    deliveryCandidates.every((a) => selectedAddressIds.includes(a.id));

  return (
    <div key="config" className="flex-1 overflow-y-auto p-4 space-y-4 animate-page-enter">
      <div className="space-y-3 rounded-xl border border-slate-200 dark:border-br-navy-border bg-slate-50/70 dark:bg-br-navy/50 p-4">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Ponto de Partida (Depósito)
          </label>
          <select
            value={depotId}
            onChange={(e) => onDepotChange(e.target.value ? Number(e.target.value) : '')}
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
                    onClick={() => onToggleDriver(d.id)}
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
                    {selected && <Check className="h-3 w-3 shrink-0" style={{ color: d.color }} />}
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
              onChange={(e) => onOptimizeChange(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-br-green"
            />
            Otimizar ordem (menor trajeto)
          </label>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={returnToDepot}
              onChange={(e) => onReturnToDepotChange(e.target.checked)}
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
            onClick={onToggleSelectAllVisible}
            className="text-xs font-semibold text-br-green dark:text-br-yellow hover:opacity-80"
          >
            {allVisibleSelected ? 'Desmarcar todos' : 'Selecionar todos'}
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => onSearchTermChange(e.target.value)}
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
                    onChange={() => onToggleAddress(addr.id)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-br-green"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {addr.name}
                      </span>
                      {addr.delivery_window && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-br-blue dark:text-blue-300">
                          <Clock className="h-2.5 w-2.5" />
                          {addr.delivery_window}
                        </span>
                      )}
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
  );
}
