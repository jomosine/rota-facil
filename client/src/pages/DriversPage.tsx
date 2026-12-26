import { useEffect, useState } from 'react';
import { Loader2, Pencil, Plus, Trash2, Truck, X } from 'lucide-react';
import { api } from '../api';
import { Magnet } from '../components/Magnet';
import { DriversGridSkeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import type { Driver } from '../types';

const DRIVER_COLORS = [
  '#009c3b',
  '#0041b8',
  '#d4a100',
  '#0284c7',
  '#059669',
  '#7c3aed',
  '#db2777',
  '#dc2626',
];

const VEHICLE_TYPES = ['Moto', 'Carro', 'Utilitário', 'Van', 'Caminhão'];

export function DriversPage() {
  const toast = useToast();
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Driver | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicleType, setVehicleType] = useState('Carro');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [maxStops, setMaxStops] = useState(25);
  const [color, setColor] = useState(DRIVER_COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function loadDrivers() {
    setLoading(true);
    try {
      const data = await api.getDrivers();
      setDrivers(data);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDrivers();
  }, []);

  function openNew() {
    setEditing(null);
    setName('');
    setPhone('');
    setVehicleType('Carro');
    setVehiclePlate('');
    setMaxStops(25);
    setColor(DRIVER_COLORS[drivers.length % DRIVER_COLORS.length]);
    setError('');
    setModalOpen(true);
  }

  function openEdit(d: Driver) {
    setEditing(d);
    setName(d.name);
    setPhone(d.phone);
    setVehicleType(d.vehicle_type || 'Carro');
    setVehiclePlate(d.vehicle_plate || '');
    setMaxStops(d.max_stops || 25);
    setColor(d.color || DRIVER_COLORS[0]);
    setError('');
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Nome do motorista é obrigatório.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        name: name.trim(),
        phone: phone.trim(),
        vehicle_type: vehicleType,
        vehicle_plate: vehiclePlate.trim().toUpperCase(),
        max_stops: Math.max(1, Number(maxStops) || 25),
        color,
      };
      if (editing) {
        await api.updateDriver(editing.id, payload);
        toast.success('Motorista atualizado com sucesso!');
      } else {
        await api.createDriver(payload);
        toast.success('Motorista cadastrado com sucesso!');
      }
      setModalOpen(false);
      await loadDrivers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar motorista.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(d: Driver) {
    if (!window.confirm(`Remover o motorista "${d.name}"?`)) return;
    await api.deleteDriver(d.id);
    toast.info(`Motorista "${d.name}" removido.`);
    await loadDrivers();
  }

  return (
    <div className="space-y-6 p-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Motoristas e Veículos</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Configure sua frota para dividir automaticamente entregas entre múltiplos motoristas.
          </p>
        </div>

        <Magnet padding={50} magnetStrength={4} maxOffset={10} scale={1.02}>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 rounded-xl bg-br-green px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-br-green-dark cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Novo Motorista
          </button>
        </Magnet>
      </div>

      {loading ? (
        <DriversGridSkeleton />
      ) : drivers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Nenhum motorista cadastrado ainda.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {drivers.map((d) => (
            <div
              key={d.id}
              className="rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card p-5 shadow-xs space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-xs"
                    style={{ backgroundColor: d.color }}
                  >
                    <Truck className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-bold text-slate-900 dark:text-slate-100">{d.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {d.vehicle_type} {d.vehicle_plate ? `• ${d.vehicle_plate}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(d)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-br-green dark:hover:text-br-yellow"
                    title="Editar"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(d)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-600 dark:hover:text-rose-400"
                    title="Remover"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 dark:border-br-navy-border pt-3 text-xs text-slate-600 dark:text-slate-300">
                <span>{d.phone || 'Sem telefone'}</span>
                <span className="rounded-full bg-slate-100 dark:bg-br-navy px-2.5 py-0.5 font-semibold text-slate-700 dark:text-slate-300">
                  Até {d.max_stops} paradas
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="animate-modal-enter w-full max-w-md rounded-2xl bg-white dark:bg-br-navy-card shadow-2xl border border-slate-200 dark:border-br-navy-border">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-br-navy-border px-6 py-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {editing ? 'Editar Motorista' : 'Novo Motorista'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-6">
              {error && (
                <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Nome *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Carlos Silva"
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Telefone
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(11) 99999-9999"
                    className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Máx. Paradas
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={maxStops}
                    onChange={(e) => setMaxStops(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Veículo</label>
                  <select
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                  >
                    {VEHICLE_TYPES.map((vt) => (
                      <option key={vt} value={vt}>
                        {vt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Placa</label>
                  <input
                    type="text"
                    value={vehiclePlate}
                    onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                    placeholder="ABC-1D23"
                    className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3 py-2 text-sm text-slate-900 dark:text-slate-100 uppercase focus:border-br-green focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Cor da Rota no Mapa
                </label>
                <div className="flex flex-wrap gap-2">
                  {DRIVER_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`h-8 w-8 rounded-full border-2 transition-transform ${
                        color === c
                          ? 'scale-110 border-br-blue dark:border-br-yellow ring-2 ring-slate-300 dark:ring-br-yellow/50'
                          : 'border-white dark:border-br-navy-border'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2.5 border-t border-slate-200 dark:border-br-navy-border pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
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
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
