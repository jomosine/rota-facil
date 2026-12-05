import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  MapPin,
  Menu,
  Moon,
  Navigation,
  Route,
  Sun,
  Truck,
  X,
} from 'lucide-react';
import { AddressesPage } from './pages/AddressesPage';
import { DashboardPage, type NavTab } from './pages/DashboardPage';
import { DriversPage } from './pages/DriversPage';
import { PlannerPage } from './pages/PlannerPage';
import { RoutesPage } from './pages/RoutesPage';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Painel', icon: LayoutDashboard },
  { id: 'planner', label: 'Traçar Rotas', icon: Navigation },
  { id: 'routes', label: 'Rotas e Entregas', icon: Route },
  { id: 'addresses', label: 'Endereços', icon: MapPin },
  { id: 'drivers', label: 'Motoristas', icon: Truck },
];

type Theme = 'light' | 'dark';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedRouteId, setSelectedRouteId] = useState<number | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('rotafacil-theme', theme);
    } catch {
      // Ignora indisponibilidade de storage
    }
  }, [theme]);

  function toggleTheme() {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }

  function navigateTo(tab: NavTab) {
    setActiveTab(tab);
    if (tab !== 'routes') {
      setSelectedRouteId(null);
    }
    setMobileMenuOpen(false);
  }

  function openRouteDetail(routeId: number) {
    setSelectedRouteId(routeId);
    setActiveTab('routes');
    setMobileMenuOpen(false);
  }

  return (
    <div className="flex min-h-screen flex-col lg:flex-row bg-[#f5f8fc] text-slate-900 dark:bg-br-navy dark:text-slate-100 transition-colors">
      {/* Faixa tricolor superior mobile */}
      <div
        className="h-1 w-full shrink-0 lg:hidden"
        style={{ background: 'linear-gradient(90deg, #009c3b 0%, #ffdf00 50%, #002776 100%)' }}
      />

      {/* Header Mobile */}
      <header className="flex h-14 items-center justify-between border-b border-white/10 bg-br-blue dark:bg-[#051024] px-4 text-white lg:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="shrink-0 rounded-lg p-[1.5px]"
            style={{ background: 'linear-gradient(135deg, #009c3b 0%, #ffdf00 58%, #0041b8 100%)' }}
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-[7px] bg-[#051024] text-xs font-extrabold tracking-tight text-white">
              MN
            </div>
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold leading-tight text-white">
              Mota Neto Sistemas Inteligentes
            </div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-br-yellow">
              ROTA FÁCIL
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
            title={theme === 'dark' ? 'Tema Claro' : 'Tema Escuro'}
            className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10 hover:text-white"
          >
            {theme === 'dark' ? <Sun className="h-5 w-5 text-br-yellow" /> : <Moon className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Sidebar */}
      <aside
        className={`${
          mobileMenuOpen ? 'flex' : 'hidden'
        } lg:flex w-full lg:w-64 shrink-0 bg-br-blue dark:bg-[#051024] border-r border-[#001d59] dark:border-br-navy-border text-slate-100 flex-col`}
      >
        <div
          className="hidden lg:block h-1 w-full shrink-0"
          style={{ background: 'linear-gradient(90deg, #009c3b 0%, #ffdf00 50%, #0041b8 100%)' }}
        />

        <div className="hidden lg:flex items-center gap-3 px-4 py-5 border-b border-white/10">
          <div
            className="shrink-0 rounded-xl p-[1.5px] shadow-sm"
            style={{ background: 'linear-gradient(135deg, #009c3b 0%, #ffdf00 58%, #0041b8 100%)' }}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#051024] text-sm font-extrabold tracking-tight text-white">
              MN
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-bold leading-snug tracking-tight text-white">
              Mota Neto Sistemas Inteligentes
            </div>
            <div className="mt-0.5 text-[11px] font-bold uppercase tracking-wider text-br-yellow">
              ROTA FÁCIL
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-br-green text-white border-l-4 border-br-yellow shadow-xs font-semibold'
                    : 'text-blue-100/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3 space-y-3">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex w-full items-center justify-between rounded-xl bg-white/10 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-white/15 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-br-yellow" />
              ) : (
                <Moon className="h-4 w-4 text-br-yellow" />
              )}
              {theme === 'dark' ? 'Tema Escuro' : 'Tema Claro'}
            </span>
            <span
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                theme === 'dark' ? 'bg-br-green' : 'bg-white/25'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                  theme === 'dark' ? 'translate-x-4' : 'translate-x-1'
                }`}
              />
            </span>
          </button>

          <div className="hidden lg:block px-1 text-[11px] text-blue-200/70">
            Mapas via OpenStreetMap • OSRM • ViaCEP
          </div>
        </div>
      </aside>

      {/* Conteúdo Principal */}
      <main className="flex-1 min-w-0 overflow-y-auto">
        {activeTab === 'dashboard' && (
          <DashboardPage onNavigate={navigateTo} onOpenRouteDetail={openRouteDetail} />
        )}
        {activeTab === 'planner' && <PlannerPage onRouteSaved={openRouteDetail} />}
        {activeTab === 'routes' && (
          <RoutesPage selectedRouteId={selectedRouteId} onSelectRouteId={setSelectedRouteId} />
        )}
        {activeTab === 'addresses' && <AddressesPage />}
        {activeTab === 'drivers' && <DriversPage />}
      </main>
    </div>
  );
}
