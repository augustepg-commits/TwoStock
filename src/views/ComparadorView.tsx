import React, { useMemo, useState } from 'react';
import {
  FileUp,
  FileJson2,
  FileCode2,
  FolderPlus,
  Search,
  ArrowUpRight,
  ArrowDownRight,
  Sparkles,
  Trash2,
  GitCompareArrows,
  Download,
  AlertTriangle,
  Terminal,
  RefreshCw,
} from 'lucide-react';
import type { CatalogItem, DiffStatus, NavSection } from '../types/catalog';
import { useCatalog } from '../context/CatalogContext';
import {
  buildExportFilename,
  buildExportJson,
  buildPythonFilename,
  buildPythonScript,
  buildScraperFilename,
  buildScraperScript,
  buildUnavailableReportText,
  compareCatalogs,
  downloadTextFile,
  formatMoney,
  formatPct,
  formatSignedDelta,
} from '../utils/catalogUtils';

interface ComparadorViewProps {
  onNavigate: (section: NavSection) => void;
}

const STATUS_META: Record<DiffStatus, { label: string; color: string }> = {
  nuevo: { label: 'Nuevo', color: 'text-[#33C6F4]' },
  reingreso: { label: 'Volvió', color: 'text-emerald-400' },
  subio: { label: 'Subió', color: 'text-amber-400' },
  bajo: { label: 'Bajó', color: 'text-emerald-400' },
  cambio_mixto: { label: 'Mixto', color: 'text-[#7C6AEF]' },
  cambio_stock: { label: 'Stock', color: 'text-[#98A1B0]' },
  agotado: { label: 'Agotado (0)', color: 'text-red-400' },
  eliminado: { label: 'Eliminado', color: 'text-red-400' },
  sin_cambios: { label: 'Igual', color: 'text-[#6C7585]' },
};

type FilterTab =
  | 'cambios'
  | 'para_publicar'
  | 'nuevo'
  | 'reingreso'
  | 'precios'
  | 'cambio_stock'
  | 'no_disponibles'
  | 'todos';

