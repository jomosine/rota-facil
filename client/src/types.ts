export type NavTab = 'dashboard' | 'planner' | 'routes' | 'addresses' | 'drivers';

export type GeocodeStatus = 'ok' | 'manual' | 'pending' | 'failed';
export type GeocodePrecision = 'exact' | 'manual' | 'street_approx' | 'cep' | 'fallback';

export interface GeocodePreviewResponse {
  lat: number;
  lng: number;
  precision: GeocodePrecision;
  status_geo: 'geocoded' | 'fallback';
  fromCache: boolean;
}

export interface GeocodeAddressResponse {
  address: Address;
  precision: GeocodePrecision;
  status_geo: 'geocoded' | 'fallback';
  fromCache: boolean;
}

export type RouteStatus = 'planejada' | 'em_rota' | 'concluida' | 'cancelada';
export type StopStatus = 'pendente' | 'em_rota' | 'entregue' | 'falha';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: string;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  authRequired: boolean;
  setupRequired: boolean;
  user: AuthUser | null;
}

export interface Address {
  id: number;
  name: string;
  phone: string;
  email: string;
  cep: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  notes: string;
  delivery_window?: string;
  lat: number | null;
  lng: number | null;
  geocode_status: GeocodeStatus;
  is_depot: number;
  active: number;
  created_at: string;
  updated_at: string;
}

export interface Driver {
  id: number;
  name: string;
  phone: string;
  vehicle_type: string;
  vehicle_plate: string;
  max_stops: number;
  color: string;
  active: number;
  created_at: string;
}

export interface PlannedStop extends Address {
  stopOrder: number;
  legDistanceM: number;
  legDurationS: number;
}

export interface PlannedRoute {
  driver: Driver | null;
  depot: Address;
  returnToDepot: boolean;
  stops: PlannedStop[];
  polyline: [number, number][];
  totalDistanceM: number;
  totalDurationS: number;
  returnLeg?: { distanceM: number; durationS: number } | null;
  fallback: boolean;
}

export interface RouteStop {
  id: number;
  route_id: number;
  address_id: number | null;
  stop_order: number;
  recipient_name: string;
  full_address: string;
  phone: string;
  notes: string;
  delivery_window?: string;
  lat: number;
  lng: number;
  status: StopStatus;
  leg_distance_m: number;
  leg_duration_s: number;
  delivered_at: string | null;
  delivery_notes: string;
}

export interface SavedRouteSummary {
  id: number;
  name: string;
  scheduled_date: string;
  driver_id: number | null;
  depot_id: number | null;
  return_to_depot: number;
  status: RouteStatus;
  total_distance_m: number;
  total_duration_s: number;
  notes: string;
  created_at: string;
  updated_at: string;
  driver_name: string | null;
  driver_color: string | null;
  driver_vehicle_type: string | null;
  depot_name: string | null;
  total_stops: number;
  delivered_stops: number;
  failed_stops: number;
  in_route_stops: number;
}

export interface SavedRouteDetail extends SavedRouteSummary {
  driver_phone: string | null;
  driver_vehicle_plate: string | null;
  depot_lat: number | null;
  depot_lng: number | null;
  depot_street: string | null;
  depot_number: string | null;
  depot_city: string | null;
  depot_state: string | null;
  polyline: [number, number][];
  stops: RouteStop[];
}

export interface DashboardStats {
  totalAddresses: number;
  geocodedAddresses: number;
  depotsCount: number;
  activeDrivers: number;
  routesByStatus: Record<RouteStatus, number>;
  deliveryStats: {
    total: number;
    delivered: number;
    pending: number;
    inRoute: number;
    failed: number;
  };
  recentRoutes: Array<{
    id: number;
    name: string;
    scheduled_date: string;
    status: RouteStatus;
    total_distance_m: number;
    total_duration_s: number;
    driver_name: string | null;
    driver_color: string | null;
    total_stops: number;
    delivered_stops: number;
  }>;
}

export interface ImportPreviewRow {
  row: number;
  name: string;
  phone: string;
  email: string;
  cep: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  notes: string;
  delivery_window?: string;
  lat: number | null;
  lng: number | null;
  is_depot: number;
  geocode_status: GeocodeStatus;
}

export interface ImportPreviewResult {
  totalRows: number;
  valid: ImportPreviewRow[];
  invalid: Array<{ row: number; data: Record<string, unknown>; errors: string[] }>;
}
