import type {
  Address,
  AuthSessionResponse,
  AuthUser,
  DashboardStats,
  Driver,
  GeocodeAddressResponse,
  GeocodePreviewResponse,
  ImportPreviewResult,
  ImportPreviewRow,
  PlannedRoute,
  RouteStatus,
  SavedRouteDetail,
  SavedRouteSummary,
  StopStatus,
} from './types';

const API_BASE = (
  (import.meta as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL || ''
).replace(/\/+$/, '');

export const UNAUTHORIZED_EVENT = 'rotafacil:unauthorized';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const isFormData = options?.body instanceof FormData;
  const res = await fetch(`${API_BASE}${url}`, {
    credentials: 'include',
    ...options,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options?.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/api/auth/')) {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }
    throw new Error(data.error || `Erro na requisição (${res.status})`);
  }
  return data as T;
}

export const api = {
  getAuthMe: () => request<AuthSessionResponse>('/api/auth/me'),
  setupAdmin: (payload: { name: string; email: string; password: string }) =>
    request<{ user: AuthUser }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    request<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  getDashboard: () => request<DashboardStats>('/api/dashboard'),
  seedSampleData: () =>
    request<{ message: string; insertedAddresses: number; insertedDrivers: number }>('/api/seed', {
      method: 'POST',
    }),

  lookupCep: (cep: string) =>
    request<{
      cep: string;
      street: string;
      neighborhood: string;
      city: string;
      state: string;
      complement: string;
    }>(`/api/cep/${encodeURIComponent(cep)}`),

  geocodePreview: (payload: {
    street: string;
    number?: string;
    neighborhood?: string;
    city: string;
    state: string;
    cep?: string;
  }) =>
    request<GeocodePreviewResponse>('/api/geocode', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAddresses: (params?: { search?: string; is_depot?: string; geocode_status?: string }) => {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.is_depot) query.set('is_depot', params.is_depot);
    if (params?.geocode_status) query.set('geocode_status', params.geocode_status);
    const qs = query.toString();
    return request<Address[]>(`/api/addresses${qs ? `?${qs}` : ''}`);
  },

  createAddress: (payload: Partial<Address> & { autoGeocode?: boolean }) =>
    request<Address>('/api/addresses', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAddress: (id: number, payload: Partial<Address> & { autoGeocode?: boolean }) =>
    request<Address>(`/api/addresses/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteAddress: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/addresses/${id}`, { method: 'DELETE' }),

  geocodeAddressById: (id: number) =>
    request<GeocodeAddressResponse>(`/api/addresses/${id}/geocode`, {
      method: 'POST',
    }),

  previewImport: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<ImportPreviewResult>('/api/addresses/import/preview', {
      method: 'POST',
      body: formData,
    });
  },

  confirmImport: (items: ImportPreviewRow[]) =>
    request<{
      insertedCount: number;
      inserted: Array<{ id: number; needsGeocode: boolean }>;
    }>('/api/addresses/import/confirm', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),

  getDrivers: () => request<Driver[]>('/api/drivers'),

  createDriver: (payload: Partial<Driver>) =>
    request<Driver>('/api/drivers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateDriver: (id: number, payload: Partial<Driver>) =>
    request<Driver>(`/api/drivers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteDriver: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/drivers/${id}`, { method: 'DELETE' }),

  planRoutes: (payload: {
    depotId: number;
    addressIds: number[];
    driverIds: number[];
    returnToDepot: boolean;
    optimize: boolean;
  }) =>
    request<{ routes: PlannedRoute[] }>('/api/routes/plan', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recalculateRoute: (payload: {
    depotId: number;
    stopAddressIds: number[];
    driverId: number | null;
    returnToDepot: boolean;
  }) =>
    request<PlannedRoute>('/api/routes/recalculate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  saveRoutes: (
    routes: Array<{
      name: string;
      scheduled_date: string;
      driver_id: number | null;
      depot_id: number | null;
      return_to_depot: boolean;
      total_distance_m: number;
      total_duration_s: number;
      polyline: [number, number][];
      notes?: string;
      stops: Array<{
        address_id: number | null;
        stop_order: number;
        recipient_name: string;
        full_address: string;
        phone: string;
        notes: string;
        delivery_window?: string;
        lat: number;
        lng: number;
        leg_distance_m: number;
        leg_duration_s: number;
      }>;
    }>
  ) =>
    request<{ createdIds: number[] }>('/api/routes', {
      method: 'POST',
      body: JSON.stringify({ routes }),
    }),

  getRoutes: (params?: { status?: string; driver_id?: string; date?: string }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set('status', params.status);
    if (params?.driver_id) query.set('driver_id', params.driver_id);
    if (params?.date) query.set('date', params.date);
    const qs = query.toString();
    return request<SavedRouteSummary[]>(`/api/routes${qs ? `?${qs}` : ''}`);
  },

  getRouteDetail: (id: number) => request<SavedRouteDetail>(`/api/routes/${id}`),

  updateRoute: (
    id: number,
    payload: { name?: string; status?: RouteStatus; driver_id?: number | null; scheduled_date?: string; notes?: string }
  ) =>
    request<SavedRouteSummary>(`/api/routes/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteRoute: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/routes/${id}`, { method: 'DELETE' }),

  updateStopStatus: (
    routeId: number,
    stopId: number,
    payload: { status?: StopStatus; delivery_notes?: string }
  ) =>
    request<{ stop: SavedRouteDetail['stops'][number]; routeStatus: RouteStatus }>(
      `/api/routes/${routeId}/stops/${stopId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),
};