export const ComparadorView: React.FC<ComparadorViewProps> = ({ onNavigate }) => {
  const {
    snapshots,
    activeSnapshot,
    previousSnapshot,
    settings,
    photosByCodigo,
    sendItemsToQueue,
    notify,
  } = useCatalog();

  const [baseId, setBaseId] = useState<string>(previousSnapshot?.id ?? snapshots[0]?.id ?? '');
  const [nextId, setNextId] = useState<string>(activeSnapshot?.id ?? snapshots[0]?.id ?? '');
  const [tab, setTab] = useState<FilterTab>('cambios');
  const [brandFilter, setBrandFilter] = useState('TODAS');
  const [search, setSearch] = useState('');

  const baseSnap = snapshots.find((s) => s.id === baseId) ?? previousSnapshot ?? snapshots[0];
  const nextSnap = snapshots.find((s) => s.id === nextId) ?? activeSnapshot ?? snapshots[0];

  const diff = useMemo(() => {
    if (!baseSnap || !nextSnap || baseSnap.id === nextSnap.id) return null;
    return compareCatalogs(baseSnap, nextSnap);
  }, [baseSnap, nextSnap]);

  const allBrands = useMemo(() => {
    if (!diff) return [];
    return [...new Set(diff.entries.map((e) => e.marca))].sort();
  }, [diff]);

  const filteredEntries = useMemo(() => {
    if (!diff) return [];
    const q = search.trim().toLowerCase();
    return diff.entries.filter((e) => {
      if (brandFilter !== 'TODAS' && e.marca !== brandFilter) return false;
      if (tab === 'cambios' && e.status === 'sin_cambios') return false;
      if (tab === 'para_publicar' && e.status !== 'nuevo' && e.status !== 'reingreso') return false;
      if (tab === 'nuevo' && e.status !== 'nuevo') return false;
      if (tab === 'reingreso' && e.status !== 'reingreso') return false;
      if (tab === 'precios' && !['subio', 'bajo', 'cambio_mixto'].includes(e.status)) return false;
      if (tab === 'cambio_stock' && e.status !== 'cambio_stock') return false;
      if (tab === 'no_disponibles' && e.status !== 'eliminado' && e.status !== 'agotado') return false;
      if (!q) return true;
      return (
        e.codigo.toLowerCase().includes(q) ||
        e.item.toLowerCase().includes(q) ||
        e.marca.toLowerCase().includes(q)
      );
    });
  }, [diff, tab, brandFilter, search]);

  const unavailableEntries = useMemo(() => {
    if (!diff) return [];
    return diff.entries.filter(
      (e) =>
        (e.status === 'eliminado' || e.status === 'agotado') &&
        (brandFilter === 'TODAS' || e.marca === brandFilter)
    );
  }, [diff, brandFilter]);

  const actionableItems: CatalogItem[] = useMemo(() => {
    return filteredEntries
      .filter((e) => e.next && e.status !== 'eliminado' && e.status !== 'agotado')
      .map((e) => e.next as CatalogItem);
  }, [filteredEntries]);

  const handleExportChangesJson = () => {
    if (!nextSnap || actionableItems.length === 0) {
      notify('No hay productos disponibles filtrados para exportar.', 'warning');
      return;
    }
    const marcaLabel = brandFilter === 'TODAS' ? 'CAMBIOS' : brandFilter;
    const json = buildExportJson(actionableItems, {
      fecha_catalogo: nextSnap.fecha_catalogo,
      factor_venta: settings.factorVenta,
      marca: marcaLabel,
      photosByCodigo,
    });
    const filename = buildExportFilename(marcaLabel, brandFilter === 'TODAS' ? '' : 'cambios');
    downloadTextFile(filename, JSON.stringify(json, null, 2));
    notify(`JSON de cambios descargado (${actionableItems.length} repuestos) — ${filename}`, 'success');
  };

  const handleExportChangesScript = async () => {
    if (!nextSnap || actionableItems.length === 0) {
      notify('No hay productos disponibles filtrados para generar el script.', 'warning');
      return;
    }
    const marcaLabel = brandFilter === 'TODAS' ? 'CAMBIOS' : brandFilter;
    const script = buildScraperScript(actionableItems, {
      fecha_catalogo: nextSnap.fecha_catalogo,
      factor_venta: settings.factorVenta,
      marca: marcaLabel,
      fotos_por_item: 3,
    });
    const filename = buildScraperFilename(marcaLabel, brandFilter === 'TODAS' ? '' : 'cambios');
    downloadTextFile(filename, script, 'text/javascript;charset=utf-8');
    try {
      await navigator.clipboard.writeText(script);
      notify(`Script JS descargado y copiado (${actionableItems.length} repuestos) — ${filename}`, 'success');
    } catch {
      notify(`Script JS descargado (${actionableItems.length} repuestos) — ${filename}`, 'success');
    }
  };

  const handleExportChangesPython = () => {
    if (!nextSnap || actionableItems.length === 0) {
      notify('No hay productos disponibles filtrados para el Paso 4.', 'warning');
      return;
    }
    const marcaLabel = brandFilter === 'TODAS' ? 'CAMBIOS' : brandFilter;
    const json = buildExportJson(actionableItems, {
      fecha_catalogo: nextSnap.fecha_catalogo,
      factor_venta: settings.factorVenta,
      marca: marcaLabel,
      photosByCodigo,
    });
    const pyFilename = buildPythonFilename(marcaLabel, brandFilter === 'TODAS' ? '' : 'cambios');
    const { pythonCode } = buildPythonScript(json, {
      fecha_catalogo: nextSnap.fecha_catalogo,
      factor_venta: settings.factorVenta,
      marca: marcaLabel,
      carpeta_destino: settings.carpetaDestinoNombre,
      nota_publicacion: settings.notaPublicacion,
      filename: pyFilename,
    });
    downloadTextFile(pyFilename, pythonCode, 'text/x-python;charset=utf-8');
    notify(`Script Paso 4 descargado (${actionableItems.length} repuestos) — ${pyFilename}`, 'success');
  };

  const handleDownloadUnavailable = () => {
    if (!baseSnap || !nextSnap || unavailableEntries.length === 0) {
      notify('No hay productos eliminados ni agotados para desactivar.', 'info');
      return;
    }
    const report = buildUnavailableReportText(
      unavailableEntries,
      baseSnap.fecha_catalogo,
      nextSnap.fecha_catalogo
    );
    const label = brandFilter === 'TODAS' ? 'CAMBIOS' : brandFilter.replace(/[^A-Z0-9]+/gi, '_');
    const filename = `paso2_no_disponibles_${label}.txt`;
    downloadTextFile(filename, report, 'text/plain;charset=utf-8');
    notify(`Lista para quitar disponibilidad descargada (${unavailableEntries.length})`, 'success');
  };

  const handleQueueChanges = () => {
    if (!nextSnap || actionableItems.length === 0) {
      notify('No hay productos disponibles para enviar.', 'warning');
      return;
    }
    const count = sendItemsToQueue(actionableItems, nextSnap.fecha_catalogo, settings.factorVenta);
    notify(`${count} repuestos disponibles enviados a "Por publicar"`, 'success');
  };

  if (snapshots.length < 2) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F4F6F9]">
            Comparador de listas
          </h1>
          <p className="text-[13.5px] text-[#98A1B0] mt-1">
            Compara dos listas PDF para detectar al instante productos nuevos, subidas, bajadas y faltantes.
          </p>
        </div>

        <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-10 sm:p-14 text-center max-w-2xl mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-[#1B1E24] border border-[#2C313C] flex items-center justify-center mx-auto">
            <GitCompareArrows className="w-7 h-7 text-[#33C6F4]" />
          </div>
          <h2 className="font-display text-[20px] font-semibold text-[#F4F6F9] mt-4">
            Carga tu próxima lista para comparar
          </h2>
          <p className="text-[13.5px] text-[#8E97A6] mt-2 max-w-md mx-auto leading-relaxed">
            Actualmente tienes guardada 1 lista (<span className="font-mono text-[#F4F6F9]">{snapshots[0]?.fecha_catalogo}</span> con {snapshots[0]?.totalItems} repuestos). Cuando recibas la lista de la próxima semana, súbela aquí para ver automáticamente todos los cambios de precio y productos nuevos.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('cargar_pdf')}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-[13.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
          >
            <FileUp className="w-4 h-4 stroke-[2.2]" />
            <span>Cargar nueva lista PDF</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Selectors */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F4F6F9]">
            Comparador de listas
          </h1>
          <p className="text-[13.5px] text-[#98A1B0] mt-1">
            Diferencias de precio en $ y Bs, repuestos nuevos, cambios de stock y eliminados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex items-center gap-2 text-[12px] text-[#8E97A6]">
            <span>Base:</span>
            <select
              value={baseSnap.id}
              onChange={(e) => setBaseId(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#1B1E24] border border-[#2C313C] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
            >
              {snapshots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fecha_catalogo} ({s.totalItems})
                </option>
              ))}
            </select>
          </label>
          <span className="text-[#6C7585]">→</span>
          <label className="flex items-center gap-2 text-[12px] text-[#8E97A6]">
            <span>Nueva:</span>
            <select
              value={nextSnap.id}
              onChange={(e) => setNextId(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#1B1E24] border border-[#2C313C] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
            >
              {snapshots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fecha_catalogo} ({s.totalItems})
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {baseSnap.id === nextSnap.id ? (
        <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-8 text-center text-[#98A1B0] text-[13.5px]">
          Selecciona dos listas diferentes para calcular las diferencias.
        </div>
      ) : diff ? (
        <>
          {/* Diff KPIs (clickable shortcuts) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <button
              type="button"
              onClick={() => setTab('nuevo')}
              className={`text-left bg-[#16181D] border rounded-xl p-4 transition-colors ${
                tab === 'nuevo' ? 'border-[#33C6F4]' : 'border-[#282C35] hover:border-[#3A4150]'
              }`}
            >
              <div className="flex items-center gap-1.5 text-[11.5px] text-[#33C6F4]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Nuevos</span>
              </div>
              <div className="font-display text-[26px] font-bold text-[#F4F6F9] mt-1 tabular-nums">
                {diff.nuevos}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTab('reingreso')}
              className={`text-left bg-[#16181D] border rounded-xl p-4 transition-colors ${
                tab === 'reingreso' ? 'border-emerald-400' : 'border-[#282C35] hover:border-[#3A4150]'
              }`}
            >
              <div className="flex items-center gap-1.5 text-[11.5px] text-emerald-400">
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Volvieron (stock)</span>
              </div>
              <div className="font-display text-[26px] font-bold text-[#F4F6F9] mt-1 tabular-nums">
                {diff.reingresos}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTab('precios')}
              className={`text-left bg-[#16181D] border rounded-xl p-4 transition-colors ${
                tab === 'precios' ? 'border-amber-400' : 'border-[#282C35] hover:border-[#3A4150]'
              }`}
            >
              <div className="flex items-center gap-1.5 text-[11.5px] text-amber-400">
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Cambio precio</span>
              </div>
              <div className="font-display text-[26px] font-bold text-[#F4F6F9] mt-1 tabular-nums">
                {diff.subieron + diff.bajaron + diff.cambioMixto}
              </div>
              <div className="text-[11px] text-[#8E97A6] tabular-nums flex items-center gap-2 mt-0.5">
                <span className="text-amber-400/90">+{diff.subieron}</span>
                <span className="text-emerald-400/90 inline-flex items-center">
                  <ArrowDownRight className="w-3 h-3" />
                  {diff.bajaron}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTab('cambio_stock')}
              className={`text-left bg-[#16181D] border rounded-xl p-4 transition-colors ${
                tab === 'cambio_stock' ? 'border-[#33C6F4]' : 'border-[#282C35] hover:border-[#3A4150]'
              }`}
            >
              <div className="text-[11.5px] text-[#98A1B0]">Cambio stock</div>
              <div className="font-display text-[26px] font-bold text-[#F4F6F9] mt-1 tabular-nums">
                {diff.cambioStock}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTab('no_disponibles')}
              className={`text-left bg-[#16181D] border rounded-xl p-4 transition-colors ${
                tab === 'no_disponibles'
                  ? 'border-red-400 bg-red-500/5'
                  : diff.eliminados + diff.agotados > 0
                  ? 'border-red-500/35 hover:border-red-400'
                  : 'border-[#282C35] hover:border-[#3A4150]'
              }`}
            >
              <div className="flex items-center gap-1.5 text-[11.5px] text-red-400">
                <Trash2 className="w-3.5 h-3.5" />
                <span>No disponibles</span>
              </div>
              <div className="font-display text-[26px] font-bold text-[#F4F6F9] mt-1 tabular-nums">
                {diff.eliminados + diff.agotados}
              </div>
              {(diff.eliminados > 0 || diff.agotados > 0) && (
                <div className="text-[11px] text-red-300/80 tabular-nums mt-0.5">
                  {diff.eliminados} elim. · {diff.agotados} en 0
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTab('todos')}
              className={`text-left bg-[#16181D] border rounded-xl p-4 transition-colors ${
                tab === 'todos' ? 'border-[#33C6F4]' : 'border-[#282C35] hover:border-[#3A4150]'
              }`}
            >
              <div className="text-[11.5px] text-[#7D8798]">Sin cambios</div>
              <div className="font-display text-[26px] font-bold text-[#98A1B0] mt-1 tabular-nums">
                {diff.sinCambios}
              </div>
            </button>
          </div>

          {/* Unavailable alert strip */}
          {unavailableEntries.length > 0 && (
            <div className="bg-red-500/10 border border-red-500/35 rounded-xl px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-[13px] text-red-100">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>
                  Hay <strong className="text-white">{unavailableEntries.length}</strong> productos que{' '}
                  <strong>ya no están disponibles</strong> ({unavailableEntries.filter((e) => e.status === 'eliminado').length} salieron de la lista y{' '}
                  {unavailableEntries.filter((e) => e.status === 'agotado').length} pasaron a stock 0). Quítales la disponibilidad en tus publicaciones; nunca se incluyen en los scripts de publicación.
                </span>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setTab('no_disponibles')}
                  className="px-3 py-1.5 rounded-lg text-[12px] font-medium text-red-200 bg-[#1B1E24] border border-red-500/40 hover:bg-red-500/15"
                >
                  Ver lista
                </button>
                <button
                  type="button"
                  onClick={handleDownloadUnavailable}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold text-white bg-red-500/80 hover:bg-red-500"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Lista para desactivar (.txt)</span>
                </button>
              </div>
            </div>
          )}

          {/* Controls */}
          <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-4 space-y-3">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {([
                  ['cambios', 'Todos los cambios'],
                  ['para_publicar', `Para publicar (${diff.nuevos + diff.reingresos})`],
                  ['precios', `Precios (${diff.subieron + diff.bajaron + diff.cambioMixto})`],
                  ['cambio_stock', `Stock (${diff.cambioStock})`],
                  ['no_disponibles', `No disponibles (${diff.eliminados + diff.agotados})`],
                  ['todos', 'Todo'],
                ] as [FilterTab, string][]).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-colors ${
                      tab === id
                        ? id === 'no_disponibles'
                          ? 'bg-red-500/15 border-red-400 text-red-200'
                          : 'bg-[#22262E] border-[#33C6F4] text-[#F4F6F9]'
                        : 'bg-[#111215] border-[#282C35] text-[#98A1B0] hover:text-[#F4F6F9]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleQueueChanges}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#0B0D11] brand-gradient-bg hover:opacity-90"
                >
                  <FolderPlus className="w-3.5 h-3.5 stroke-[2.3]" />
                  <span>A Por publicar ({actionableItems.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportChangesScript()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-[#33C6F4]" />
                  <span>Paso 3: JS cambios</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportChangesJson}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
                >
                  <FileJson2 className="w-3.5 h-3.5 text-[#33C6F4]" />
                  <span>JSON cambios</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportChangesPython}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
                >
                  <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Paso 4: .py cambios</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-[#232730]">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[#6C7585] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por código o descripción..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[13px] text-[#F4F6F9] placeholder:text-[#6C7585] focus:outline-none focus:border-[#33C6F4]"
                />
              </div>
              <select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
              >
                <option value="TODAS">Todas las marcas</option>
                {allBrands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Diff Table */}
          <div className="bg-[#16181D] border border-[#282C35] rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-[560px]">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-[#1B1E24] z-10">
                  <tr className="border-b border-[#282C35] text-[11px] uppercase tracking-wider text-[#8E97A6]">
                    <th className="py-3 px-4 font-medium">Estado</th>
                    <th className="py-3 px-3 font-medium">Código / Marca</th>
                    <th className="py-3 px-3 font-medium">Producto</th>
                    <th className="py-3 px-3 font-medium text-right">Precio 1 ($)</th>
                    <th className="py-3 px-3 font-medium text-right">Var. $</th>
                    <th className="py-3 px-3 font-medium text-right">Precio 2 (Bs)</th>
                    <th className="py-3 px-4 font-medium text-right">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#232730] text-[12.5px]">
                  {filteredEntries.slice(0, 200).map((e) => {
                    const meta = STATUS_META[e.status];
                    return (
                      <tr key={e.key} className="hover:bg-[#1B1E24]/70">
                        <td className={`py-3 px-4 font-semibold whitespace-nowrap ${meta.color}`}>
                          {meta.label}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-mono text-[#D2D7E0]">{e.codigo}</div>
                          <div className="text-[11px] text-[#33C6F4]">{e.marca}</div>
                        </td>
                        <td className="py-3 px-3 text-[#F4F6F9] min-w-[240px]">
                          {e.item}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {e.prev && e.next && Math.abs(e.diffP1) >= 0.005 ? (
                            <div>
                              <span className="text-[#6C7585] line-through mr-1.5">
                                {formatMoney(e.prev.precio_1_dolares, '$')}
                              </span>
                              <span className="text-[#F4F6F9] font-semibold">
                                {formatMoney(e.next.precio_1_dolares, '$')}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[#D2D7E0]">
                              {formatMoney((e.next ?? e.prev)?.precio_1_dolares ?? 0, '$')}
                            </span>
                          )}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                            e.diffP1 > 0
                              ? 'text-amber-400'
                              : e.diffP1 < 0
                              ? 'text-emerald-400'
                              : 'text-[#6C7585]'
                          }`}
                        >
                          {e.status === 'nuevo' || e.status === 'eliminado' ? (
                            '—'
                          ) : (
                            <span>
                              {formatSignedDelta(e.diffP1, '$')}{' '}
                              <span className="text-[11px] opacity-80">({formatPct(e.pctP1)})</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {e.prev && e.next && Math.abs(e.diffP2) >= 0.005 ? (
                            <div>
                              <span className="text-[#6C7585] line-through mr-1.5">
                                {formatMoney(e.prev.precio_2_bolivares, 'Bs.')}
                              </span>
                              <span className="text-[#F4F6F9]">
                                {formatMoney(e.next.precio_2_bolivares, 'Bs.')}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[#98A1B0]">
                              {formatMoney((e.next ?? e.prev)?.precio_2_bolivares ?? 0, 'Bs.')}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-[#98A1B0]">
                          {e.stockChanged && e.prev && e.next
                            ? `${e.prev.existencia} → ${e.next.existencia}`
                            : (e.next ?? e.prev)?.existencia}
                        </td>
                      </tr>
                    );
                  })}

                  {filteredEntries.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-[#8E97A6]">
                        No hay diferencias en esta categoría.
                      </td>
                    </tr>
                  )}
                  {filteredEntries.length > 200 && (
                    <tr>
                      <td colSpan={7} className="py-3 px-4 text-center text-[12px] text-[#8E97A6] bg-[#111215]">
                        Mostrando las primeras 200 de {filteredEntries.length} filas. Usa los filtros o exportaciones para procesar todas.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};
