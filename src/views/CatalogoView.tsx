import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Download,
  FileJson2,
  FileCode2,
  Terminal,
  FolderPlus,
  Copy,
  X,
  ExternalLink,
  Check,
  CheckCircle2,
  Circle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { CatalogItem } from '../types/catalog';
import { useCatalog } from '../context/CatalogContext';
import {
  buildCarpetaUnificada,
  buildExportFilename,
  buildExportJson,
  buildMarketplaceCopy,
  buildPythonFilename,
  buildPythonScript,
  buildScraperFilename,
  buildScraperScript,
  calcSalePrice,
  downloadTextFile,
  exportItemsToCsv,
  formatMoney,
  padId,
} from '../utils/catalogUtils';

interface CatalogoViewProps {
  initialBrand?: string;
  onClearInitialBrand?: () => void;
}

const PAGE_SIZE = 40;

export const CatalogoView: React.FC<CatalogoViewProps> = ({ initialBrand, onClearInitialBrand }) => {
  const {
    snapshots,
    activeSnapshot,
    setActiveSnapshotId,
    settings,
    updateSettings,
    photosByCodigo,
    publishedCodes,
    isItemPublished,
    toggleItemPublished,
    setItemsPublished,
    setBrandPublished,
    sendItemsToQueue,
    notify,
  } = useCatalog();

  const [brandFilter, setBrandFilter] = useState<string>(initialBrand || 'TODAS');
  const [publishFilter, setPublishFilter] = useState<'todos' | 'pendientes' | 'publicados'>('todos');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedCodes, setSelectedCodes] = useState<Set<string>>(new Set());
  const [detailItem, setDetailItem] = useState<CatalogItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (initialBrand) {
      setBrandFilter(initialBrand);
      setPage(1);
      onClearInitialBrand?.();
    }
  }, [initialBrand, onClearInitialBrand]);

  const brandCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of activeSnapshot.items) {
      map.set(it.marca, (map.get(it.marca) ?? 0) + 1);
    }
    return map;
  }, [activeSnapshot.items]);

  const brandPublishedCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of activeSnapshot.items) {
      if (publishedCodes.has(it.codigo.trim().toUpperCase())) {
        map.set(it.marca, (map.get(it.marca) ?? 0) + 1);
      }
    }
    return map;
  }, [activeSnapshot.items, publishedCodes]);

  const currentBrandAllDone =
    brandFilter !== 'TODAS' &&
    (brandCounts.get(brandFilter) ?? 0) > 0 &&
    (brandPublishedCounts.get(brandFilter) ?? 0) >= (brandCounts.get(brandFilter) ?? 0);

  const scopeItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeSnapshot.items.filter((it) => {
      if (brandFilter !== 'TODAS' && it.marca !== brandFilter) return false;
      if (!q) return true;
      return (
        it.codigo.toLowerCase().includes(q) ||
        it.item.toLowerCase().includes(q) ||
        it.subcategoria.toLowerCase().includes(q) ||
        it.marca.toLowerCase().includes(q)
      );
    });
  }, [activeSnapshot.items, brandFilter, search]);

  const filtered = useMemo(() => {
    if (publishFilter === 'todos') return scopeItems;
    return scopeItems.filter((it) => {
      const done = publishedCodes.has(it.codigo.trim().toUpperCase());
      return publishFilter === 'publicados' ? done : !done;
    });
  }, [scopeItems, publishFilter, publishedCodes]);

  const scopePublishedCount = useMemo(
    () => scopeItems.filter((it) => publishedCodes.has(it.codigo.trim().toUpperCase())).length,
    [scopeItems, publishedCodes]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const toggleSelect = (codigo: string) => {
    setSelectedCodes((prev) => {
      const next = new Set(prev);
      if (next.has(codigo)) next.delete(codigo);
      else next.add(codigo);
      return next;
    });
  };

  const toggleSelectPage = () => {
    const allSelected = pageItems.length > 0 && pageItems.every((i) => selectedCodes.has(i.codigo));
    setSelectedCodes((prev) => {
      const next = new Set(prev);
      for (const i of pageItems) {
        if (allSelected) next.delete(i.codigo);
        else next.add(i.codigo);
      }
      return next;
    });
  };

  const getSelectedItems = (): CatalogItem[] => {
    if (selectedCodes.size === 0) return filtered;
    return activeSnapshot.items.filter((i) => selectedCodes.has(i.codigo));
  };

  const handleExportJson = () => {
    const items = getSelectedItems();
    const labelMarca = brandFilter === 'TODAS' ? 'TODAS' : brandFilter;
    const json = buildExportJson(items, {
      fecha_catalogo: activeSnapshot.fecha_catalogo,
      factor_venta: settings.factorVenta,
      marca: labelMarca,
      photosByCodigo,
    });
    const filename = buildExportFilename(labelMarca, selectedCodes.size > 0 ? 'seleccion' : '');
    downloadTextFile(filename, JSON.stringify(json, null, 2));
    notify(`JSON descargado (${items.length} repuestos) — ${filename}`, 'success');
  };

  const handleExportScript = async () => {
    const items = getSelectedItems();
    const labelMarca = brandFilter === 'TODAS' ? 'TODAS' : brandFilter;
    const script = buildScraperScript(items, {
      fecha_catalogo: activeSnapshot.fecha_catalogo,
      factor_venta: settings.factorVenta,
      marca: labelMarca,
      fotos_por_item: 3,
    });
    const filename = buildScraperFilename(labelMarca, selectedCodes.size > 0 ? 'seleccion' : '');
    downloadTextFile(filename, script, 'text/javascript;charset=utf-8');
    try {
      await navigator.clipboard.writeText(script);
      notify(`Script JS descargado y copiado (${items.length} repuestos) — ${filename}`, 'success');
    } catch {
      notify(`Script JS descargado (${items.length} repuestos) — ${filename}`, 'success');
    }
  };

  const handleExportPython = async () => {
    const items = getSelectedItems();
    const labelMarca = brandFilter === 'TODAS' ? 'TODAS' : brandFilter;
    const json = buildExportJson(items, {
      fecha_catalogo: activeSnapshot.fecha_catalogo,
      factor_venta: settings.factorVenta,
      marca: labelMarca,
      photosByCodigo,
    });
    const { pythonCode, filename, count } = buildPythonScript(json, {
      fecha_catalogo: activeSnapshot.fecha_catalogo,
      factor_venta: settings.factorVenta,
      marca: labelMarca,
      carpeta_destino: settings.carpetaDestinoNombre,
      nota_publicacion: settings.notaPublicacion,
      filename: buildPythonFilename(labelMarca, selectedCodes.size > 0 ? 'seleccion' : ''),
    });
    downloadTextFile(filename, pythonCode, 'text/x-python;charset=utf-8');
    try {
      await navigator.clipboard.writeText(pythonCode);
      notify(`Archivo .py descargado y copiado (${count} ítems) — ${filename}`, 'success');
    } catch {
      notify(`Archivo .py descargado (${count} ítems) — ${filename}`, 'success');
    }
  };

  const handleExportCsv = () => {
    const items = getSelectedItems();
    const cleanMarca = (brandFilter === 'TODAS' ? 'TODAS' : brandFilter).replace(/[^A-Za-z0-9]+/g, '_');
    const filename = `paso2_catalogo_${cleanMarca}.csv`;
    exportItemsToCsv(items, settings.factorVenta, activeSnapshot.fecha_catalogo, filename);
    notify(`CSV exportado (${items.length} repuestos) — ${filename}`, 'success');
  };

  const handleSendToQueue = () => {
    const items = getSelectedItems();
    const count = sendItemsToQueue(items, activeSnapshot.fecha_catalogo, settings.factorVenta);
    notify(`${count} repuesto(s) enviados a "Por publicar"`, 'success');
    setSelectedCodes(new Set());
  };

  const handleCopy = async (text: string, id: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      notify(`${label} copiado al portapapeles`, 'success');
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      notify('No se pudo copiar automáticamente', 'warning');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F4F6F9] leading-tight">
            Catálogo de repuestos
          </h1>
          <p className="text-[13.5px] text-[#98A1B0] mt-1">
            {filtered.length} de {activeSnapshot.totalItems} repuestos · Fecha {activeSnapshot.fecha_catalogo}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={activeSnapshot.id}
            onChange={(e) => {
              setActiveSnapshotId(e.target.value);
              setBrandFilter('TODAS');
              setPage(1);
              setSelectedCodes(new Set());
            }}
            aria-label="Seleccionar lista guardada"
            className="px-3 py-2 rounded-lg bg-[#1B1E24] border border-[#2C313C] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
          >
            {snapshots.map((s) => (
              <option key={s.id} value={s.id}>
                Lista {s.fecha_catalogo} ({s.totalItems})
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#1B1E24] border border-[#2C313C] text-[12.5px] text-[#98A1B0]">
            <span>Factor</span>
            <input
              type="number"
              step="0.05"
              min="1"
              max="10"
              value={settings.factorVenta}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v) && v >= 0.1 && v <= 20) {
                  updateSettings({ factorVenta: v });
                }
              }}
              className="w-16 px-2 py-0.5 rounded bg-[#111215] border border-[#282C35] text-[#33C6F4] font-mono text-[13px] tabular-nums focus:outline-none focus:border-[#33C6F4]"
            />
          </label>
        </div>
      </div>

      {/* Filters & Bulk Actions */}
      <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#6C7585] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar por código, título, marca o subcategoría..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[13px] text-[#F4F6F9] placeholder:text-[#6C7585] focus:outline-none focus:border-[#33C6F4]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedCodes.size > 0 && (
              <button
                type="button"
                onClick={() => {
                  const items = getSelectedItems();
                  const count = setItemsPublished(items, true);
                  notify(`${count} repuesto(s) marcados como publicados`, 'success');
                  setSelectedCodes(new Set());
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Marcar publicados ({selectedCodes.size})</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSendToQueue}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#0B0D11] brand-gradient-bg hover:opacity-90 whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5 stroke-[2.3]" />
              <span>
                {selectedCodes.size > 0
                  ? `A Por publicar (${selectedCodes.size})`
                  : 'Enviar filtro a cola'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportScript()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#E5E9F0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] whitespace-nowrap shrink-0"
            >
              <FileCode2 className="w-3.5 h-3.5 text-[#33C6F4]" />
              <span>Fotos ML (JS)</span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#E5E9F0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] whitespace-nowrap shrink-0"
            >
              <FileJson2 className="w-3.5 h-3.5 text-[#33C6F4]" />
              <span>JSON</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportPython()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 whitespace-nowrap shrink-0"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Carpetas (.py)</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#E5E9F0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* Publish status filter + single-brand quick toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#232730]">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'todos' as const, label: `Todos (${scopeItems.length})` },
              { id: 'pendientes' as const, label: `Sin publicar (${scopeItems.length - scopePublishedCount})` },
              { id: 'publicados' as const, label: `Publicados (${scopePublishedCount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setPublishFilter(tab.id);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium border transition-colors tabular-nums ${
                  publishFilter === tab.id
                    ? tab.id === 'publicados'
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                      : 'bg-[#22262E] border-[#33C6F4] text-[#F4F6F9]'
                    : 'bg-[#111215] border-[#282C35] text-[#98A1B0] hover:text-[#F4F6F9]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {brandFilter !== 'TODAS' && (
            <button
              type="button"
              onClick={() => {
                const count = setBrandPublished(brandFilter, !currentBrandAllDone);
                notify(
                  !currentBrandAllDone
                    ? `${brandFilter} marcada completa (${count} repuestos)`
                    : `${brandFilter} desmarcada`,
                  !currentBrandAllDone ? 'success' : 'info'
                );
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[12px] font-medium border transition-colors ${
                currentBrandAllDone
                  ? 'bg-[#1B1E24] border-[#2C313C] text-[#98A1B0] hover:text-[#F4F6F9]'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {currentBrandAllDone
                  ? `Desmarcar ${brandFilter}`
                  : `Marcar toda ${brandFilter} como publicada`}
              </span>
            </button>
          )}
        </div>

        {/* Brand tabs */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#232730]">
          <button
            type="button"
            onClick={() => {
              setBrandFilter('TODAS');
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-colors tabular-nums ${
              brandFilter === 'TODAS'
                ? 'bg-[#22262E] border-[#33C6F4] text-[#F4F6F9]'
                : 'bg-[#111215] border-[#282C35] text-[#98A1B0] hover:text-[#F4F6F9]'
            }`}
          >
            Todas ({activeSnapshot.totalItems})
          </button>
          {activeSnapshot.marcas.map((m) => {
            const total = brandCounts.get(m) ?? 0;
            const done = brandPublishedCounts.get(m) ?? 0;
            const isComplete = total > 0 && done >= total;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setBrandFilter(m);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-colors tabular-nums inline-flex items-center gap-1.5 ${
                  brandFilter === m
                    ? 'bg-[#22262E] border-[#33C6F4] text-[#F4F6F9]'
                    : isComplete
                      ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300 hover:border-emerald-400'
                      : 'bg-[#111215] border-[#282C35] text-[#98A1B0] hover:text-[#F4F6F9]'
                }`}
              >
                {isComplete && <CheckCircle2 className="w-3 h-3 text-emerald-400" />}
                <span>
                  {m} ({done > 0 && !isComplete ? `${done}/${total}` : total})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#16181D] border border-[#282C35] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#1B1E24]">
              <tr className="border-b border-[#282C35] text-[11px] uppercase tracking-wider text-[#8E97A6]">
                <th className="py-3 pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    checked={pageItems.length > 0 && pageItems.every((i) => selectedCodes.has(i.codigo))}
                    onChange={toggleSelectPage}
                    aria-label="Seleccionar página"
                    className="rounded border-[#363C48] bg-[#111215] accent-[#33C6F4]"
                  />
                </th>
                <th className="py-3 px-3 font-medium">Publicado</th>
                <th className="py-3 px-3 font-medium">Código</th>
                <th className="py-3 px-3 font-medium">Marca</th>
                <th className="py-3 px-3 font-medium">Producto</th>
                <th className="py-3 px-3 font-medium text-right">Costo ($)</th>
                <th className="py-3 px-3 font-medium text-right">Costo (Bs)</th>
                <th className="py-3 px-3 font-medium text-right">Venta ($)</th>
                <th className="py-3 px-3 font-medium text-right">Venta (Bs)</th>
                <th className="py-3 px-4 font-medium text-right">Exist.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232730] text-[13px]">
              {pageItems.map((row) => {
                const isChecked = selectedCodes.has(row.codigo);
                const isDone = isItemPublished(row.codigo);
                const hasPhotos = (photosByCodigo.get(row.codigo.trim().toUpperCase())?.length ?? 0) > 0;
                const ventaUsd = calcSalePrice(row.precio_1_dolares, settings.factorVenta);
                const ventaBs = calcSalePrice(row.precio_2_bolivares, settings.factorVenta);

                return (
                  <tr
                    key={`${row.itemNumber}-${row.codigo}`}
                    onClick={() => setDetailItem(row)}
                    className={`cursor-pointer transition-colors ${
                      isChecked
                        ? 'bg-[#33C6F4]/8'
                        : isDone
                          ? 'bg-emerald-500/[0.04] hover:bg-emerald-500/[0.08]'
                          : 'hover:bg-[#1B1E24]/80'
                    }`}
                  >
                    <td className="py-3 pl-4 pr-2" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelect(row.codigo)}
                        aria-label={`Seleccionar ${row.codigo}`}
                        className="rounded border-[#363C48] bg-[#111215] accent-[#33C6F4]"
                      />
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => toggleItemPublished(row)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11.5px] font-medium border transition-colors ${
                          isDone
                            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25'
                            : 'bg-[#111215] border-[#282C35] text-[#8E97A6] hover:border-[#33C6F4]/50 hover:text-[#F4F6F9]'
                        }`}
                      >
                        {isDone ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Circle className="w-3.5 h-3.5" />
                        )}
                        <span>{isDone ? 'Hecho' : 'Pendiente'}</span>
                      </button>
                    </td>
                    <td className="py-3 px-3 font-mono text-[12px] text-[#D2D7E0] whitespace-nowrap">
                      {row.codigo}
                    </td>
                    <td className="py-3 px-3 text-[12.5px] font-medium text-[#33C6F4] whitespace-nowrap">
                      {row.marca}
                    </td>
                    <td className="py-3 px-3 min-w-[260px]">
                      <div className="text-[#F4F6F9] font-medium leading-snug flex items-center gap-2">
                        <span className={isDone ? 'text-[#C8F0DF]' : ''}>{row.item}</span>
                        {hasPhotos && (
                          <span className="text-[10.5px] font-mono text-emerald-400 shrink-0">
                            FOTO
                          </span>
                        )}
                      </div>
                      {row.subcategoria && (
                        <div className="text-[11.5px] text-[#7D8798] mt-0.5">{row.subcategoria}</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-[#98A1B0] tabular-nums whitespace-nowrap">
                      {formatMoney(row.precio_1_dolares, '$')}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-[#7D8798] tabular-nums whitespace-nowrap">
                      {formatMoney(row.precio_2_bolivares, 'Bs.')}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                      {formatMoney(ventaUsd, '$')}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-[#D2D7E0] tabular-nums whitespace-nowrap">
                      {formatMoney(ventaBs, 'Bs.')}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                        row.existenciaNum <= 3 ? 'text-amber-400' : 'text-[#98A1B0]'
                      }`}
                    >
                      {row.existencia}
                    </td>
                  </tr>
                );
              })}

              {pageItems.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-[#8E97A6] text-[13.5px]">
                    No hay repuestos que coincidan con tu búsqueda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-[#282C35] flex items-center justify-between text-[12.5px] text-[#98A1B0]">
          <span className="tabular-nums">
            Página {safePage} de {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg bg-[#1B1E24] border border-[#2C313C] disabled:opacity-40 hover:bg-[#22262E]"
              aria-label="Página anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg bg-[#1B1E24] border border-[#2C313C] disabled:opacity-40 hover:bg-[#22262E]"
              aria-label="Página siguiente"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Item Detail Slide-Over Drawer */}
      {detailItem && (() => {
        const photos = photosByCodigo.get(detailItem.codigo.trim().toUpperCase()) ?? [];
        const ventaUsd = calcSalePrice(detailItem.precio_1_dolares, settings.factorVenta);
        const ventaBs = calcSalePrice(detailItem.precio_2_bolivares, settings.factorVenta);
        const brandItems = activeSnapshot.items.filter((i) => i.marca === detailItem.marca);
        const brandIdx = brandItems.findIndex((i) => i.codigo === detailItem.codigo && i.itemNumber === detailItem.itemNumber);
        const idStr = padId(brandIdx >= 0 ? brandIdx + 1 : detailItem.itemNumber);
        const folderName = buildCarpetaUnificada(idStr, detailItem.marca, detailItem.item);
        const copyText = buildMarketplaceCopy(
          {
            item: detailItem.item,
            marca: detailItem.marca,
            codigo: detailItem.codigo,
            precio_usd_venta: ventaUsd,
            precio_bs_venta: ventaBs,
            carpeta_unificada: folderName,
          },
          settings
        );

        return (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div
              className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
              onClick={() => setDetailItem(null)}
              aria-hidden="true"
            />
            <aside className="relative z-10 w-full max-w-md bg-[#16181D] border-l border-[#282C35] h-full overflow-y-auto p-6 space-y-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-[12px] font-mono text-[#33C6F4]">{detailItem.marca} · {detailItem.codigo}</div>
                  <h2 className="font-display text-[19px] font-bold text-[#F4F6F9] mt-1 leading-snug">
                    {detailItem.item}
                  </h2>
                  {detailItem.subcategoria && (
                    <div className="text-[12.5px] text-[#8E97A6] mt-0.5">{detailItem.subcategoria}</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  className="p-1.5 rounded-lg text-[#8E97A6] hover:text-[#F4F6F9] hover:bg-[#22262E]"
                  aria-label="Cerrar detalle"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Dual Pricing */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-lg bg-[#111215] border border-[#282C35]">
                  <div className="text-[11px] uppercase tracking-wider text-[#7D8798]">Costo P1 ($)</div>
                  <div className="font-mono text-[18px] font-semibold text-[#D2D7E0] mt-1 tabular-nums">
                    {formatMoney(detailItem.precio_1_dolares, '$')}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-[#111215] border border-[#282C35]">
                  <div className="text-[11px] uppercase tracking-wider text-[#7D8798]">Costo P2 (Bs)</div>
                  <div className="font-mono text-[18px] font-semibold text-[#D2D7E0] mt-1 tabular-nums">
                    {formatMoney(detailItem.precio_2_bolivares, 'Bs.')}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-[#1B1E24] border border-emerald-500/30">
                  <div className="text-[11px] uppercase tracking-wider text-emerald-400">
                    Venta $ (×{settings.factorVenta})
                  </div>
                  <div className="font-mono text-[20px] font-bold text-emerald-400 mt-1 tabular-nums">
                    {formatMoney(ventaUsd, '$')}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-[#1B1E24] border border-[#33C6F4]/30">
                  <div className="text-[11px] uppercase tracking-wider text-[#33C6F4]">
                    Venta Bs (×{settings.factorVenta})
                  </div>
                  <div className="font-mono text-[20px] font-bold text-[#F4F6F9] mt-1 tabular-nums">
                    {formatMoney(ventaBs, 'Bs.')}
                  </div>
                </div>
              </div>

              {/* Carpeta Unificada */}
              <div className="space-y-1.5">
                <div className="text-[12px] text-[#98A1B0] font-medium">Carpeta unificada</div>
                <div className="flex items-center gap-2 p-2.5 rounded-lg bg-[#111215] border border-[#282C35]">
                  <code className="text-[11.5px] font-mono text-[#D2D7E0] flex-1 break-all">
                    {folderName}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopy(folderName, 'folder', 'Nombre de carpeta')}
                    className="p-1.5 rounded text-[#8E97A6] hover:text-[#33C6F4] shrink-0"
                    aria-label="Copiar nombre de carpeta"
                  >
                    {copiedId === 'folder' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Photos if enriched */}
              {photos.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-[12px] text-[#98A1B0] font-medium">
                    Fotos detectadas de Mercado Libre ({photos.length})
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {photos.map((photo) => (
                      <a
                        key={photo.archivo}
                        href={photo.url_publicacion}
                        target="_blank"
                        rel="noreferrer"
                        className="group relative aspect-square rounded-lg overflow-hidden bg-[#111215] border border-[#282C35]"
                      >
                        <img
                          src={photo.url_hd}
                          alt={photo.titulo_origen}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <span className="absolute bottom-1 right-1 p-1 rounded bg-black/70 text-white">
                          <ExternalLink className="w-3 h-3" />
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Copy for ML / FB */}
              <div className="space-y-2">
                <div className="text-[12px] text-[#98A1B0] font-medium">Texto para publicar (ML / FB)</div>
                <pre className="p-3 rounded-lg bg-[#111215] border border-[#282C35] text-[12px] font-mono text-[#D2D7E0] whitespace-pre-wrap leading-relaxed">
                  {copyText}
                </pre>
                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopy(copyText, 'copy', 'Texto de publicación')}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
                  >
                    {copiedId === 'copy' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    <span>Copiar texto</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sendItemsToQueue([detailItem], activeSnapshot.fecha_catalogo, settings.factorVenta);
                      notify(`${detailItem.codigo} enviado a Por publicar`, 'success');
                      setDetailItem(null);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
                  >
                    <FolderPlus className="w-4 h-4" />
                    <span>Por publicar</span>
                  </button>
                </div>
              </div>
            </aside>
          </div>
        );
      })()}
    </div>
  );
};
