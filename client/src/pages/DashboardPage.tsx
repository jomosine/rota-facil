import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Database,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Route,
  Sparkles,
  Truck,
} from 'lucide-react';
import { api } from '../api';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { Magnet } from '../components/Magnet';
import { DashboardSkeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import type { DashboardStats, NavTab } from '../types';
import { formatDatePtBr, formatDistance, formatDuration, ROUTE_STATUS_INFO } from '../utils/format';

export type { NavTab };

interface DashboardPageProps {
  onNavigate: (tab: NavTab) => void;
  onOpenRouteDetail: (routeId: number) => void;
}

export function DashboardPage({ onNavigate, onOpenRouteDetail }: DashboardPageProps) {
  const toast = useToast();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getDashboard();
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar painel.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSeedSampleData() {
    setSeeding(true);
    try {
      const res = await api.seedSampleData();
      toast.success(
        `Dados carregados: ${res.insertedAddresses} endereço(s) e ${res.insertedDrivers} motorista(s).`
      );
      await loadDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao carregar dados de exemplo.');
    } finally {
      setSeeding(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, []);

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error || !stats) {
    return (
      <div className="p-6 max-w-3xl mx-auto">
        <div className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-6 text-center space-y-4">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400">
            <AlertCircle className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Não foi possível carregar o painel
            </h2>
            <p className="text-sm text-red-700 dark:text-red-300">
              {error || 'Resposta inválida do servidor.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="inline-flex items-center gap-2 rounded-xl bg-br-green px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-br-green-dark cursor-pointer transition-colors"
          >
            <RefreshCw className="h-4 w-4" />
            Tentar novamente
          </button>
        </div>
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

        <Magnet padding={60} magnetStrength={3.5} maxOffset={12} scale={1.02}>
          <button
            type="button"
            onClick={() => onNavigate('planner')}
            className="group relative overflow-hidden cursor-pointer inline-flex items-center gap-2 rounded-xl bg-br-green px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all duration-300 ease-out hover:-translate-y-0.5 hover:bg-br-green-dark hover:shadow-lg hover:shadow-emerald-500/30 active:translate-y-0 active:scale-[0.98]"
          >
            <span aria-hidden="true" className="btn-sheen" />
            <Navigation className="relative h-4 w-4 transition-transform duration-300 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:rotate-12 group-hover:scale-110" />
            <span className="relative">Traçar Nova Rota</span>
          </button>
        </Magnet>
      </div>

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
                Cadastre seus clientes e pontos de partida manualmente ou importe uma planilha
                CSV/Excel para começar a traçar suas rotas de entrega.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Magnet padding={44} magnetStrength={4} maxOffset={9} disabled={seeding}>
                <button
                  type="button"
                  onClick={() => void handleSeedSampleData()}
                  disabled={seeding}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 shadow-xs hover:bg-slate-50 dark:hover:bg-white/10 disabled:opacity-60 cursor-pointer transition-colors"
                >
                  {seeding ? (
                    <Loader2 className="h-4 w-4 animate-spin text-br-green" />
                  ) : (
                    <Database className="h-4 w-4 text-br-blue dark:text-br-yellow" />
                  )}
                  {seeding ? 'Carregando...' : 'Carregar Dados de Exemplo'}
                </button>
              </Magnet>
              <Magnet padding={48} magnetStrength={3.5} maxOffset={10} scale={1.02}>
                <button
                  type="button"
                  onClick={() => onNavigate('addresses')}
                  className="inline-flex items-center gap-2 rounded-xl bg-br-green px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-br-green-dark cursor-pointer transition-colors"
                >
                  <MapPin className="h-4 w-4" />
                  Cadastrar Endereços
                </button>
              </Magnet>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div
          onClick={() => onNavigate('addresses')}
          className="group relative overflow-hidden cursor-pointer rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card p-5 shadow-xs transition-all duration-300 ease-out hover:-translate-y-1.5 hover:shadow-xl active:translate-y-0 active:scale-[0.985] hover:border-br-green dark:hover:border-emerald-400 hover:shadow-emerald-500/15"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-gradient-to-r from-br-green to-emerald-400 transition-transform duration-300 ease-out group-hover:scale-x-100"
          />
          <span aria-hidden="true" className="kpi-card-sheen" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Endereços
            </span>
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/60 p-2 text-br-green dark:text-emerald-400 transition-all duration-300 ease-out group-hover:scale-110 group-hover:-rotate-6 group-hover:bg-br-green group-hover:text-white dark:group-hover:bg-br-green dark:group-hover:text-white group-hover:shadow-md group-hover:shadow-emerald-500/25">
              <MapPin className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900 dark:text-slate-100 transition-transform duration-300 ease-out group-hover:translate-x-0.5">
            <AnimatedNumber value={stats.totalAddresses} />
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {stats.geocodedAddresses} localizados no mapa • {stats.depotsCount} depósito(s)
            </span>
            <ArrowUpRight className="h-4 w-4 shrink-0 opacity-0 -translate-x-1 translate-y-1 transition-all duration-300 ease-out group-hover:opacity-100 group-hover:translate-x-0 group-hover:translate-y-0 text-br-green dark:text-emerald-400" />
          </div>
        </div>

        <div
          onClick={() => onNavigate('drivers')}
          className="group relative overflow-hidden cursor-pointer rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card p-5 shadow-xs transition-all duration-300 ease-out hover:-translate-y-1.5 hover:shadow-xl active:translate-y-0 active:scale-[0.985] hover:border-br-blue dark:hover:border-blue-400 hover:shadow-blue-500/15"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-gradient-to-r from-br-blue to-blue-400 transition-transform duration-300 ease-out group-hover:scale-x-100"
          />
          <span aria-hidden="true" className="kpi-card-sheen" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Motoristas Ativos
            </span>
            <div className="rounded-lg bg-blue-50 dark:bg-blue-950/60 p-2 text-br-blue dark:text-blue-400 transition-all duration-300 ease-out group-hover:scale-110 group-hover:-rotate-6 group-hover:bg-br-blue group-hover:text-white dark:group-hover:bg-blue-500 dark:group-hover:text-white group-hover:shadow-md group-hover:shadow-blue-500/25">
              <Truck className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900 dark:text-slate-100 transition-transform duration-300 ease-out group-hover:translate-x-0.5">
            <AnimatedNumber value={stats.activeDrivers} />
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Disponíveis para roteirização</span>
            <ArrowUpRight className="h-4 w-4 shrink-0 opacity-0 -translate-x-1 translate-y-1 transition-all duration-300 ease-out group-hover:opacity-100 group-hover:translate-x-0 group-hover:translate-y-0 text-br-blue dark:text-blue-400" />
          </div>
        </div>

        <div
          onClick={() => onNavigate('routes')}
          className="group relative overflow-hidden cursor-pointer rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card p-5 shadow-xs transition-all duration-300 ease-out hover:-translate-y-1.5 hover:shadow-xl active:translate-y-0 active:scale-[0.985] hover:border-amber-500 dark:hover:border-br-yellow hover:shadow-amber-500/15"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-gradient-to-r from-amber-500 to-br-yellow transition-transform duration-300 ease-out group-hover:scale-x-100"
          />
          <span aria-hidden="true" className="kpi-card-sheen" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Rotas Salvas
            </span>
            <div className="rounded-lg bg-amber-50 dark:bg-amber-950/50 p-2 text-amber-600 dark:text-br-yellow transition-all duration-300 ease-out group-hover:scale-110 group-hover:-rotate-6 group-hover:bg-amber-500 group-hover:text-white dark:group-hover:bg-br-yellow dark:group-hover:text-br-blue group-hover:shadow-md group-hover:shadow-amber-500/25">
              <Route className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900 dark:text-slate-100 transition-transform duration-300 ease-out group-hover:translate-x-0.5">
            <AnimatedNumber
              value={
                stats.routesByStatus.planejada +
                stats.routesByStatus.em_rota +
                stats.routesByStatus.concluida
              }
            />
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {stats.routesByStatus.em_rota} em rota • {stats.routesByStatus.planejada} planejadas
              {stats.routesByStatus.cancelada > 0
                ? ` • ${stats.routesByStatus.cancelada} cancelada(s)`
                : ''}
            </span>
            <ArrowUpRight className="h-4 w-4 shrink-0 opacity-0 -translate-x-1 translate-y-1 transition-all duration-300 ease-out group-hover:opacity-100 group-hover:translate-x-0 group-hover:translate-y-0 text-amber-600 dark:text-br-yellow" />
          </div>
        </div>

        <div
          onClick={() => onNavigate('routes')}
          className="group relative overflow-hidden cursor-pointer rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card p-5 shadow-xs transition-all duration-300 ease-out hover:-translate-y-1.5 hover:shadow-xl active:translate-y-0 active:scale-[0.985] hover:border-br-green dark:hover:border-emerald-400 hover:shadow-emerald-500/15"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-gradient-to-r from-br-green to-emerald-400 transition-transform duration-300 ease-out group-hover:scale-x-100"
          />
          <span aria-hidden="true" className="kpi-card-sheen" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Entregas Concluídas
            </span>
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/60 p-2 text-br-green dark:text-emerald-400 transition-all duration-300 ease-out group-hover:scale-110 group-hover:-rotate-6 group-hover:bg-br-green group-hover:text-white dark:group-hover:bg-br-green dark:group-hover:text-white group-hover:shadow-md group-hover:shadow-emerald-500/25">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900 dark:text-slate-100 transition-transform duration-300 ease-out group-hover:translate-x-0.5">
            <AnimatedNumber value={stats.deliveryStats.delivered} />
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
            <ArrowUpRight className="h-4 w-4 shrink-0 opacity-0 -translate-x-1 translate-y-1 transition-all duration-300 ease-out group-hover:opacity-100 group-hover:translate-x-0 group-hover:translate-y-0 text-br-green dark:text-emerald-400" />
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-br-navy-border px-6 py-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Rotas Recentes</h2>
          <button
            type="button"
            onClick={() => onNavigate('routes')}
            className="group inline-flex items-center gap-1 cursor-pointer text-xs font-semibold text-br-green dark:text-br-yellow transition-colors hover:text-br-green-dark dark:hover:text-amber-300"
          >
            <span>Ver todas</span>
            <span
              aria-hidden="true"
              className="inline-block transition-transform duration-200 ease-out group-hover:translate-x-1"
            >
              →
            </span>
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
                  className="group relative overflow-hidden flex flex-wrap items-center justify-between gap-4 px-6 py-4 cursor-pointer transition-all duration-300 ease-out hover:bg-emerald-50/60 dark:hover:bg-white/[0.06] active:scale-[0.995]"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-1 origin-top scale-y-0 bg-gradient-to-b from-br-green to-emerald-400 transition-transform duration-300 ease-out group-hover:scale-y-100"
                    style={route.driver_color ? { background: route.driver_color } : undefined}
                  />
                  <span aria-hidden="true" className="kpi-card-sheen" />

                  <div className="relative space-y-1 transition-transform duration-300 ease-out group-hover:translate-x-1.5">
                    <div className="flex items-center gap-2.5">
                      {route.driver_color && (
                        <span
                          className="h-3 w-3 rounded-full transition-transform duration-300 ease-out group-hover:scale-125 group-hover:ring-4 group-hover:ring-emerald-500/15"
                          style={{ backgroundColor: route.driver_color }}
                        />
                      )}
                      <span className="font-semibold text-slate-900 dark:text-slate-100 transition-colors duration-200 group-hover:text-br-green dark:group-hover:text-br-yellow">
                        {route.name}
                      </span>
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

                  <div className="relative flex items-center gap-3 min-w-[180px]">
                    <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-br-navy overflow-hidden">
                      <div
                        className="h-full bg-br-green transition-all duration-300 group-hover:brightness-110"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {route.delivered_stops}/{route.total_stops}
                    </span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-br-green dark:text-br-yellow opacity-0 -translate-x-1.5 translate-y-1 transition-all duration-300 ease-out group-hover:opacity-100 group-hover:translate-x-0 group-hover:translate-y-0" />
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
