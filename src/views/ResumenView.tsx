import React, { useMemo, useRef, useState } from 'react';
import {
  FileUp,
  GitCompareArrows,
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock3,
  Upload,
  Search,
  ChevronRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from 'recharts';
import type { ExportOutputTab, LastPublishedMarker, NavSection } from '../types/catalog';
import { useCatalog } from '../context/CatalogContext';
import { LiveSyncPanel } from '../components/LiveSyncPanel';
import { buildBrandStats, compareCatalogs, formatDateTimeEs } from '../utils/catalogUtils';

interface ResumenViewProps {
  onNavigate: (section: NavSection) => void;
  onSelectBrandInCatalog: (marca: string) => void;
  onOpenExportTab: (tab: ExportOutputTab) => void;
  onOpenWizardStep: (step: number) => void;
}

type ProgressFilter = 'todas' | 'pendientes' | 'en_progreso' | 'publicadas';

export const ResumenView: React.FC<ResumenViewProps> = ({
  onNavigate,
  onSelectBrandInCatalog,
  onOpenWizardStep,
}) => {
  const {
    activeSnapshot,
    previousSnapshot,
    snapshots,
    publishQueue,
    settings,
    setActiveSnapshotId,
    publishedCodes,
    lastPublished,
    setBrandPublished,
    importPublishedCodes,
    notify,
  } = useCatalog();

  const [progressFilter, setProgressFilter] = useState<ProgressFilter>('todas');
  const [brandSearch, setBrandSearch] = useState('');
  const logInputRef = useRef<HTMLInputElement>(null);

  const brandStats = useMemo(() => buildBrandStats(activeSnapshot.items), [activeSnapshot.items]);

  const brandProgress = useMemo(() => {
    const grouped = new Map<string, { total: number; done: number; firstPending: string | null }>();
    for (const it of activeSnapshot.items) {
      const cur = grouped.get(it.marca) ?? { total: 0, done: 0, firstPending: null };
      cur.total += 1;
      const isDone = publishedCodes.has(it.codigo.trim().toUpperCase());
      if (isDone) {
        cur.done += 1;
      } else if (!cur.firstPending) {
        cur.firstPending = it.item;
      }
      grouped.set(it.marca, cur);
    }
    return brandStats.map((b) => {
      const g = grouped.get(b.marca) ?? { total: b.count, done: 0, firstPending: null };
      const pct = g.total > 0 ? Math.round((g.done / g.total) * 100) : 0;
      const status: 'publicada' | 'en_progreso' | 'pendiente' =
        g.total > 0 && g.done >= g.total
          ? 'publicada'
          : g.done > 0
            ? 'en_progreso'
            : 'pendiente';
      return {
        marca: b.marca,
        avgP1: b.avgP1,
        total: g.total,
        done: g.done,
        pending: Math.max(0, g.total - g.done),
        pct,
        status,
        firstPending: g.firstPending,
      };
    });
  }, [activeSnapshot.items, brandStats, publishedCodes]);

  const publishedBrands = useMemo(
    () => brandProgress.filter((b) => b.status === 'publicada'),
    [brandProgress]
  );
  const inProgressBrands = useMemo(
    () => brandProgress.filter((b) => b.status === 'en_progreso'),
    [brandProgress]
  );
  const pendingBrands = useMemo(
    () => brandProgress.filter((b) => b.status === 'pendiente'),
    [brandProgress]
  );

  const totalPublishedItems = useMemo(
    () => brandProgress.reduce((acc, b) => acc + b.done, 0),
    [brandProgress]
  );
  const totalPct =
    activeSnapshot.totalItems > 0
      ? Math.round((totalPublishedItems / activeSnapshot.totalItems) * 100)
      : 0;

  // Suggest next brand to work on (in-progress first, then first pending)
  const suggestedBrand = inProgressBrands[0] ?? pendingBrands[0] ?? null;

  const visibleBrands = useMemo(() => {
    const q = brandSearch.trim().toLowerCase();
    const base =
      progressFilter === 'publicadas'
        ? publishedBrands
        : progressFilter === 'en_progreso'
          ? inProgressBrands
          : progressFilter === 'pendientes'
            ? pendingBrands
            : [...publishedBrands, ...inProgressBrands, ...pendingBrands];
    if (!q) return base;
    return base.filter((b) => b.marca.toLowerCase().includes(q));
  }, [progressFilter, publishedBrands, inProgressBrands, pendingBrands, brandSearch]);

  const chartData = useMemo(
    () =>
      brandProgress.slice(0, 12).map((b) => ({
        marca: b.marca,
        total: b.total,
        done: b.done,
        status: b.status,
      })),
    [brandProgress]
  );

  const diffSummary = useMemo(() => {
    if (!previousSnapshot) return null;
    return compareCatalogs(previousSnapshot, activeSnapshot);
  }, [previousSnapshot, activeSnapshot]);

  const pendingQueue = publishQueue.filter((q) => q.estado === 'por_publicar').length;
  const totalChanges = diffSummary
    ? diffSummary.nuevos +
      diffSummary.reingresos +
      diffSummary.subieron +
      diffSummary.bajaron +
      diffSummary.cambioMixto +
      diffSummary.cambioStock +
      diffSummary.agotados +
      diffSummary.eliminados
    : 0;

  const handleToggleBrand = (marca: string, currentlyPublished: boolean) => {
    const count = setBrandPublished(marca, !currentlyPublished);
    if (!currentlyPublished) {
      notify(`${marca} marcada como publicada (${count} repuestos)`, 'success');
    } else {
      notify(`${marca} volvió a pendientes`, 'info');
    }
  };

  const handleImportLogFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text) as Record<
        string,
        { estado?: string; codigo?: string; marca?: string; titulo?: string; fecha?: string }
      >;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        notify('El archivo no tiene el formato de publicados_fb.json.', 'warning');
        return;
      }
      const codes: string[] = [];
      let newest: LastPublishedMarker | null = null;
      for (const entry of Object.values(data)) {
        if (entry && entry.estado === 'publicado' && entry.codigo) {
          codes.push(String(entry.codigo));
          if (!newest || (entry.fecha && entry.fecha > newest.fecha)) {
            newest = {
              codigo: String(entry.codigo),
              marca: String(entry.marca || ''),
              item: String(entry.titulo || entry.codigo),
              fecha: String(entry.fecha || new Date().toISOString()),
            };
          }
        }
      }
      if (codes.length === 0) {
        notify('No se encontraron registros con estado "publicado" en ese archivo.', 'warning');
        return;
      }
      const imported = importPublishedCodes(codes, newest);
      notify(`Se sincronizaron ${imported} publicaciones desde ${file.name}`, 'success');
    } catch {
      notify('No se pudo leer publicados_fb.json. Verifica que sea JSON válido.', 'error');
    }
  };

  const chartHeight = Math.max(240, chartData.length * 34);

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-[26px] sm:text-[28px] font-bold tracking-tight text-[#F4F6F9] leading-tight">
            Panel de control
          </h1>
          <p className="text-[13.5px] text-[#9BA5B5]">
            Lista activa {activeSnapshot.fecha_catalogo}
            <span className="mx-2 text-[#454D5E]" aria-hidden="true">·</span>
            {activeSnapshot.proveedor}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('comparador')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-medium text-[#E5E9F0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] hover:text-[#F4F6F9] transition-colors whitespace-nowrap shrink-0"
          >
            <GitCompareArrows className="w-4 h-4 text-[#33C6F4]" />
            <span>Comparar listas</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenWizardStep(1)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
          >
            <FileUp className="w-4 h-4 stroke-[2.2]" />
            <span>Iniciar paso a paso</span>
          </button>
        </div>
      </div>

      {/* Focus Progress Bar: Where you left off + Single clear next action */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-[12.5px] font-medium text-[#9BA5B5]">
              Avance de publicación en Facebook Marketplace
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-display text-[22px] font-bold text-[#F4F6F9] tabular-nums">
                {publishedBrands.length} de {brandProgress.length} marcas listas
              </span>
              <span className="font-mono text-[13px] text-[#33C6F4] tabular-nums">
                {totalPublishedItems}/{activeSnapshot.totalItems} repuestos ({totalPct}%)
              </span>
            </div>
            {lastPublished ? (
              <p className="text-[12.5px] text-[#9BA5B5] truncate max-w-2xl">
                Último marcado:{' '}
                <button
                  type="button"
                  onClick={() => onSelectBrandInCatalog(lastPublished.marca)}
                  className="text-[#F4F6F9] font-medium hover:text-[#33C6F4] transition-colors underline decoration-[#363C48] underline-offset-2"
                >
                  {lastPublished.marca} · {lastPublished.item}
                </button>
              </p>
            ) : (
              <p className="text-[12.5px] text-[#9BA5B5]">
                Marca las marcas que ya subiste (por ejemplo Toyota) para llevar tu control diario.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <input
              ref={logInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportLogFile(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => logInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]/50 hover:text-[#F4F6F9] transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#33C6F4]" />
              <span>Subir log FB</span>
            </button>
            {suggestedBrand && (
              <button
                type="button"
                onClick={() => onSelectBrandInCatalog(suggestedBrand.marca)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[12.5px] font-semibold text-[#F4F6F9] bg-[#22262E] border border-[#33C6F4]/45 hover:border-[#33C6F4] transition-colors whitespace-nowrap"
              >
                <span>
                  {suggestedBrand.status === 'en_progreso'
                    ? `Continuar ${suggestedBrand.marca}`
                    : `Siguiente: ${suggestedBrand.marca}`}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#33C6F4]" />
              </button>
            )}
          </div>
        </div>

        <div className="h-2 rounded-full bg-[#111215] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#33C6F4] via-[#3E82F7] to-emerald-400 transition-transform duration-300 origin-left"
            style={{ transform: `scaleX(${Math.min(1, Math.max(0, totalPct / 100))})` }}
          />
        </div>

        <div className="pt-3 border-t border-[#232730]">
          <LiveSyncPanel compact />
        </div>
      </section>

      {/* Clean KPI Strip (single elevation, hairline vertical dividers on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#16181D] border border-[#282C35] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#282C35]">
        <div className="p-5">
          <div className="text-[12.5px] text-[#9BA5B5]">Repuestos en lista</div>
          <div className="mt-1.5 font-display text-[28px] font-bold tracking-tight text-[#F4F6F9] tabular-nums leading-none">
            {activeSnapshot.totalItems.toLocaleString('es-VE')}
          </div>
          <div className="mt-2 text-[12px] text-[#8E97A6] tabular-nums">
            {activeSnapshot.marcas.length} marcas activas
          </div>
        </div>

        <div className="p-5">
          <div className="text-[12.5px] text-[#9BA5B5]">Pendientes por subir</div>
          <div className="mt-1.5 font-display text-[28px] font-bold tracking-tight text-[#F4F6F9] tabular-nums leading-none">
            {(activeSnapshot.totalItems - totalPublishedItems).toLocaleString('es-VE')}
          </div>
          <div className="mt-2 text-[12px] text-[#8E97A6] tabular-nums">
            {pendingBrands.length + inProgressBrands.length} marcas restantes
          </div>
        </div>

        <div className="p-5">
          <div className="text-[12.5px] text-[#9BA5B5]">Margen de venta</div>
          <div className="mt-1.5 font-display text-[28px] font-bold tracking-tight text-[#33C6F4] tabular-nums leading-none">
            ×{settings.factorVenta.toFixed(2)}
          </div>
          <div className="mt-2 text-[12px] text-[#8E97A6] tabular-nums">
            +{Math.round((settings.factorVenta - 1) * 100)}% sobre costo
          </div>
        </div>

        <div className="p-5">
          <div className="text-[12.5px] text-[#9BA5B5]">
            {diffSummary ? 'Cambios recientes' : 'Cola preparada'}
          </div>
          <div className="mt-1.5 font-display text-[28px] font-bold tracking-tight text-[#F4F6F9] tabular-nums leading-none">
            {diffSummary ? totalChanges : pendingQueue}
          </div>
          <div className="mt-2 text-[12px] text-[#8E97A6] tabular-nums">
            {diffSummary
              ? `vs ${previousSnapshot?.fecha_catalogo}`
              : `${snapshots.length} ${snapshots.length === 1 ? 'lista guardada' : 'listas guardadas'}`}
          </div>
        </div>
      </div>

      {/* Main Split: Brand Checklist (primary) + Horizontal Distribution Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Primary Interactive Brand Progress Table */}
        <section className="lg:col-span-2 bg-[#16181D] border border-[#282C35] rounded-xl overflow-hidden">
          <div className="p-5 border-b border-[#282C35] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-[17px] font-semibold text-[#F4F6F9]">
                  Marcas y estado de publicación
                </h2>
                <p className="text-[12.5px] text-[#9BA5B5] mt-0.5">
                  Toca el círculo para marcar una marca completa, o abre sus productos para avanzar uno por uno.
                </p>
              </div>
              <div className="relative w-full sm:w-56 shrink-0">
                <Search className="w-3.5 h-3.5 text-[#8E97A6] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={brandSearch}
                  onChange={(e) => setBrandSearch(e.target.value)}
                  placeholder="Filtrar marca..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#111215] border border-[#282C35] text-[12.5px] text-[#F4F6F9] placeholder:text-[#7F899B] focus:outline-none focus:border-[#33C6F4]"
                />
              </div>
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#111215] rounded-lg border border-[#232730]">
              {(
                [
                  { id: 'todas', label: `Todas (${brandProgress.length})` },
                  { id: 'pendientes', label: `Pendientes (${pendingBrands.length})` },
                  { id: 'en_progreso', label: `En progreso (${inProgressBrands.length})` },
                  { id: 'publicadas', label: `Publicadas (${publishedBrands.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setProgressFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors whitespace-nowrap tabular-nums ${
                    progressFilter === tab.id
                      ? 'bg-[#22262E] text-[#F4F6F9]'
                      : 'text-[#9BA5B5] hover:text-[#F4F6F9]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[#232730] max-h-[480px] overflow-y-auto">
            {visibleBrands.length === 0 ? (
              <div className="py-12 px-6 text-center text-[13px] text-[#9BA5B5]">
                No hay marcas en esta vista. Prueba cambiar el filtro o la búsqueda.
              </div>
            ) : (
              visibleBrands.map((b) => {
                const isDone = b.status === 'publicada';
                const isPartial = b.status === 'en_progreso';
                return (
                  <div
                    key={b.marca}
                    className={`px-5 py-3.5 flex items-center gap-3.5 transition-colors duration-150 ${
                      isDone
                        ? 'bg-emerald-500/[0.04] hover:bg-emerald-500/[0.08]'
                        : 'hover:bg-[#1B1E24]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleBrand(b.marca, isDone)}
                      aria-label={
                        isDone
                          ? `Desmarcar ${b.marca} como publicada`
                          : `Marcar ${b.marca} como publicada`
                      }
                      title={isDone ? 'Marcar como pendiente' : 'Marcar marca completa'}
                      className="shrink-0 p-1 -m-1 rounded-full text-[#7F899B] hover:text-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33C6F4] transition-colors"
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      ) : isPartial ? (
                        <Clock3 className="w-5 h-5 text-amber-400" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectBrandInCatalog(b.marca)}
                      className="flex-1 min-w-0 text-left group"
                    >
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <span
                          className={`text-[14px] font-semibold truncate transition-colors ${
                            isDone
                              ? 'text-emerald-300'
                              : 'text-[#F4F6F9] group-hover:text-[#33C6F4]'
                          }`}
                        >
                          {b.marca}
                        </span>
                        <span className="text-[12px] text-[#8E97A6]">
                          {isDone
                            ? 'Publicada'
                            : isPartial
                              ? `En progreso · faltan ${b.pending}`
                              : `Pendiente · prom. $${b.avgP1.toFixed(2)}`}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-3 max-w-md">
                        <div className="flex-1 h-1.5 rounded-full bg-[#111215] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-transform duration-300 origin-left ${
                              isDone
                                ? 'bg-emerald-400'
                                : isPartial
                                  ? 'bg-amber-400'
                                  : 'bg-[#282C35]'
                            }`}
                            style={{ transform: `scaleX(${Math.max(0, b.pct / 100)})` }}
                          />
                        </div>
                        <span className="font-mono text-[11.5px] text-[#9BA5B5] tabular-nums shrink-0 w-14 text-right">
                          {b.done}/{b.total}
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectBrandInCatalog(b.marca)}
                      className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[12px] font-medium text-[#9BA5B5] hover:text-[#F4F6F9] hover:bg-[#22262E] transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Ver ítems</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Horizontal Bar Chart (readable brand names, color reflects publish status) */}
        <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 flex flex-col">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-[16px] font-semibold text-[#F4F6F9]">
                Repuestos por marca
              </h2>
              <p className="text-[12px] text-[#9BA5B5] mt-0.5">
                Verde: publicada · Ámbar: en avance · Azul: pendiente
              </p>
            </div>
          </div>

          <div className="w-full" style={{ height: chartHeight }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 4, right: 18, left: 4, bottom: 4 }}
              >
                <XAxis
                  type="number"
                  tick={{ fill: '#8E97A6', fontSize: 11 }}
                  axisLine={{ stroke: '#282C35' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="marca"
                  width={92}
                  tick={{ fill: '#D2D7E0', fontSize: 11.5 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(51, 198, 244, 0.08)' }}
                  contentStyle={{
                    backgroundColor: '#1B1E24',
                    borderColor: '#2F3440',
                    borderRadius: '8px',
                    fontSize: '12.5px',
                    color: '#F4F6F9',
                  }}
                  formatter={(value: unknown) => [`${Number(value)} repuestos`, 'Total']}
                />
                <Bar dataKey="total" radius={[0, 5, 5, 0]} maxBarSize={20}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.marca}
                      fill={
                        entry.status === 'publicada'
                          ? '#34D399'
                          : entry.status === 'en_progreso'
                            ? '#FBBF24'
                            : '#3E82F7'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('catalogo')}
            className="mt-4 w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-medium text-[#E5E9F0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] transition-colors"
          >
            <span>Abrir catálogo completo</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#33C6F4]" />
          </button>
        </section>
      </div>

      {/* Compact 5-Step Flow Strip */}
      <section className="space-y-3">
        <h2 className="font-display text-[15px] font-semibold text-[#F4F6F9]">
          Flujo rápido de trabajo
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 bg-[#16181D] border border-[#282C35] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#282C35]">
          {[
            { step: '1', title: 'Cargar PDF', desc: 'Lista nueva del proveedor', onClick: () => onOpenWizardStep(1) },
            { step: '2', title: 'Revisar datos', desc: 'Cambios y precios', onClick: () => onOpenWizardStep(2) },
            { step: '3', title: 'Buscar fotos', desc: 'Script JS de Mercado Libre', onClick: () => onOpenWizardStep(3) },
            { step: '4', title: 'Crear carpetas', desc: 'Fotos + texto listo (.py)', onClick: () => onOpenWizardStep(4) },
            { step: '5', title: 'Publicar en FB', desc: 'Bot automático Marketplace', onClick: () => onOpenWizardStep(5) },
          ].map((item) => (
            <button
              key={item.step}
              type="button"
              onClick={item.onClick}
              className="p-4 text-left hover:bg-[#1B1E24] transition-colors duration-150 flex items-start gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#33C6F4]"
            >
              <span className="font-mono text-[12px] font-semibold text-[#33C6F4] tabular-nums shrink-0 mt-0.5">
                {item.step}.
              </span>
              <div className="min-w-0">
                <div className="font-display text-[13.5px] font-semibold text-[#F4F6F9] truncate">
                  {item.title}
                </div>
                <div className="text-[12px] text-[#9BA5B5] truncate mt-0.5">{item.desc}</div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Stored PDF Snapshots */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl overflow-hidden">
        <div className="p-5 border-b border-[#282C35]">
          <h2 className="font-display text-[16px] font-semibold text-[#F4F6F9]">
            Listas PDF guardadas
          </h2>
          <p className="text-[12.5px] text-[#9BA5B5] mt-0.5">
            Se conservan en este navegador para detectar repuestos nuevos, agotados o cambios de precio.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#1B1E24]/70">
              <tr className="border-b border-[#282C35] text-[12px] text-[#9BA5B5]">
                <th className="py-2.5 pl-5 pr-4 font-medium">Fecha</th>
                <th className="py-2.5 px-4 font-medium">Archivo</th>
                <th className="py-2.5 px-4 font-medium">Marcas</th>
                <th className="py-2.5 px-4 font-medium text-right">Repuestos</th>
                <th className="py-2.5 px-4 font-medium">Importado</th>
                <th className="py-2.5 pl-4 pr-5 font-medium text-right">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232730] text-[13px]">
              {snapshots.map((snap) => {
                const isActive = snap.id === activeSnapshot.id;
                return (
                  <tr key={snap.id} className="hover:bg-[#1B1E24]/70 transition-colors">
                    <td className="py-3 pl-5 pr-4 font-mono text-[#F4F6F9] tabular-nums whitespace-nowrap">
                      {snap.fecha_catalogo}
                    </td>
                    <td className="py-3 px-4 text-[#D2D7E0] max-w-[280px] truncate">
                      {snap.nombreArchivo}
                    </td>
                    <td className="py-3 px-4 text-[#9BA5B5] tabular-nums">{snap.marcas.length}</td>
                    <td className="py-3 px-4 text-right font-mono text-[#F4F6F9] tabular-nums">
                      {snap.totalItems}
                    </td>
                    <td className="py-3 px-4 text-[#9BA5B5] whitespace-nowrap">
                      {formatDateTimeEs(snap.importadoEn)}
                    </td>
                    <td className="py-3 pl-4 pr-5 text-right whitespace-nowrap">
                      {isActive ? (
                        <span className="text-[12px] font-medium text-[#33C6F4]">Activa</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setActiveSnapshotId(snap.id)}
                          className="text-[12.5px] font-medium text-[#D2D7E0] hover:text-[#33C6F4] transition-colors"
                        >
                          Usar lista
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
