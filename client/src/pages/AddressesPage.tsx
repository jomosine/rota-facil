import { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Warehouse,
} from 'lucide-react';
import { api } from '../api';
import { AddressModal } from '../components/AddressModal';
import { ImportModal } from '../components/ImportModal';
import { Magnet } from '../components/Magnet';
import { TableSkeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import type { Address } from '../types';
import { formatAddressLine, GEOCODE_STATUS_INFO } from '../utils/format';

export function AddressesPage() {
  const toast = useToast();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'clients' | 'depots' | 'pending'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Address | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [batchLoading, setBatchLoading] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState('');

  async function loadAddresses() {
    setLoading(true);
    setError('');
    try {
      const data = await api.getAddresses({ search: search.trim() || undefined });
      setAddresses(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar endereços.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAddresses();
    }, 200);
    return () => clearTimeout(timer);
  }, [search]);

  const filtered = addresses.filter((a) => {
    if (filterType === 'clients') return !a.is_depot;
    if (filterType === 'depots') return Boolean(a.is_depot);
    if (filterType === 'pending') return a.lat === null || a.lng === null;
    return true;
  });

  const clientsCount = addresses.filter((a) => !a.is_depot).length;
  const depotsCount = addresses.filter((a) => Boolean(a.is_depot)).length;
  const pendingCount = addresses.filter((a) => a.lat === null || a.lng === null).length;

  async function handleGeocodePending() {
    const pending = addresses.filter((a) => a.lat === null || a.lng === null);
    if (pending.length === 0) return;

    setBatchLoading({ done: 0, total: pending.length });
    for (let i = 0; i < pending.length; i++) {
      try {
        await api.geocodeAddressById(pending[i].id);
      } catch {
        // Segue para o próximo
      }
      setBatchLoading({ done: i + 1, total: pending.length });
    }
    setBatchLoading(null);
    await loadAddresses();
    toast.success('Geocodificação dos pendentes finalizada.');
  }

  async function handleDelete(addr: Address) {
    if (!window.confirm(`Remover "${addr.name}" do cadastro?`)) return;
    await api.deleteAddress(addr.id);
    toast.info(`"${addr.name}" removido do cadastro.`);
    await loadAddresses();
  }

  return (
    <div className="space-y-5 p-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Endereços e Clientes</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Cadastre pontos de entrega e depósitos para utilizar no traçador de rotas.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {pendingCount > 0 && (
            <button
              type="button"
              onClick={handleGeocodePending}
              disabled={Boolean(batchLoading)}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 px-3.5 py-2 text-sm font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 disabled:opacity-60"
            >
              {batchLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Localizando {batchLoading.done}/{batchLoading.total}
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" />
                  Geocodificar Pendentes ({pendingCount})
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy-card px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Importar Planilha
          </button>
          <Magnet padding={50} magnetStrength={4} maxOffset={10} scale={1.02}>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-br-green px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-br-green-dark cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Novo Endereço
            </button>
          </Magnet>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card p-4 shadow-xs">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, rua, bairro, cidade ou CEP..."
            className="w-full rounded-xl border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy py-2 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'Todos', count: addresses.length },
              { id: 'clients', label: 'Clientes', count: clientsCount },
              { id: 'depots', label: 'Depósitos', count: depotsCount },
              { id: 'pending', label: 'Sem Coordenadas', count: pendingCount },
            ] as const
          ).map((tab) => {
            const active = filterType === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-br-green text-white'
                    : 'bg-slate-100 dark:bg-br-navy text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
                }`}
              >
                {tab.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    active
                      ? 'bg-br-yellow text-br-blue'
                      : 'bg-white dark:bg-br-navy-card text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card shadow-xs">
        {loading ? (
          <TableSkeleton />
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Nenhum endereço encontrado com os filtros atuais.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-br-navy-border bg-slate-50 dark:bg-br-navy/70 text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Cliente / Local</th>
                  <th className="px-5 py-3.5 font-semibold">Endereço</th>
                  <th className="px-5 py-3.5 font-semibold">CEP</th>
                  <th className="px-5 py-3.5 font-semibold">Mapa</th>
                  <th className="px-5 py-3.5 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-br-navy-border">
                {filtered.map((addr) => {
                  const geo = GEOCODE_STATUS_INFO[addr.geocode_status];
                  return (
                    <tr key={addr.id} className="hover:bg-slate-50/80 dark:hover:bg-white/5">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          {addr.is_depot ? (
                            <span
                              title="Ponto de partida / Depósito"
                              className="inline-flex items-center gap-1 rounded-md bg-br-blue px-2 py-0.5 text-[11px] font-bold text-br-yellow"
                            >
                              <Warehouse className="h-3 w-3" />
                              DEPÓSITO
                            </span>
                          ) : null}
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{addr.name}</span>
                        </div>
                        {addr.phone && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{addr.phone}</div>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">
                        <div>{formatAddressLine(addr)}</div>
                        {addr.delivery_window && (
                          <div className="text-xs font-semibold text-br-blue dark:text-blue-300 mt-0.5">
                            Janela: {addr.delivery_window}
                          </div>
                        )}
                        {addr.notes && (
                          <div className="text-xs text-amber-700 dark:text-br-yellow mt-0.5">Obs: {addr.notes}</div>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {addr.cep || '—'}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${geo.badgeClass}`}
                        >
                          <MapPin className="h-3 w-3" />
                          {geo.label}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(addr);
                              setModalOpen(true);
                            }}
                            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-br-green dark:hover:text-br-yellow"
                            title="Editar"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(addr)}
                            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-600 dark:hover:text-rose-400"
                            title="Remover"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <AddressModal
          address={editing}
          onClose={() => setModalOpen(false)}
          onSaved={() => {
            setModalOpen(false);
            void loadAddresses();
          }}
        />
      )}

      {importOpen && (
        <ImportModal
          onClose={() => setImportOpen(false)}
          onImported={() => {
            setImportOpen(false);
            void loadAddresses();
          }}
        />
      )}
    </div>
  );
}
