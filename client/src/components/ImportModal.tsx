import { useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import { api } from '../api';
import type { ImportPreviewResult } from '../types';
import { useToast } from './Toast';

interface ImportModalProps {
  onClose: () => void;
  onImported: () => void;
}

export function ImportModal({ onClose, onImported }: ImportModalProps) {
  const toast = useToast();
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [geocodingProgress, setGeocodingProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [error, setError] = useState('');
  const [finishedMsg, setFinishedMsg] = useState('');

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setFinishedMsg('');
    setLoadingPreview(true);
    try {
      const result = await api.previewImport(file);
      setPreview(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao ler planilha.');
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleConfirm() {
    if (!preview || preview.valid.length === 0) return;
    setImporting(true);
    setError('');

    try {
      const res = await api.confirmImport(preview.valid);
      const pendingGeo = res.inserted.filter((item) => item.needsGeocode);

      if (pendingGeo.length > 0) {
        setGeocodingProgress({ done: 0, total: pendingGeo.length });
        for (let i = 0; i < pendingGeo.length; i++) {
          try {
            await api.geocodeAddressById(pendingGeo[i].id);
          } catch {
            // Mantém status failed para ajuste manual posterior
          }
          setGeocodingProgress({ done: i + 1, total: pendingGeo.length });
        }
      }

      setFinishedMsg(`${res.insertedCount} endereço(s) importado(s) com sucesso!`);
      toast.success(`${res.insertedCount} endereço(s) importado(s) com sucesso!`);
      setTimeout(() => {
        onImported();
      }, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao importar endereços.');
      setImporting(false);
    }
  }

  return (
    <div className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="animate-modal-enter max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white dark:bg-br-navy-card shadow-2xl border border-slate-200 dark:border-br-navy-border">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card px-6 py-4">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 text-br-green dark:text-br-yellow" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Importar Endereços (CSV / Excel)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-600 dark:hover:text-slate-200 disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-br-navy-border bg-slate-50 dark:bg-br-navy/60 p-4">
            <div className="text-sm text-slate-700 dark:text-slate-200">
              <div className="font-semibold">Use nossa planilha modelo</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Colunas aceitas: nome, telefone, cep, rua, numero, complemento, bairro, cidade, uf, observacoes.
              </div>
            </div>
            <a
              href="/api/addresses/import-template"
              download="modelo_enderecos.csv"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <Download className="h-4 w-4" />
              Baixar modelo CSV
            </a>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {finishedMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-3.5 py-2.5 text-sm font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              {finishedMsg}
            </div>
          )}

          {!importing && (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 dark:border-br-navy-border bg-slate-50/50 dark:bg-br-navy/40 px-6 py-8 text-center hover:border-br-green hover:bg-emerald-50/30 dark:hover:bg-emerald-950/20 transition-colors">
              {loadingPreview ? (
                <Loader2 className="h-8 w-8 animate-spin text-br-green" />
              ) : (
                <Upload className="h-8 w-8 text-slate-400" />
              )}
              <span className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                Clique para selecionar um arquivo .CSV, .XLSX ou .XLS
              </span>
              <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">Tamanho máximo de 5 MB</span>
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          )}

          {geocodingProgress && (
            <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-br-blue dark:text-blue-200">
                <span>Localizando endereços no mapa (Nominatim)...</span>
                <span>
                  {geocodingProgress.done} / {geocodingProgress.total}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-blue-200 dark:bg-blue-900">
                <div
                  className="h-full bg-br-green transition-all duration-300"
                  style={{
                    width: `${Math.round((geocodingProgress.done / geocodingProgress.total) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          {preview && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-3 text-xs font-semibold">
                <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1 text-br-green-dark dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  {preview.valid.length} válidos
                </span>
                {preview.invalid.length > 0 && (
                  <span className="rounded-full bg-rose-50 dark:bg-rose-950/60 px-3 py-1 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                    {preview.invalid.length} com erro (serão ignorados)
                  </span>
                )}
              </div>

              {preview.valid.length > 0 && (
                <div className="max-h-56 overflow-auto rounded-lg border border-slate-200 dark:border-br-navy-border">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-100 dark:bg-br-navy text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2">Linha</th>
                        <th className="px-3 py-2">Nome</th>
                        <th className="px-3 py-2">Endereço</th>
                        <th className="px-3 py-2">Cidade/UF</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-br-navy-border">
                      {preview.valid.map((item) => (
                        <tr key={item.row}>
                          <td className="px-3 py-2 text-slate-400">{item.row}</td>
                          <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">{item.name}</td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                            {[item.street, item.number].filter(Boolean).join(', ')}
                          </td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                            {item.city}/{item.state}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {preview.invalid.length > 0 && (
                <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 p-3 text-xs text-rose-700 dark:text-rose-300 space-y-1">
                  <div className="font-semibold">Linhas com problemas:</div>
                  {preview.invalid.slice(0, 5).map((inv) => (
                    <div key={inv.row}>
                      Linha {inv.row}: {inv.errors.join(', ')}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3 border-t border-slate-200 dark:border-br-navy-border pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={importing}
              className="rounded-lg border border-slate-300 dark:border-br-navy-border px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 disabled:opacity-50"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={importing || !preview || preview.valid.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-br-green px-5 py-2 text-sm font-semibold text-white hover:bg-br-green-dark disabled:opacity-50"
            >
              {importing && <Loader2 className="h-4 w-4 animate-spin" />}
              {importing
                ? 'Importando e localizando...'
                : `Importar ${preview?.valid.length || 0} Endereço(s)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
