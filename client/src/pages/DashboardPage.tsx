import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Database,
  Loader2,
  MapPin,
  Navigation,
  Route,
  Sparkles,
  Truck,
} from 'lucide-react';
import { api } from '../api';
import type { DashboardStats } from '../types';
import { formatDatePtBr, formatDistance, formatDuration, ROUTE_STATUS_INFO } from '../utils/format';

export type NavTab = 'dashboard' | 'planner' | 'routes' | 'addresses' | 'drivers';

interface DashboardPageProps {
  onNavigate: (tab: NavTab) => void;
  onOpenRouteDetail: (routeId: number) => void;
}

export function DashboardPage({ onNavigate, onOpenRouteDetail }: DashboardPageProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState('');

  async function loadDashboard() {
    setLoading(true);
    try {
      const data = await api.getDashboard();
      setStats(data);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, []);

  async function handleSeed() {
    setSeeding(true);
    setSeedMessage('');
    try {
      const res = await api.seedSampleData();
      setSeedMessage(
        `${res.insertedAddresses} endereços e ${res.insertedDrivers} motoristas de exemplo adicionados.`
      );
      await loadDashboard();
    } finally {
      setSeeding(false);
    }
  }

  if (loading || !stats) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-br-green" />
      </div>
    );
  }

  const isEmpty = stats.totalAddresses === 0 && stats.activeDrivers === 0;

  return (
    <div className="space-y-6 p-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Painel de Entregas</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Visão geral de endereços, motoristas e rotas traçadas.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleSeed}
            disabled={seeding}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy-card px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 disabled:opacity-50"
          >
            {seeding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
            Carregar dados de exemplo
          </button>
          <button
            type="button"
            onClick={() => onNavigate('planner')}
            className="inline-flex items-center gap-2 rounded-xl bg-br-green px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-br-green-dark"
          >
            <Navigation className="h-4 w-4" />
            Traçar Nova Rota
          </button>
        </div>
      </div>

      {seedMessage && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-4 py-3 text-sm font-medium text-br-green-dark dark:text-emerald-300">
          {seedMessage}
        </div>
      )}

      {isEmpty && (
        <div className="rounded-2xl border border-emerald-200 dark:border-br-navy-border bg-gradient-to-r from-emerald-50 via-amber-50/70 to-blue-50 dark:from-emerald-950/40 dark:via-br-navy-card dark:to-blue-950/50 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-br-yellow px-3 py-0.5 text-xs font-bold text-br-blue">
                <Sparkles className="h-3.5 w-3.5" />
                Comece em segundos
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Seu sistema está pronto para receber endereços!
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Cadastre seus clientes manualmente, importe uma planilha CSV/Excel ou carregue nossos
                endereços e motoristas de exemplo em São Paulo para testar o traçador de rotas agora.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="inline-flex items-center gap-2 rounded-xl bg-br-green px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-br-green-dark"
            >
              {seeding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Carregar Exemplo (São Paulo)
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div
          onClick={() => onNavigate('addresses')}
          className="group cursor-pointer rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card p-5 shadow-xs hover:shadow-md hover:border-br-green dark:hover:border-br-green transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Endereços
            </span>
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/60 p-2 text-br-green dark:text-emerald-400">
              <MapPin className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900 dark:text-slate-100">{stats.totalAddresses}</div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {stats.geocodedAddresses} localizados no mapa • {stats.depotsCount} depósito(s)
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-0 group-hover:opacity-100 text-br-green dark:text-br-yellow transition-opacity" />
          </div>
        </div>

        <div
          onClick={() => onNavigate('drivers')}
          className="group cursor-pointer rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card p-5 shadow-xs hover:shadow-md hover:border-br-green dark:hover:border-br-green transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Motoristas Ativos
            </span>
            <div className="rounded-lg bg-blue-50 dark:bg-blue-950/60 p-2 text-br-blue dark:text-blue-400">
              <Truck className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900 dark:text-slate-100">{stats.activeDrivers}</div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Disponíveis para roteirização</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-0 group-hover:opacity-100 text-br-green dark:text-br-yellow transition-opacity" />
          </div>
        </div>

        <div
          onClick={() => onNavigate('routes')}
          className="group cursor-pointer rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card p-5 shadow-xs hover:shadow-md hover:border-br-green dark:hover:border-br-green transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Rotas Salvas
            </span>
            <div className="rounded-lg bg-amber-50 dark:bg-amber-950/50 p-2 text-amber-600 dark:text-br-yellow">
              <Route className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900 dark:text-slate-100">
            {stats.routesByStatus.planejada +
              stats.routesByStatus.em_rota +
              stats.routesByStatus.concluida}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {stats.routesByStatus.em_rota} em rota • {stats.routesByStatus.planejada} planejadas
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-0 group-hover:opacity-100 text-br-green dark:text-br-yellow transition-opacity" />
          </div>
        </div>

        <div
          onClick={() => onNavigate('routes')}
          className="group cursor-pointer rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card p-5 shadow-xs hover:shadow-md hover:border-br-green dark:hover:border-br-green transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Entregas Concluídas
            </span>
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/60 p-2 text-br-green dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900 dark:text-slate-100">
            {stats.deliveryStats.delivered}
            <span className="text-base font-medium text-slate-400">
              {' '}
              / {stats.deliveryStats.total}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {stats.deliveryStats.pending + stats.deliveryStats.inRoute} pendentes •{' '}
              {stats.deliveryStats.failed} falhas
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-0 group-hover:opacity-100 text-br-green dark:text-br-yellow transition-opacity" />
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-br-navy-border px-6 py-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Rotas Recentes</h2>
          <button
            type="button"
            onClick={() => onNavigate('routes')}
            className="text-xs font-semibold text-br-green dark:text-br-yellow hover:opacity-80"
          >
            Ver todas →
          </button>
        </div>

        {stats.recentRoutes.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Nenhuma rota salva ainda. Vá em <strong>Traçar Rotas</strong> para criar sua primeira rota.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-br-navy-border">
            {stats.recentRoutes.map((route) => {
              const info = ROUTE_STATUS_INFO[route.status];
              const pct =
                route.total_stops > 0
                  ? Math.round((route.delivered_stops / route.total_stops) * 100)
                  : 0;
              return (
                <div
                  key={route.id}
                  onClick={() => onOpenRouteDetail(route.id)}
                  className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      {route.driver_color && (
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: route.driver_color }}
                        />
                      )}
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{route.name}</span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${info.badgeClass}`}
                      >
                        {info.label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDatePtBr(route.scheduled_date)} •{' '}
                      {route.driver_name || 'Sem motorista'} •{' '}
                      {formatDistance(route.total_distance_m)} •{' '}
                      {formatDuration(route.total_duration_s)}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 min-w-[160px]">
                    <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-br-navy overflow-hidden">
                      <div
                        className="h-full bg-br-green transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {route.delivered_stops}/{route.total_stops}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
