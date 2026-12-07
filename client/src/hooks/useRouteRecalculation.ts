import { useCallback, type Dispatch, type SetStateAction } from 'react';
import { api } from '../api';
import { useToast } from '../components/Toast';
import type { Address, PlannedRoute, PlannedStop } from '../types';

interface UseRouteRecalculationParams {
  depotId: number | '';
  returnToDepot: boolean;
  plannedRoutes: PlannedRoute[];
  setPlannedRoutes: Dispatch<SetStateAction<PlannedRoute[]>>;
  setAddresses: Dispatch<SetStateAction<Address[]>>;
  setRecalculating: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string>>;
}

export function useRouteRecalculation({
  depotId,
  returnToDepot,
  plannedRoutes,
  setPlannedRoutes,
  setAddresses,
  setRecalculating,
  setError,
}: UseRouteRecalculationParams) {
  const toast = useToast();

  const recalculateFromStops = useCallback(
    async (routeIdx: number, nextStops: PlannedStop[], driverId: number | null) => {
      if (!depotId || nextStops.length === 0) return;

      setRecalculating(true);
      try {
        const updated = await api.recalculateRoute({
          depotId: Number(depotId),
          stopAddressIds: nextStops.map((s) => s.id),
          driverId,
          returnToDepot,
        });
        setPlannedRoutes((prev) => prev.map((r, idx) => (idx === routeIdx ? updated : r)));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao recalcular rota.');
      } finally {
        setRecalculating(false);
      }
    },
    [depotId, returnToDepot, setError, setPlannedRoutes, setRecalculating]
  );

  const moveStop = useCallback(
    async (routeIdx: number, fromIndex: number, toIndex: number) => {
      const targetRoute = plannedRoutes[routeIdx];
      if (!targetRoute || !depotId) return;
      if (toIndex < 0 || toIndex >= targetRoute.stops.length || fromIndex === toIndex) return;

      const updated = [...targetRoute.stops];
      const [moved] = updated.splice(fromIndex, 1);
      updated.splice(toIndex, 0, moved);

      const reindexed: PlannedStop[] = updated.map((stop, idx) => ({
        ...stop,
        stopOrder: idx + 1,
      }));

      setPlannedRoutes((prev) =>
        prev.map((r, idx) => (idx === routeIdx ? { ...r, stops: reindexed } : r))
      );

      await recalculateFromStops(routeIdx, reindexed, targetRoute.driver?.id ?? null);
      toast.info('Ordem atualizada e rota recalculada.');
    },
    [depotId, plannedRoutes, recalculateFromStops, setPlannedRoutes, toast]
  );

  const updateStopCoordinates = useCallback(
    async (routeIdx: number, stopId: number, newCoords: { lat: number; lng: number }) => {
      const targetRoute = plannedRoutes[routeIdx];
      if (!targetRoute || !depotId) return;

      const updatedStops: PlannedStop[] = targetRoute.stops.map((stop) =>
        stop.id === stopId
          ? {
              ...stop,
              lat: newCoords.lat,
              lng: newCoords.lng,
              geocode_status: 'manual',
            }
          : stop
      );

      setPlannedRoutes((prev) =>
        prev.map((r, idx) => (idx === routeIdx ? { ...r, stops: updatedStops } : r))
      );
      setAddresses((prev) =>
        prev.map((addr) =>
          addr.id === stopId
            ? { ...addr, lat: newCoords.lat, lng: newCoords.lng, geocode_status: 'manual' }
            : addr
        )
      );

      try {
        await api.updateAddress(stopId, {
          lat: newCoords.lat,
          lng: newCoords.lng,
          geocode_status: 'manual',
        });
        await recalculateFromStops(routeIdx, updatedStops, targetRoute.driver?.id ?? null);
        toast.success('Posição ajustada manualmente e rota recalculada.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao atualizar coordenadas do pino.');
      }
    },
    [depotId, plannedRoutes, recalculateFromStops, setAddresses, setError, setPlannedRoutes, toast]
  );

  return { moveStop, updateStopCoordinates, recalculateFromStops };
}
