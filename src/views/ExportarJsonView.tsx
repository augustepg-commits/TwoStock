import React, { useMemo, useRef, useState } from 'react';
import {
  FileJson2,
  FileCode2,
  Terminal,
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
  buildPythonFilename,
  buildPythonScript,
  buildScraperFilename,
  buildScraperScript,
  compareCatalogs,
  downloadTextFile,
} from '../utils/catalogUtils';
import { REFERENCE_WABCO_JSON_URL } from '../data/initialCatalogData';

interface ExportarJsonViewProps {
  onNavigate: (section: NavSection) => void;
}

type ExportScope = 'todos' | 'nuevos' | 'cambios' | 'con_fotos';
type OutputTab = 'script' | 'json' | 'python';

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
  const [fotosPorItem, setFotosPorItem] = useState<number>(3);
  const [outputTab, setOutputTab] = useState<OutputTab>('script');
  const [copiedKey, setCopiedKey] = useState<OutputTab | null>(null);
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

  const scriptString = useMemo(() => {
    return buildScraperScript(itemsToExport, {
      fecha_catalogo: selectedSnap.fecha_catalogo,
      factor_venta: factor,
      marca,
      fotos_por_item: fotosPorItem,
    });
  }, [itemsToExport, selectedSnap.fecha_catalogo, factor, marca, fotosPorItem]);

  const jsonString = useMemo(() => JSON.stringify(exportPayload, null, 2), [exportPayload]);

  const pythonPayload = useMemo(() => {
    return buildPythonScript(exportPayload, {
      fecha_catalogo: selectedSnap.fecha_catalogo,
      factor_venta: factor,
      marca,
      carpeta_destino: settings.carpetaDestinoNombre,
    });
  }, [exportPayload, selectedSnap.fecha_catalogo, factor, marca, settings.carpetaDestinoNombre]);

  const pythonString = pythonPayload.pythonCode;

  const activeContent =
    outputTab === 'script'
      ? scriptString
      : outputTab === 'python'
      ? pythonString
      : jsonString;
  const previewString = useMemo(() => {
    if (activeContent.length <= 20000) return activeContent;
    return `${activeContent.slice(0, 20000)}\n\n... (vista previa truncada; al copiar o descargar se incluyen los ${itemsToExport.length} repuestos completos)`;
  }, [activeContent, itemsToExport.length]);

  const jsonFilename = buildExportFilename(marca, scope === 'todos' ? '' : scope);
  const scriptFilename = buildScraperFilename(marca, scope === 'todos' ? '' : scope);
  const pythonFilename = buildPythonFilename(marca, scope === 'todos' ? '' : scope);
  const activeFilename =
    outputTab === 'script'
      ? scriptFilename
      : outputTab === 'python'
      ? pythonFilename
      : jsonFilename;

  const handleCopy = async (tab: OutputTab = outputTab) => {
    const content =
      tab === 'script' ? scriptString : tab === 'python' ? pythonString : jsonString;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedKey(tab);
      notify(
        tab === 'script'
          ? `Script JS copiado (${itemsToExport.length} ítems) — pégalo en la consola de Mercado Libre`
          : tab === 'python'
          ? `Código Python copiado (${itemsToExport.length} publicaciones)`
          : 'JSON copiado al portapapeles',
        'success'
      );
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      notify('No se pudo copiar automáticamente', 'warning');
    }
  };

  const handleDownloadJson = () => {
    downloadTextFile(jsonFilename, jsonString);
    notify(`Descargado ${jsonFilename} (${itemsToExport.length} repuestos)`, 'success');
  };

  const handleDownloadScript = () => {
    downloadTextFile(scriptFilename, scriptString, 'text/javascript;charset=utf-8');
    notify(`Descargado ${scriptFilename} (${itemsToExport.length} repuestos)`, 'success');
  };

  const handleDownloadPython = () => {
    downloadTextFile(pythonFilename, pythonString, 'text/x-python;charset=utf-8');
    notify(`Descargado ${pythonFilename} (${pythonPayload.count} publicaciones)`, 'success');
  };

  const handleGeneratePython = () => {
    setOutputTab('python');
    notify(`Archivo Python listo (${pythonPayload.count} publicaciones) — ${pythonFilename}`, 'success');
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
          Generar Script JS y JSON
        </h1>
        <p className="text-[13.5px] text-[#98A1B0] mt-1">
          Genera tu script exacto para pegar en la consola de Mercado Libre o descarga el archivo JSON con{' '}
          <code className="font-mono text-[#33C6F4]">precio_usd_venta</code>,{' '}
          <code className="font-mono text-[#33C6F4]">precio_bs_venta</code> y{' '}
          <code className="font-mono text-[#33C6F4]">carpeta_unificada</code>.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Configuration Panel */}
        <div className="space-y-5">
          <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-4">
            <h2 className="font-display text-[15.5px] font-semibold text-[#F4F6F9]">
              Parámetros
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

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-[12px] text-[#98A1B0]">Factor de venta</span>
                <input
                  type="number"
                  step="0.05"
                  min="0.5"
                  max="10"
                  value={factor}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v) && v >= 0.1) setFactor(v);
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[#33C6F4] font-mono text-[14px] tabular-nums focus:outline-none focus:border-[#33C6F4]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-[12px] text-[#98A1B0]">Fotos / ítem</span>
                <input
                  type="number"
                  step="1"
                  min="1"
                  max="10"
                  value={fotosPorItem}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (Number.isFinite(v) && v >= 1 && v <= 10) setFotosPorItem(v);
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[#F4F6F9] font-mono text-[14px] tabular-nums focus:outline-none focus:border-[#33C6F4]"
                />
              </label>
            </div>
            <p className="text-[11.5px] text-[#7D8798] -mt-2">
              Fórmula: <span className="font-mono">precio × {factor.toFixed(2)}</span> (+
              {Math.round((factor - 1) * 100)}% margen)
            </p>

            <div className="pt-2 border-t border-[#232730] space-y-2">
              <button
                type="button"
                disabled={itemsToExport.length === 0}
                onClick={() => void handleCopy('script')}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-[13.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90 disabled:opacity-40"
              >
                {copiedKey === 'script' ? (
                  <Check className="w-4 h-4 stroke-[2.5]" />
                ) : (
                  <FileCode2 className="w-4 h-4 stroke-[2.3]" />
                )}
                <span>{copiedKey === 'script' ? 'Script JS copiado' : 'Copiar script JS'}</span>
              </button>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={itemsToExport.length === 0}
                  onClick={handleDownloadScript}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[12px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5 text-[#33C6F4]" />
                  <span>Bajar .js</span>
                </button>
                <button
                  type="button"
                  disabled={itemsToExport.length === 0}
                  onClick={handleDownloadJson}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[12px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] disabled:opacity-40"
                >
                  <FileJson2 className="w-3.5 h-3.5 text-[#33C6F4]" />
                  <span>Bajar .json</span>
                </button>
                <button
                  type="button"
                  disabled={itemsToExport.length === 0}
                  onClick={handleDownloadPython}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[12px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] disabled:opacity-40"
                >
                  <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Bajar .py</span>
                </button>
              </div>

              <button
                type="button"
                disabled={itemsToExport.length === 0}
                onClick={handleGeneratePython}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-[12.5px] font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 disabled:opacity-40"
              >
                <Terminal className="w-3.5 h-3.5" />
                <span>Generar .py</span>
              </button>

              <button
                type="button"
                disabled={itemsToExport.length === 0}
                onClick={handleSendToQueue}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] disabled:opacity-40"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[#33C6F4]" />
                <span>Enviar {itemsToExport.length} ítems a Por publicar</span>
              </button>
            </div>
          </div>

          {/* Import JSON back from JS script */}
          <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-3">
            <h2 className="font-display text-[15.5px] font-semibold text-[#F4F6F9]">
              Importar JSON con fotos
            </h2>
            <p className="text-[12.5px] text-[#8E97A6] leading-relaxed">
              Cuando tu script descargue <code className="font-mono text-[#D2D7E0]">catalogo_{marca}.json</code>, súbelo aquí para ver las fotos y carpetas en <strong className="text-[#F4F6F9]">Por publicar</strong>.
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

        {/* Live Preview (Script JS / JSON tabs) */}
        <div className="lg:col-span-2 bg-[#16181D] border border-[#282C35] rounded-xl flex flex-col overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#282C35] flex flex-wrap items-center justify-between gap-2 bg-[#1B1E24]">
            <div className="flex items-center gap-1 bg-[#111215] p-1 rounded-lg border border-[#282C35]">
              <button
                type="button"
                onClick={() => setOutputTab('script')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors ${
                  outputTab === 'script'
                    ? 'bg-[#22262E] text-[#F4F6F9]'
                    : 'text-[#8E97A6] hover:text-[#F4F6F9]'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5 text-[#33C6F4]" />
                <span>Script JS (Mercado Libre)</span>
              </button>
              <button
                type="button"
                onClick={() => setOutputTab('json')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors ${
                  outputTab === 'json'
                    ? 'bg-[#22262E] text-[#F4F6F9]'
                    : 'text-[#8E97A6] hover:text-[#F4F6F9]'
                }`}
              >
                <FileJson2 className="w-3.5 h-3.5 text-[#33C6F4]" />
                <span>JSON</span>
              </button>
              <button
                type="button"
                onClick={() => setOutputTab('python')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors ${
                  outputTab === 'python'
                    ? 'bg-[#22262E] text-[#F4F6F9]'
                    : 'text-[#8E97A6] hover:text-[#F4F6F9]'
                }`}
              >
                <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                <span>Python (.py)</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11.5px] font-mono text-[#8E97A6] tabular-nums hidden sm:inline">
                {activeFilename} · {itemsToExport.length} ítems
              </span>
              {outputTab === 'python' && (
                <button
                  type="button"
                  disabled={itemsToExport.length === 0}
                  onClick={handleDownloadPython}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12px] font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar .py</span>
                </button>
              )}
              <button
                type="button"
                disabled={itemsToExport.length === 0}
                onClick={() => void handleCopy(outputTab)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12px] font-medium text-[#D2D7E0] bg-[#111215] border border-[#2C313C] hover:border-[#33C6F4] disabled:opacity-40"
              >
                {copiedKey === outputTab ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>Copiar</span>
              </button>
            </div>
          </div>

          {outputTab === 'script' && (
            <div className="px-4 py-2.5 bg-[#111215] border-b border-[#232730] text-[12px] text-[#98A1B0]">
              Abre <span className="font-mono text-[#D2D7E0]">mercadolibre.com.ve</span>, pulsa{' '}
              <span className="font-mono text-[#D2D7E0]">F12 → Consola</span>, pega el script y presiona Enter. Al finalizar descargará{' '}
              <span className="font-mono text-[#33C6F4]">catalogo_{marca}.json</span>.
            </div>
          )}

          {outputTab === 'python' && (
            <div className="px-4 py-2.5 bg-[#111215] border-b border-[#232730] text-[12px] text-[#98A1B0]">
              Paso 4: crea <span className="font-mono text-[#D2D7E0]">{settings.carpetaDestinoNombre}/&lt;MARCA&gt;/&lt;carpeta - $precio1&gt;/</span> con las fotos descargadas,{' '}
              <span className="font-mono text-[#D2D7E0]">info.txt</span> y <span className="font-mono text-[#D2D7E0]">datos.json</span>. Ejecuta{' '}
              <span className="font-mono text-emerald-400">python {pythonFilename} catalogo_{marca}.json</span>.
            </div>
          )}

          <pre className="p-4 text-[12px] font-mono text-[#C8D0DC] overflow-auto max-h-[620px] leading-relaxed bg-[#111215] flex-1">
            {previewString}
          </pre>
        </div>
      </div>
    </div>
  );
};
