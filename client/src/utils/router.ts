import { useCallback, useEffect, useState } from 'react';
import type { NavTab } from '../types';

export interface AppRouteState {
  tab: NavTab;
  routeId: number | null;
  driverMode: boolean;
}

const TAB_TO_PATH: Record<NavTab, string> = {
  dashboard: '/',
  planner: '/tracar',
  routes: '/rotas',
  addresses: '/enderecos',
  drivers: '/motoristas',
};

export function parseAppLocation(pathname: string): AppRouteState {
  const clean = String(pathname || '/').replace(/\/+$/, '') || '/';

  if (clean === '/' || clean === '/painel') {
    return { tab: 'dashboard', routeId: null, driverMode: false };
  }
  if (clean === '/tracar' || clean === '/planejador') {
    return { tab: 'planner', routeId: null, driverMode: false };
  }
  if (clean === '/enderecos') {
    return { tab: 'addresses', routeId: null, driverMode: false };
  }
  if (clean === '/motoristas') {
    return { tab: 'drivers', routeId: null, driverMode: false };
  }
  if (clean === '/rotas') {
    return { tab: 'routes', routeId: null, driverMode: false };
  }

  const routeMatch = clean.match(/^\/rotas\/(\d+)(\/motorista)?$/);
  if (routeMatch) {
    const id = Number(routeMatch[1]);
    if (Number.isSafeInteger(id) && id > 0) {
      return {
        tab: 'routes',
        routeId: id,
        driverMode: Boolean(routeMatch[2]),
      };
    }
  }

  return { tab: 'dashboard', routeId: null, driverMode: false };
}

export function buildAppPath(route: AppRouteState): string {
  if (route.tab === 'routes' && route.routeId && route.routeId > 0) {
    return route.driverMode
      ? `/rotas/${route.routeId}/motorista`
      : `/rotas/${route.routeId}`;
  }
  return TAB_TO_PATH[route.tab] || '/';
}

export function useAppRouter() {
  const [route, setRoute] = useState<AppRouteState>(() =>
    parseAppLocation(window.location.pathname)
  );

  useEffect(() => {
    function onPopState() {
      setRoute(parseAppLocation(window.location.pathname));
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((next: AppRouteState, replace = false) => {
    const nextPath = buildAppPath(next);
    if (window.location.pathname !== nextPath) {
      if (replace) {
        window.history.replaceState(null, '', nextPath);
      } else {
        window.history.pushState(null, '', nextPath);
      }
    }
    setRoute(next);
  }, []);

  return { route, navigate };
}
