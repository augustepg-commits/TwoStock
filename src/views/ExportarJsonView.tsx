import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Store,
} from 'lucide-react';
import type { CatalogItem, EnrichedCatalogJson, ExportOutputTab, NavSection } from '../types/catalog';
import { useCatalog } from '../context/CatalogContext';
import {
  buildExportFilename,
  buildExportJson,
  buildFacebookMarketplaceScript,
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
  initialTab?: ExportOutputTab;
  onClearInitialTab?: () => void;
}

type ExportScope = 'todos' | 'nuevos' | 'cambios' | 'con_fotos';

export const ExportarJsonView: React.FC<ExportarJsonViewProps> = ({
  onNavigate,
  initialTab,
  onClearInitialTab,
}) => {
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
  const [outputTab, setOutputTab] = useState<ExportOutputTab>(initialTab ?? 'script');
  const [copiedKey, setCopiedKey] = useState<ExportOutputTab | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // Step 5 (Facebook Marketplace) options
  const [fbAutoPublicar, setFbAutoPublicar] = useState<boolean>(true);
  const [fbModoPrecio, setFbModoPrecio] = useState<'venta' | 'costo'>('venta');
  const [fbCategoria, setFbCategoria] = useState<string>('Autopartes y accesorios');
  const [fbEstado, setFbEstado] = useState<'Nuevo' | 'Usado - Como nuevo' | 'Usado - Buen estado'>('Nuevo');
  const [fbUbicacion, setFbUbicacion] = useState<string>('');
  const [fbLimite, setFbLimite] = useState<number>(10);
  const [fbPausarCada, setFbPausarCada] = useState<number>(0);
  const [fbPausaTandaMin, setFbPausaTandaMin] = useState<number>(10);
  const [fbPausaMin, setFbPausaMin] = useState<number>(25);
  const [fbPausaMax, setFbPausaMax] = useState<number>(55);
  const [fbRedondear, setFbRedondear] = useState<boolean>(true);

  useEffect(() => {
    if (initialTab) {
      setOutputTab(initialTab);
      onClearInitialTab?.();
    }
  }, [initialTab, onClearInitialTab]);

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

  const jsonFilename = buildExportFilename(marca, scope === 'todos' ? '' : scope);
  const scriptFilename = buildScraperFilename(marca, scope === 'todos' ? '' : scope);
  const pythonFilename = buildPythonFilename(marca, scope === 'todos' ? '' : scope);

  const pythonPayload = useMemo(() => {
    return buildPythonScript(exportPayload, {
      fecha_catalogo: selectedSnap.fecha_catalogo,
      factor_venta: factor,
      marca,
      carpeta_destino: settings.carpetaDestinoNombre,
      nota_publicacion: settings.notaPublicacion,
      filename: pythonFilename,
    });
  }, [exportPayload, selectedSnap.fecha_catalogo, factor, marca, settings.carpetaDestinoNombre, settings.notaPublicacion, pythonFilename]);

  const fbPayload = useMemo(() => {
    return buildFacebookMarketplaceScript({
      marca,
      carpeta_origen: settings.carpetaDestinoNombre,
      auto_publicar: fbAutoPublicar,
      modo_precio: fbModoPrecio,
      categoria_fb: fbCategoria,
      estado_fb: fbEstado,
      ubicacion_fb: fbUbicacion,
      nota_publicacion: settings.notaPublicacion,
      limite_por_tanda: fbLimite,
      pausar_cada: fbPausarCada,
      pausa_tanda_min: fbPausaTandaMin,
      pausa_min_seg: fbPausaMin,
      pausa_max_seg: fbPausaMax,
      redondear_precio: fbRedondear,
      factor_venta: factor,
    });
  }, [
    marca,
    settings.carpetaDestinoNombre,
    settings.notaPublicacion,
    fbAutoPublicar,
    fbModoPrecio,
    fbCategoria,
    fbEstado,
    fbUbicacion,
    fbLimite,
    fbPausarCada,
    fbPausaTandaMin,
    fbPausaMin,
    fbPausaMax,
    fbRedondear,
    factor,
  ]);

  const pythonString = pythonPayload.pythonCode;
  const fbString = fbPayload.pythonCode;

  const activeContent =
    outputTab === 'script'
      ? scriptString
      : outputTab === 'python'
      ? pythonString
      : outputTab === 'fb'
      ? fbString
      : jsonString;
  const previewString = useMemo(() => {
    if (activeContent.length <= 24000) return activeContent;
    return `${activeContent.slice(0, 24000)}\n\n... (vista previa truncada; al copiar o descargar se incluyen los ${itemsToExport.length} repuestos completos)`;
  }, [activeContent, itemsToExport.length]);

  const fbFilename = fbPayload.filename;
  const baseCatalogoFilename = buildExportFilename(marca);
  const activeFilename =
    outputTab === 'script'
      ? scriptFilename
      : outputTab === 'python'
      ? pythonFilename
      : outputTab === 'fb'
      ? fbFilename
      : jsonFilename;

  const handleCopy = async (tab: ExportOutputTab = outputTab) => {
    const content =
      tab === 'script'
        ? scriptString
        : tab === 'python'
        ? pythonString
        : tab === 'fb'
        ? fbString
        : jsonString;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedKey(tab);
      notify(
        tab === 'script'
          ? `Script JS copiado (${itemsToExport.length} ítems) — pégalo en la consola de Mercado Libre`
          : tab === 'python'
          ? `Script de carpetas copiado (${itemsToExport.length} publicaciones)`
          : tab === 'fb'
          ? `Script de Facebook Marketplace copiado (${fbFilename})`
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

  const handleDownloadFb = () => {
    downloadTextFile(fbFilename, fbString, 'text/x-python;charset=utf-8');
    notify(`Descargado ${fbFilename} — listo para automatizar Facebook Marketplace`, 'success');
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
          Scripts: Mercado Libre, Carpetas y Facebook Marketplace
        </h1>
        <p className="text-[13.5px] text-[#98A1B0] mt-1">
          Pasos 3, 4 y 5 en un solo lugar: saca las fotos en JSON, organízalas en carpetas y automatiza la publicación en Facebook Marketplace.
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

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={itemsToExport.length === 0}
                  onClick={handleGeneratePython}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 disabled:opacity-40"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  <span>Paso 4 (.py)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOutputTab('fb');
                    notify(`Script de Facebook Marketplace listo (${fbFilename})`, 'success');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#33C6F4] bg-[#33C6F4]/10 border border-[#33C6F4]/35 hover:bg-[#33C6F4]/20"
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>Paso 5 (FB)</span>
                </button>
              </div>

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
              Cuando tu script descargue <code className="font-mono text-[#D2D7E0]">{baseCatalogoFilename}</code>, súbelo aquí para ver las fotos y carpetas en <strong className="text-[#F4F6F9]">Por publicar</strong>.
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
            <div className="flex flex-wrap items-center gap-1 bg-[#111215] p-1 rounded-lg border border-[#282C35]">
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
                <span>3. JS (ML)</span>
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
                <span>4. Carpetas (.py)</span>
              </button>
              <button
                type="button"
                onClick={() => setOutputTab('fb')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors ${
                  outputTab === 'fb'
                    ? 'bg-[#22262E] text-[#F4F6F9]'
                    : 'text-[#8E97A6] hover:text-[#F4F6F9]'
                }`}
              >
                <Store className="w-3.5 h-3.5 text-[#7C6AEF]" />
                <span>5. FB Marketplace (.py)</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11.5px] font-mono text-[#8E97A6] tabular-nums hidden sm:inline">
                {activeFilename}{outputTab !== 'fb' ? ` · ${itemsToExport.length} ítems` : ''}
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
              {outputTab === 'fb' && (
                <button
                  type="button"
                  onClick={handleDownloadFb}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
                >
                  <Download className="w-3.5 h-3.5 stroke-[2.3]" />
                  <span>Descargar bot FB</span>
                </button>
              )}
              <button
                type="button"
                disabled={outputTab !== 'fb' && itemsToExport.length === 0}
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
              Paso 3: abre <span className="font-mono text-[#D2D7E0]">mercadolibre.com.ve</span>, pulsa{' '}
              <span className="font-mono text-[#D2D7E0]">F12 → Consola</span>, pega el script y presiona Enter. Al finalizar descargará{' '}
              <span className="font-mono text-[#33C6F4]">{baseCatalogoFilename}</span>.
            </div>
          )}

          {outputTab === 'python' && (
            <div className="px-4 py-2.5 bg-[#111215] border-b border-[#232730] text-[12px] text-[#98A1B0]">
              Paso 4: crea <span className="font-mono text-[#D2D7E0]">{settings.carpetaDestinoNombre}/&lt;MARCA&gt;/&lt;carpeta - $precio1&gt;/</span> con las fotos descargadas,{' '}
              <span className="font-mono text-[#D2D7E0]">info.txt</span> y <span className="font-mono text-[#D2D7E0]">datos.json</span>. Ejecuta{' '}
              <span className="font-mono text-emerald-400">python {pythonFilename} {baseCatalogoFilename}</span>.
            </div>
          )}

          {outputTab === 'fb' && (
            <div className="px-4 py-3.5 bg-[#14171E] border-b border-[#282C35] space-y-3">
              <div className="text-[12px] text-[#98A1B0] leading-relaxed">
                Paso 5: guárdalo <span className="font-semibold text-[#F4F6F9]">dentro de <span className="font-mono text-[#D2D7E0]">{settings.carpetaDestinoNombre}/</span></span> y ejecútalo allí. Abre Facebook Marketplace con tu sesión guardada (sin guardar contraseñas) y evita duplicados en <span className="font-mono text-[#D2D7E0]">publicados_fb.json</span>.
              </div>
              <div className="bg-[#111215] border border-[#282C35] rounded-xl divide-y divide-[#232730]">
                <div className="p-3.5 space-y-2.5">
                  <div className="text-[11.5px] font-semibold text-[#E2E8F0]">
                    1. Datos de cada publicación
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#9BA5B5]">Modo de publicación</span>
                      <select
                        value={fbAutoPublicar ? 'auto' : 'manual'}
                        onChange={(e) => setFbAutoPublicar(e.target.value === 'auto')}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12px] text-[#F4F6F9]"
                      >
                        <option value="auto">Auto-publicar</option>
                        <option value="manual">Revisar antes de publicar</option>
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#9BA5B5]">Precio a usar en FB</span>
                      <select
                        value={fbModoPrecio}
                        onChange={(e) => setFbModoPrecio(e.target.value === 'costo' ? 'costo' : 'venta')}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12px] text-[#F4F6F9]"
                      >
                        <option value="venta">Precio 1 Venta ($)</option>
                        <option value="costo">Precio 1 Costo ($)</option>
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#9BA5B5]">Estado del artículo</span>
                      <select
                        value={fbEstado}
                        onChange={(e) =>
                          setFbEstado(e.target.value as 'Nuevo' | 'Usado - Como nuevo' | 'Usado - Buen estado')
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12px] text-[#F4F6F9]"
                      >
                        <option value="Nuevo">Nuevo</option>
                        <option value="Usado - Como nuevo">Usado - Como nuevo</option>
                        <option value="Usado - Buen estado">Usado - Buen estado</option>
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#9BA5B5]">Categoría FB</span>
                      <input
                        type="text"
                        value={fbCategoria}
                        onChange={(e) => setFbCategoria(e.target.value)}
                        placeholder="Autopartes y accesorios"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12px] text-[#F4F6F9]"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#9BA5B5]">Ubicación (opcional)</span>
                      <input
                        type="text"
                        value={fbUbicacion}
                        onChange={(e) => setFbUbicacion(e.target.value)}
                        placeholder="Ej. Caracas, Venezuela"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12px] text-[#F4F6F9] placeholder:text-[#5C6473]"
                      />
                    </label>

                    <label className="flex items-end pb-1.5 gap-2 cursor-pointer text-[12px] text-[#D2D7E0]">
                      <input
                        type="checkbox"
                        checked={fbRedondear}
                        onChange={(e) => setFbRedondear(e.target.checked)}
                        className="accent-[#33C6F4]"
                      />
                      <span>Redondear precio a entero</span>
                    </label>
                  </div>
                </div>

                <div className="p-3.5 space-y-3">
                  <div className="text-[11.5px] font-semibold text-[#E2E8F0]">
                    2. Ritmo y pausas (para evitar bloqueos)
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                    <div className="space-y-1.5">
                      <div className="text-[12px] font-medium text-[#F4F6F9]">
                        Espera entre un anuncio y otro
                      </div>
                      <p className="text-[11px] text-[#8E97A6]">
                        Pausa corta al azar en <strong className="text-[#D2D7E0]">segundos</strong>.
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block space-y-1">
                          <span className="text-[10.5px] text-[#9BA5B5]">Mínimo (seg)</span>
                          <input
                            type="number"
                            min={5}
                            max={300}
                            value={fbPausaMin}
                            onChange={(e) => {
                              const v = parseInt(e.target.value, 10);
                              if (Number.isFinite(v) && v >= 5) {
                                setFbPausaMin(v);
                                if (fbPausaMax < v + 5) setFbPausaMax(v + 5);
                              }
                            }}
                            className="w-full px-2 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12px] font-mono text-[#F4F6F9] tabular-nums"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[10.5px] text-[#9BA5B5]">Máximo (seg)</span>
                          <input
                            type="number"
                            min={10}
                            max={600}
                            value={fbPausaMax}
                            onChange={(e) => {
                              const v = parseInt(e.target.value, 10);
                              if (Number.isFinite(v) && v >= fbPausaMin + 5) setFbPausaMax(v);
                            }}
                            className="w-full px-2 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12px] font-mono text-[#F4F6F9] tabular-nums"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="space-y-1.5 lg:border-l lg:border-[#232730] lg:pl-3.5">
                      <div className="text-[12px] font-medium text-[#F4F6F9]">
                        Descanso largo por tandas
                      </div>
                      <p className="text-[11px] text-[#8E97A6]">
                        Cada X anuncios, para unos <strong className="text-[#D2D7E0]">minutos</strong>.
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block space-y-1">
                          <span className="text-[10.5px] text-[#9BA5B5]">Cada (anuncios)</span>
                          <input
                            type="number"
                            min={0}
                            max={200}
                            value={fbPausarCada}
                            onChange={(e) => {
                              const v = parseInt(e.target.value, 10);
                              if (Number.isFinite(v) && v >= 0 && v <= 200) setFbPausarCada(v);
                            }}
                            className="w-full px-2 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12px] font-mono text-[#F4F6F9] tabular-nums"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[10.5px] text-[#9BA5B5]">Descanso (min)</span>
                          <input
                            type="number"
                            min={1}
                            max={240}
                            value={fbPausaTandaMin}
                            disabled={fbPausarCada <= 0}
                            onChange={(e) => {
                              const v = parseInt(e.target.value, 10);
                              if (Number.isFinite(v) && v >= 1 && v <= 240) setFbPausaTandaMin(v);
                            }}
                            className="w-full px-2 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12px] font-mono text-[#F4F6F9] tabular-nums disabled:opacity-45"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="space-y-1.5 lg:border-l lg:border-[#232730] lg:pl-3.5">
                      <div className="text-[12px] font-medium text-[#F4F6F9]">
                        Límite de esta sesión
                      </div>
                      <p className="text-[11px] text-[#8E97A6]">
                        Pon <strong className="text-[#D2D7E0]">0</strong> para publicar todas.
                      </p>
                      <label className="block space-y-1">
                        <span className="text-[10.5px] text-[#9BA5B5]">Total a publicar</span>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={fbLimite}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            if (Number.isFinite(v) && v >= 0 && v <= 500) setFbLimite(v);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12px] font-mono text-[#F4F6F9] tabular-nums"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="text-[12px] text-[#C8D0DC] bg-[#16181D] border border-[#232730] rounded-lg px-3 py-2 leading-relaxed">
                    <span className="text-[#33C6F4] font-semibold">Resumen: </span>
                    Publicará{' '}
                    <strong className="text-[#F4F6F9]">
                      {fbLimite === 0 ? 'todas las pendientes' : `hasta ${fbLimite} anuncios`}
                    </strong>
                    , esperando entre{' '}
                    <strong className="text-[#F4F6F9]">
                      {fbPausaMin} y {fbPausaMax} segundos
                    </strong>{' '}
                    entre cada uno
                    {fbPausarCada > 0 ? (
                      <>
                        , y cada{' '}
                        <strong className="text-[#F4F6F9]">{fbPausarCada} anuncios</strong>{' '}
                        descansará{' '}
                        <strong className="text-[#F4F6F9]">{fbPausaTandaMin} min</strong> antes de seguir.
                      </>
                    ) : (
                      <> (sin descansos largos automáticos).</>
                    )}
                  </div>
                </div>
              </div>
              <div className="text-[11.5px] font-mono text-[#8E97A6] bg-[#111215] border border-[#232730] rounded-lg px-3 py-2 overflow-x-auto whitespace-nowrap">
                <span className="text-[#33C6F4]">pip install playwright pillow &amp;&amp; playwright install chromium</span>
                {'  →  '}
                <span className="text-emerald-400">python {fbFilename} --dry-run</span>
                {'  →  '}
                <span className="text-[#F4F6F9]">python {fbFilename}</span>
              </div>
              <p className="text-[11.5px] text-[#9BA5B5]">
                Botón flotante <span className="text-[#F4F6F9]">Pausar / Reanudar</span> en el navegador y comandos en consola:{' '}
                <code className="font-mono text-[#33C6F4]">p</code>, <code className="font-mono text-[#33C6F4]">p 10</code>,{' '}
                <code className="font-mono text-[#33C6F4]">r</code>, <code className="font-mono text-[#33C6F4]">s</code>,{' '}
                <code className="font-mono text-[#33C6F4]">tanda 5</code>, <code className="font-mono text-[#33C6F4]">espera 10</code>,{' '}
                <code className="font-mono text-[#33C6F4]">limite 20</code>, <code className="font-mono text-[#33C6F4]">q</code>.
              </p>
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
