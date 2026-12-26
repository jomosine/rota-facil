import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, MapPin, Search, X } from 'lucide-react';
import { api } from '../api';
import type { Address, GeocodeStatus } from '../types';
import { formatCepMask } from '../utils/format';
import { PinPickerMap } from './PinPickerMap';
import { useToast } from './Toast';

function buildLocationFingerprint(fields: {
  cep?: string;
  street?: string;
  number?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
}): string {
  const norm = (val?: string) =>
    String(val || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const cleanCep = String(fields.cep || '').replace(/\D/g, '');
  return [
    cleanCep,
    norm(fields.street),
    norm(fields.number),
    norm(fields.neighborhood),
    norm(fields.city),
    norm(fields.state),
  ].join('|');
}

interface AddressModalProps {
  address?: Address | null;
  onClose: () => void;
  onSaved: () => void;
}

export function AddressModal({ address, onClose, onSaved }: AddressModalProps) {
  const toast = useToast();
  const [name, setName] = useState(address?.name || '');
  const [phone, setPhone] = useState(address?.phone || '');
  const [cep, setCep] = useState(address?.cep || '');
  const [street, setStreet] = useState(address?.street || '');
  const [number, setNumber] = useState(address?.number || '');
  const [complement, setComplement] = useState(address?.complement || '');
  const [neighborhood, setNeighborhood] = useState(address?.neighborhood || '');
  const [city, setCity] = useState(address?.city || '');
  const [state, setState] = useState(address?.state || '');
  const [notes, setNotes] = useState(address?.notes || '');
  const [deliveryWindow, setDeliveryWindow] = useState(address?.delivery_window || '');
  const [isDepot, setIsDepot] = useState(Boolean(address?.is_depot));
  const [lat, setLat] = useState<number | null>(address?.lat ?? null);
  const [lng, setLng] = useState<number | null>(address?.lng ?? null);
  const [geocodeStatus, setGeocodeStatus] = useState<GeocodeStatus>(
    address?.geocode_status || 'pending'
  );
  const [coordsLocationKey, setCoordsLocationKey] = useState<string>(() =>
    address && address.lat !== null && address.lng !== null
      ? buildLocationFingerprint(address)
      : ''
  );

  const [cepLoading, setCepLoading] = useState(false);
  const [geoLoading, setGeoLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const currentLocationKey = buildLocationFingerprint({
    cep,
    street,
    number,
    neighborhood,
    city,
    state,
  });
  const hasStaleCoords = Boolean(
    lat !== null && lng !== null && coordsLocationKey && currentLocationKey !== coordsLocationKey
  );

  async function handleLookupCep(rawCep: string) {
    const clean = rawCep.replace(/\D/g, '');
    if (clean.length !== 8) return;
    setCepLoading(true);
    setError('');
    try {
      const data = await api.lookupCep(clean);
      setCep(data.cep);
      if (data.street) setStreet(data.street);
      if (data.neighborhood) setNeighborhood(data.neighborhood);
      if (data.city) setCity(data.city);
      if (data.state) setState(data.state);
      if (data.complement && !complement) setComplement(data.complement);
      setInfo('Endereço preenchido via ViaCEP.');
      toast.info('Endereço preenchido via ViaCEP.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao consultar CEP.');
    } finally {
      setCepLoading(false);
    }
  }

  useEffect(() => {
    const clean = cep.replace(/\D/g, '');
    if (!address && clean.length === 8 && !street) {
      void handleLookupCep(clean);
    }
  }, [cep]);

  async function handleGeocode() {
    if (!street.trim() || !city.trim() || !state.trim()) {
      setError('Preencha rua, cidade e UF antes de localizar no mapa.');
      return;
    }
    setGeoLoading(true);
    setError('');
    setInfo('');
    try {
      const res = await api.geocodePreview({ street, number, neighborhood, city, state, cep });
      setLat(res.lat);
      setLng(res.lng);
      setGeocodeStatus('ok');
      setCoordsLocationKey(currentLocationKey);
      if (res.status_geo === 'fallback') {
        setInfo(
          'Coordenada aproximada localizada (rua/CEP/bairro). Ajuste o pino no mapa se necessário.'
        );
      } else {
        setInfo('Coordenadas localizadas no OpenStreetMap.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível localizar.');
    } finally {
      setGeoLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !street.trim() || !city.trim() || !state.trim()) {
      setError('Nome, rua, cidade e UF são obrigatórios.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const shouldRegeocode = lat === null || lng === null || hasStaleCoords;
      const payload = {
        name: name.trim(),
        phone: phone.trim(),
        cep: cep.trim(),
        street: street.trim(),
        number: number.trim(),
        complement: complement.trim(),
        neighborhood: neighborhood.trim(),
        city: city.trim(),
        state: state.trim().toUpperCase().slice(0, 2),
        notes: notes.trim(),
        delivery_window: deliveryWindow.trim(),
        is_depot: isDepot ? 1 : 0,
        lat: shouldRegeocode ? null : lat,
        lng: shouldRegeocode ? null : lng,
        geocode_status: shouldRegeocode ? ('pending' as GeocodeStatus) : geocodeStatus,
        autoGeocode: shouldRegeocode,
      };

      if (address) {
        await api.updateAddress(address.id, payload);
        toast.success('Endereço atualizado com sucesso!');
      } else {
        await api.createAddress(payload);
        toast.success('Endereço cadastrado com sucesso!');
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar endereço.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="animate-modal-enter max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white dark:bg-br-navy-card shadow-2xl border border-slate-200 dark:border-br-navy-border">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card px-6 py-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {address ? 'Editar Endereço' : 'Novo Endereço'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6 p-6">
          {error && (
            <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          {info && (
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-3.5 py-2.5 text-sm text-emerald-700 dark:text-emerald-300">
              {info}
            </div>
          )}

          {/* Seção 1: Identificação */}
          <section className="space-y-3 rounded-xl border border-slate-200 dark:border-br-navy-border bg-slate-50/40 dark:bg-br-navy/50 p-4">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-br-blue dark:text-br-yellow">
              1. Identificação do Cliente
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nome do Cliente / Local *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Mercado Bom Preço"
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Telefone / WhatsApp
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy/80 px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={isDepot}
                onChange={(e) => setIsDepot(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-br-green focus:ring-br-green"
              />
              Usar este endereço como Ponto de Partida / Depósito
            </label>
          </section>

          {/* Seção 2: Endereço */}
          <section className="space-y-3 rounded-xl border border-slate-200 dark:border-br-navy-border bg-slate-50/40 dark:bg-br-navy/50 p-4">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-br-blue dark:text-br-yellow">
              2. Endereço de Entrega
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">CEP</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={cep}
                    onChange={(e) => setCep(formatCepMask(e.target.value))}
                    placeholder="01310-100"
                    className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleLookupCep(cep)}
                    disabled={cepLoading || cep.replace(/\D/g, '').length !== 8}
                    className="inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-br-navy-border bg-slate-50 dark:bg-br-navy px-3 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-50"
                    title="Buscar CEP no ViaCEP"
                  >
                    {cepLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Rua / Logradouro *
                </label>
                <input
                  type="text"
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  placeholder="Ex: Avenida Paulista"
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Número</label>
                <input
                  type="text"
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  placeholder="1000"
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Complemento</label>
                <input
                  type="text"
                  value={complement}
                  onChange={(e) => setComplement(e.target.value)}
                  placeholder="Loja 2, Apto 10"
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Bairro</label>
                <input
                  type="text"
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  placeholder="Bela Vista"
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Cidade *</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="São Paulo"
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">UF *</label>
                <input
                  type="text"
                  value={state}
                  maxLength={2}
                  onChange={(e) => setState(e.target.value.toUpperCase())}
                  placeholder="SP"
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 uppercase focus:border-br-green focus:outline-none"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Janela de Horário
                </label>
                <input
                  type="text"
                  value={deliveryWindow}
                  onChange={(e) => setDeliveryWindow(e.target.value)}
                  placeholder="Ex: 08:00 - 12:00"
                  maxLength={80}
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Observações
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex: Entregar na portaria dos fundos, carga frágil"
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* Seção 3: Posição no Mapa */}
          <section className="rounded-xl border border-slate-200 dark:border-br-navy-border bg-slate-50/70 dark:bg-br-navy/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-br-blue dark:text-br-yellow">
                  3. Posição no Mapa
                </h3>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {lat !== null && lng !== null
                    ? `Lat: ${lat.toFixed(6)}, Lng: ${lng.toFixed(6)}`
                    : 'Sem coordenadas definidas'}
                </div>
              </div>
              <button
                type="button"
                onClick={handleGeocode}
                disabled={geoLoading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-br-blue dark:bg-br-blue-light px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {geoLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <MapPin className="h-3.5 w-3.5" />
                )}
                Localizar no Mapa
              </button>
            </div>

            {hasStaleCoords && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  O endereço foi alterado em relação ao pino atual. Clique em{' '}
                  <strong>Localizar no Mapa</strong> (ou ajuste o pino) para conferir antes de
                  salvar — caso contrário, as coordenadas serão atualizadas automaticamente ao
                  salvar.
                </span>
              </div>
            )}

            <PinPickerMap
              lat={lat}
              lng={lng}
              onChange={(newLat, newLng) => {
                setLat(newLat);
                setLng(newLng);
                setGeocodeStatus('manual');
                setCoordsLocationKey(currentLocationKey);
              }}
            />
          </section>

          <div className="flex justify-end gap-3 border-t border-slate-200 dark:border-br-navy-border pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 dark:border-br-navy-border px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-br-green px-5 py-2 text-sm font-semibold text-white hover:bg-br-green-dark disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {saving ? 'Salvando...' : 'Salvar Endereço'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
