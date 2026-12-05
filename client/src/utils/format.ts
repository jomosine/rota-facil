import type { Address, GeocodeStatus, RouteStatus, StopStatus } from '../types';

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0 min';
  const totalMin = Math.round(seconds / 60);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

export function formatDatePtBr(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.slice(0, 10).split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatCepMask(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length > 5) {
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  }
  return digits;
}

export function formatAddressLine(addr: Pick<Address, 'street' | 'number' | 'neighborhood' | 'city' | 'state'>): string {
  const line1 = [addr.street, addr.number].filter(Boolean).join(', ');
  const bairro = addr.neighborhood ? ` - ${addr.neighborhood}` : '';
  const cityState = [addr.city, addr.state].filter(Boolean).join('/');
  return `${line1}${bairro}, ${cityState}`;
}

export const ROUTE_STATUS_INFO: Record<RouteStatus, { label: string; badgeClass: string }> = {
  planejada: {
    label: 'Planejada',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  em_rota: {
    label: 'Em Rota',
    badgeClass:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  },
  concluida: {
    label: 'Concluída',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  cancelada: {
    label: 'Cancelada',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
};

export const STOP_STATUS_INFO: Record<
  StopStatus,
  { label: string; badgeClass: string; mapColor: string }
> = {
  pendente: {
    label: 'Pendente',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    mapColor: '#64748b',
  },
  em_rota: {
    label: 'Em Rota',
    badgeClass:
      'bg-blue-50 text-br-blue border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
    mapColor: '#0041b8',
  },
  entregue: {
    label: 'Entregue',
    badgeClass:
      'bg-emerald-50 text-br-green-dark border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    mapColor: '#009c3b',
  },
  falha: {
    label: 'Falha / Ausente',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    mapColor: '#dc2626',
  },
};

export const GEOCODE_STATUS_INFO: Record<GeocodeStatus, { label: string; badgeClass: string }> = {
  ok: {
    label: 'Localizado',
    badgeClass:
      'bg-emerald-50 text-br-green-dark border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  manual: {
    label: 'Ajuste manual',
    badgeClass:
      'bg-blue-50 text-br-blue border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  },
  pending: {
    label: 'Pendente',
    badgeClass:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  },
  failed: {
    label: 'Não encontrado',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
};
