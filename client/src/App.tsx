import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Navigation,
  Route,
  Sun,
  Truck,
  X,
} from 'lucide-react';
import { api, UNAUTHORIZED_EVENT } from './api';
import { AuthScreen } from './components/AuthScreen';
import { ContactFloatingButton } from './components/ContactFloatingButton';
import { Magnet } from './components/Magnet';
import { ToastProvider } from './components/Toast';
import type { AuthSessionResponse, AuthUser, NavTab } from './types';
import { useAppRouter } from './utils/router';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const PlannerPage = lazy(() =>
  import('./pages/PlannerPage').then((m) => ({ default: m.PlannerPage }))
);
const RoutesPage = lazy(() =>
  import('./pages/RoutesPage').then((m) => ({ default: m.RoutesPage }))
);
const AddressesPage = lazy(() =>
  import('./pages/AddressesPage').then((m) => ({ default: m.AddressesPage }))
);
const DriversPage = lazy(() =>
  import('./pages/DriversPage').then((m) => ({ default: m.DriversPage }))
);

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Painel', icon: LayoutDashboard },
  { id: 'planner', label: 'Traçar Rotas', icon: Navigation },
  { id: 'routes', label: 'Rotas e Entregas', icon: Route },
  { id: 'addresses', label: 'Endereços', icon: MapPin },
  { id: 'drivers', label: 'Motoristas', icon: Truck },
];

type Theme = 'light' | 'dark';

export default function App() {
  const { route, navigate } = useAppRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  );
  const [authLoading, setAuthLoading] = useState(true);
  const [authState, setAuthState] = useState<AuthSessionResponse | null>(null);

  const checkSession = useCallback(async () => {
    setAuthLoading(true);
    try {
      const session = await api.getAuthMe();
      setAuthState(session);
    } catch {
      setAuthState({
        authenticated: false,
        authRequired: true,
        setupRequired: false,
        user: null,
      });
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  useEffect(() => {
    function handleUnauthorized() {
      void checkSession();
    }
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [checkSession]);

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

  function handleAuthenticated(user: AuthUser) {
    setAuthState({
      authenticated: true,
      authRequired: true,
      setupRequired: false,
      user,
    });
  }

  async function handleLogout() {
    try {
      await api.logout();
    } finally {
      setAuthState((prev) => ({
        authenticated: false,
        authRequired: prev?.authRequired ?? true,
        setupRequired: false,
        user: null,
      }));
      setMobileMenuOpen(false);
    }
  }

  function navigateTo(tab: NavTab) {
    navigate({ tab, routeId: null, driverMode: false });
    setMobileMenuOpen(false);
  }

  function openRouteDetail(routeId: number, driverMode = false) {
    navigate({ tab: 'routes', routeId, driverMode });
    setMobileMenuOpen(false);
  }

  if (authLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#f5f8fc] dark:bg-br-navy">
        <Loader2 className="h-8 w-8 animate-spin text-br-green" />
      </div>
    );
  }

  if (!authState?.authenticated) {
    return (
      <>
        <AuthScreen
          setupRequired={Boolean(authState?.setupRequired)}
          theme={theme}
          onToggleTheme={toggleTheme}
          onAuthenticated={handleAuthenticated}
        />
        <ContactFloatingButton />
      </>
    );
  }

  return (
    <ToastProvider>
      <div className="flex h-screen flex-col overflow-hidden bg-[#f5f8fc] text-slate-900 dark:bg-br-navy dark:text-slate-100 transition-colors">
        {/* Barra Superior */}
        <header className="shrink-0 bg-br-blue dark:bg-[#051024] border-b border-[#001d59] dark:border-br-navy-border text-white shadow-sm">
          <div
            className="h-1 w-full"
            style={{ background: 'linear-gradient(90deg, #009c3b 0%, #ffdf00 50%, #002776 100%)' }}
          />

          <div className="flex min-h-16 items-center justify-between gap-4 px-4 lg:px-6">
            {/* Marca */}
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
            >
              <Magnet padding={40} magnetStrength={4} maxOffset={6} tilt={6}>
                <div
                  className="shrink-0 rounded-xl p-[1.5px] shadow-sm"
                  style={{
                    background: 'linear-gradient(135deg, #009c3b 0%, #ffdf00 58%, #0041b8 100%)',
                  }}
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#051024] text-xs font-extrabold tracking-tight text-white">
                    MN
                  </div>
                </div>
              </Magnet>
              <div className="min-w-0">
                <div className="truncate text-sm font-bold leading-tight tracking-tight text-white">
                  Mota Neto Sistemas Inteligentes
                </div>
                <div className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-br-yellow">
                  ROTA FÁCIL
                </div>
              </div>
            </button>

            {/* Navegação Horizontal Desktop */}
            <nav className="hidden lg:flex items-center gap-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = route.tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-br-green text-white border-b-2 border-br-yellow shadow-xs font-semibold'
                        : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Ações à Direita */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
                title={theme === 'dark' ? 'Mudar para Tema Claro' : 'Mudar para Tema Escuro'}
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-br-yellow" />
                ) : (
                  <Moon className="h-4 w-4 text-br-yellow" />
                )}
                <span className="hidden sm:inline">
                  {theme === 'dark' ? 'Tema Escuro' : 'Tema Claro'}
                </span>
              </button>

              {authState.authRequired && (
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  title={authState.user ? `Sair (${authState.user.email})` : 'Sair'}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500/80 transition-colors cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden sm:inline">Sair</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Abrir menu"
                className="rounded-xl p-2 text-blue-100 hover:bg-white/10 lg:hidden"
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
          </div>

          {/* Menu Dropdown Mobile */}
          {mobileMenuOpen && (
            <nav className="border-t border-white/10 px-4 py-3 space-y-1 lg:hidden">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = route.tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-br-green text-white border-l-4 border-br-yellow shadow-xs font-semibold'
                        : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          )}
        </header>

        {/* Conteúdo Principal */}
        <main className="flex-1 min-h-0 overflow-y-auto">
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center">
                <Loader2 className="h-7 w-7 animate-spin text-br-green" />
              </div>
            }
          >
            <div key={route.tab} className="h-full animate-page-enter">
              {route.tab === 'dashboard' && (
                <DashboardPage
                  onNavigate={navigateTo}
                  onOpenRouteDetail={(id) => openRouteDetail(id, false)}
                />
              )}
              {route.tab === 'planner' && (
                <PlannerPage onRouteSaved={(id) => openRouteDetail(id, false)} />
              )}
              {route.tab === 'routes' && (
                <RoutesPage
                  selectedRouteId={route.routeId}
                  driverMode={route.driverMode}
                  onSelectRouteId={(id, driverMode = false) =>
                    navigate({ tab: 'routes', routeId: id, driverMode })
                  }
                />
              )}
              {route.tab === 'addresses' && <AddressesPage />}
              {route.tab === 'drivers' && <DriversPage />}
            </div>
          </Suspense>
        </main>
        <ContactFloatingButton />
      </div>
    </ToastProvider>
  );
}
