import React, { useMemo, useRef, useState } from 'react';
import {
  FileJson2,
  Copy,
  Check,
  Download,
  Upload,
  FolderPlus,
  AlertTriangle,
} from 'lucide-react';
import type { CatalogItem, EnrichedCatalogJson, NavSection } from '../types/catalog';
import { useCatalog } from '../context/CatalogContext';
import {
  buildExportFilename,
  buildExportJson,
  compareCatalogs,
  downloadTextFile,
} from '../utils/catalogUtils';
import { REFERENCE_WABCO_JSON_URL } from '../data/initialCatalogData';

interface ExportarJsonViewProps {
  onNavigate: (section: NavSection) => void;
}

type ExportScope = 'todos' | 'nuevos' | 'cambios' | 'con_fotos';

export const ExportarJsonView: React.FC<ExportarJsonViewProps> = ({ onNavigate }) => {
  const {
    snapshots,
    activeSnapshot,
    previousSnapshot,
    settings,
    photosByCodigo,
    importEnrichedJson,
    sendItemsToQueue,
    notify,
  } = useCatalog();

  const jsonInputRef = useRef<HTMLInputElement>(null);

  const [snapshotId, setSnapshotId] = useState<string>(activeSnapshot.id);
  const [marca, setMarca] = useState<string>(activeSnapshot.marcas.includes('WABCO') ? 'WABCO' : 'TODAS');
  const [scope, setScope] = useState<ExportScope>('todos');
  const [factor, setFactor] = useState<number>(settings.factorVenta);
  const [copied, setCopied] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const selectedSnap = snapshots.find((s) => s.id === snapshotId) ?? activeSnapshot;

  const baseForDiff = useMemo(() => {
    if (previousSnapshot && previousSnapshot.id !== selectedSnap.id) return previousSnapshot;
    return snapshots.find((s) => s.id !== selectedSnap.id) ?? null;
  }, [snapshots, selectedSnap, previousSnapshot]);

  const diffKeys = useMemo(() => {
    if (!baseForDiff) return { nuevos: new Set<string>(), cambios: new Set<string>() };
    const d = compareCatalogs(baseForDiff, selectedSnap);
    const nuevos = new Set<string>();
    const cambios = new Set<string>();
    for (const e of d.entries) {
      if (e.status === 'nuevo') {
        nuevos.add(e.codigo.trim().toUpperCase());
        cambios.add(e.codigo.trim().toUpperCase());
      } else if (['subio', 'bajo', 'cambio_mixto', 'cambio_stock'].includes(e.status)) {
        cambios.add(e.codigo.trim().toUpperCase());
      }
    }
    return { nuevos, cambios };
  }, [baseForDiff, selectedSnap]);

  const itemsToExport: CatalogItem[] = useMemo(() => {
    return selectedSnap.items.filter((it) => {
      if (marca !== 'TODAS' && it.marca !== marca) return false;
      const code = it.codigo.trim().toUpperCase();
      if (scope === 'nuevos' && !diffKeys.nuevos.has(code)) return false;
      if (scope === 'cambios' && !diffKeys.cambios.has(code)) return false;
      if (scope === 'con_fotos' && !(photosByCodigo.get(code)?.length ?? 0)) return false;
      return true;
    });
  }, [selectedSnap, marca, scope, diffKeys, photosByCodigo]);

  const exportPayload = useMemo(() => {
    return buildExportJson(itemsToExport, {
      fecha_catalogo: selectedSnap.fecha_catalogo,
      factor_venta: factor,
      marca,
      photosByCodigo,
    });
  }, [itemsToExport, selectedSnap.fecha_catalogo, factor, marca, photosByCodigo]);

  const jsonString = useMemo(() => JSON.stringify(exportPayload, null, 2), [exportPayload]);
  const previewString = useMemo(() => {
    if (jsonString.length <= 16000) return jsonString;
    return `${jsonString.slice(0, 16000)}\n\n... (vista previa truncada; el archivo descargado incluye los ${itemsToExport.length} repuestos completos)`;
  }, [jsonString, itemsToExport.length]);

  const filename = buildExportFilename(marca, scope === 'todos' ? '' : scope);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonString);
      setCopied(true);
      notify('JSON copiado al portapapeles', 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify('No se pudo copiar el JSON', 'warning');
    }
  };

  const handleDownload = () => {
    downloadTextFile(filename, jsonString);
    notify(`Descargado ${filename} (${itemsToExport.length} repuestos)`, 'success');
  };

  const handleSendToQueue = () => {
    if (itemsToExport.length === 0) return;
    const count = sendItemsToQueue(itemsToExport, selectedSnap.fecha_catalogo, factor);
    notify(`${count} repuestos enviados a "Por publicar"`, 'success');
  };

  const handleImportEnrichedFile = async (file: File | undefined) => {
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as EnrichedCatalogJson;
      if (!parsed || !Array.isArray(parsed.catalogo)) {
        throw new Error('El JSON debe contener el arreglo "catalogo" con los repuestos y fotos.');
      }
      const count = importEnrichedJson(parsed);
      notify(`Importados ${count} productos con fotos a "Por publicar"`, 'success');
      onNavigate('por_publicar');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Archivo JSON inválido.');
    }
  };

  const handleReloadWabcoSample = async () => {
    setImportError(null);
    try {
      const res = await fetch(REFERENCE_WABCO_JSON_URL);
      const parsed = (await res.json()) as EnrichedCatalogJson;
      const count = importEnrichedJson(parsed);
      notify(`JSON WABCO recargado (${count} productos con fotos reales)`, 'success');
      onNavigate('por_publicar');
    } catch {
      setImportError('No se pudo cargar el JSON WABCO de referencia.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F4F6F9]">
          Exportar JSON para script JS
        </h1>
        <p className="text-[13.5px] text-[#98A1B0] mt-1">
          Genera la estructura exacta con <code className="font-mono text-[#33C6F4]">precio_usd_venta</code>,{' '}
          <code className="font-mono text-[#33C6F4]">precio_bs_venta</code> y{' '}
          <code className="font-mono text-[#33C6F4]">carpeta_unificada</code> para tu buscador de fotos en Mercado Libre.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Configuration Panel */}
        <div className="space-y-5">
          <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-4">
            <h2 className="font-display text-[15.5px] font-semibold text-[#F4F6F9]">
              Parámetros de exportación
            </h2>

            <label className="block space-y-1.5">
              <span className="text-[12px] text-[#98A1B0]">Lista de precios</span>
              <select
                value={selectedSnap.id}
                onChange={(e) => setSnapshotId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
              >
                {snapshots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fecha_catalogo} — {s.totalItems} ítems
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-[12px] text-[#98A1B0]">Marca</span>
              <select
                value={marca}
                onChange={(e) => setMarca(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
              >
                <option value="TODAS">TODAS ({selectedSnap.totalItems})</option>
                {selectedSnap.marcas.map((m) => (
                  <option key={m} value={m}>
                    {m} ({selectedSnap.items.filter((i) => i.marca === m).length})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-[12px] text-[#98A1B0]">Alcance</span>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as ExportScope)}
                className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
              >
                <option value="todos">Todos los productos</option>
                <option value="nuevos" disabled={!baseForDiff}>
                  Solo nuevos vs lista anterior
                </option>
                <option value="cambios" disabled={!baseForDiff}>
                  Nuevos y con cambios de precio/stock
                </option>
                <option value="con_fotos">Solo los que ya tienen fotos</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-[12px] text-[#98A1B0]">Factor de venta (multiplicador)</span>
              <input
                type="number"
                step="0.05"
                min="1"
                max="10"
                value={factor}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (Number.isFinite(v) && v >= 0.1) setFactor(v);
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[#33C6F4] font-mono text-[14px] tabular-nums focus:outline-none focus:border-[#33C6F4]"
              />
              <p className="text-[11.5px] text-[#7D8798]">
                Fórmula: <span className="font-mono">precio × {factor.toFixed(2)}</span> (+
                {Math.round((factor - 1) * 100)}% margen)
              </p>
            </label>

            <div className="pt-2 border-t border-[#232730] space-y-2">
              <button
                type="button"
                disabled={itemsToExport.length === 0}
                onClick={handleDownload}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-[13.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90 disabled:opacity-40"
              >
                <Download className="w-4 h-4 stroke-[2.3]" />
                <span>Descargar {filename}</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={itemsToExport.length === 0}
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] disabled:opacity-40"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Copiar</span>
                </button>
                <button
                  type="button"
                  disabled={itemsToExport.length === 0}
                  onClick={handleSendToQueue}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] disabled:opacity-40"
                >
                  <FolderPlus className="w-3.5 h-3.5 text-[#33C6F4]" />
                  <span>A cola</span>
                </button>
              </div>
            </div>
          </div>

          {/* Import JSON back from JS script */}
          <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-3">
            <h2 className="font-display text-[15.5px] font-semibold text-[#F4F6F9]">
              Importar JSON con fotos
            </h2>
            <p className="text-[12.5px] text-[#8E97A6] leading-relaxed">
              Después de correr tu script JS de Mercado Libre, carga aquí el archivo generado para ver las fotos y carpetas en <strong className="text-[#F4F6F9]">Por publicar</strong>.
            </p>
            <input
              ref={jsonInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                void handleImportEnrichedFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg text-[13px] font-medium text-[#F4F6F9] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
            >
              <Upload className="w-4 h-4 text-[#33C6F4]" />
              <span>Subir JSON enriquecido</span>
            </button>
            <button
              type="button"
              onClick={() => void handleReloadWabcoSample()}
              className="w-full text-[12px] text-[#8E97A6] hover:text-[#33C6F4] transition-colors py-1"
            >
              Recargar catalogo_WABCO.json de referencia
            </button>
            {importError && (
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-200 text-[12px]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{importError}</span>
              </div>
            )}
          </div>
        </div>

        {/* Live JSON Preview */}
        <div className="lg:col-span-2 bg-[#16181D] border border-[#282C35] rounded-xl flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[#282C35] flex items-center justify-between gap-2 bg-[#1B1E24]">
            <div className="flex items-center gap-2 text-[13px] font-mono text-[#D2D7E0] truncate">
              <FileJson2 className="w-4 h-4 text-[#33C6F4] shrink-0" />
              <span className="truncate">{filename}</span>
            </div>
            <span className="text-[12px] font-mono text-[#8E97A6] tabular-nums shrink-0">
              {itemsToExport.length} ítems
            </span>
          </div>
          <pre className="p-4 text-[12px] font-mono text-[#C8D0DC] overflow-auto max-h-[620px] leading-relaxed bg-[#111215] flex-1">
            {previewString}
          </pre>
        </div>
      </div>
    </div>
  );
};
