import React, { useMemo, useRef, useState } from 'react';
import {
  FileUp,
  GitCompareArrows,
  FileJson2,
  FolderKanban,
  ArrowRight,
  Package,
  Tags,
  TrendingUp,
  Calendar,
  CheckCircle2,
  Circle,
  Clock3,
  Upload,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import type { ExportOutputTab, LastPublishedMarker, NavSection } from '../types/catalog';
import { useCatalog } from '../context/CatalogContext';
import { buildBrandStats, compareCatalogs, formatDateTimeEs } from '../utils/catalogUtils';

interface ResumenViewProps {
  onNavigate: (section: NavSection) => void;
  onSelectBrandInCatalog: (marca: string) => void;
  onOpenExportTab: (tab: ExportOutputTab) => void;
  onOpenWizardStep: (step: number) => void;
}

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

  const [progressFilter, setProgressFilter] = useState<'todas' | 'pendientes' | 'en_progreso' | 'publicadas'>('todas');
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

  const progressByBrand = useMemo(() => {
    const map = new Map<string, (typeof brandProgress)[number]>();
    for (const b of brandProgress) map.set(b.marca, b);
    return map;
  }, [brandProgress]);

  const filteredProgressBrands = useMemo(() => {
    if (progressFilter === 'publicadas') return publishedBrands;
    if (progressFilter === 'en_progreso') return inProgressBrands;
    if (progressFilter === 'pendientes') return pendingBrands;
    return [...inProgressBrands, ...pendingBrands];
  }, [progressFilter, publishedBrands, inProgressBrands, pendingBrands]);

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
      const data = JSON.parse(text) as Record<string, { estado?: string; codigo?: string; marca?: string; titulo?: string; fecha?: string }>;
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

  const diffSummary = useMemo(() => {
    if (!previousSnapshot) return null;
    return compareCatalogs(previousSnapshot, activeSnapshot);
  }, [previousSnapshot, activeSnapshot]);

  const pendingQueue = publishQueue.filter((q) => q.estado === 'por_publicar').length;
  const withPhotos = publishQueue.filter((q) => q.fotos.length > 0).length;
  const totalChanges = diffSummary
    ? diffSummary.nuevos + diffSummary.subieron + diffSummary.bajaron + diffSummary.cambioMixto
    : 0;

  return (
    <div className="space-y-6">
      {/* Header / Context */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F4F6F9] leading-tight">
            Panel de repuestos
          </h1>
          <p className="text-[13.5px] text-[#98A1B0] mt-1">
            Lista activa: <span className="text-[#F4F6F9] font-medium">{activeSnapshot.fecha_catalogo}</span>
            {' · '}
            {activeSnapshot.proveedor}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('comparador')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] hover:text-[#F4F6F9] transition-colors"
          >
            <GitCompareArrows className="w-4 h-4 text-[#33C6F4]" />
            <span>Comparar listas</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenWizardStep(1)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90 transition-opacity"
          >
            <FileUp className="w-4 h-4 stroke-[2.2]" />
            <span>Iniciar paso a paso</span>
          </button>
        </div>
      </div>

      {/* 5-Step Workflow */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { step: '1', title: 'Cargar PDF', desc: 'Sube la lista del proveedor', onClick: () => onOpenWizardStep(1) },
          { step: '2', title: 'Extraer datos', desc: `${activeSnapshot.totalItems} ítems · ${activeSnapshot.marcas.length} marcas`, onClick: () => onOpenWizardStep(2) },
          { step: '3', title: 'Script JS (ML)', desc: 'Saca 3 fotos en un JSON', onClick: () => onOpenWizardStep(3) },
          { step: '4', title: 'Python carpetas', desc: 'Ordena fotos, título y precio 1', onClick: () => onOpenWizardStep(4) },
          { step: '5', title: 'Publicar en FB', desc: 'Automatiza FB Marketplace', highlight: true, onClick: () => onOpenWizardStep(5) },
        ].map((item) => (
          <button
            key={item.step}
            type="button"
            onClick={item.onClick}
            className={`text-left rounded-xl p-4 transition-colors flex items-start gap-3 border ${
              item.highlight
                ? 'bg-[#171C24] border-[#33C6F4]/50 hover:border-[#33C6F4]'
                : 'bg-[#16181D] border-[#282C35] hover:border-[#33C6F4]/60'
            }`}
          >
            <span
              className={`font-mono text-[12px] font-semibold rounded-md w-7 h-7 flex items-center justify-center shrink-0 ${
                item.highlight
                  ? 'brand-gradient-bg text-[#0B0D11]'
                  : 'text-[#33C6F4] bg-[#111215] border border-[#282C35]'
              }`}
            >
              {item.step}
            </span>
            <div className="min-w-0">
              <div className="font-display text-[13.5px] font-semibold text-[#F4F6F9] truncate">
                {item.title}
              </div>
              <div className="text-[12px] text-[#8E97A6] truncate mt-0.5">{item.desc}</div>
            </div>
          </button>
        ))}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-5">
          <div className="flex items-center justify-between text-[#8E97A6] text-[12.5px]">
            <span>Repuestos en lista</span>
            <Package className="w-4 h-4 text-[#33C6F4]" />
          </div>
          <div className="mt-2.5 font-display text-[30px] font-bold tracking-tight text-[#F4F6F9] tabular-nums leading-none">
            {activeSnapshot.totalItems.toLocaleString('es-VE')}
          </div>
          <div className="mt-2 text-[12px] text-[#7D8798]">
            {activeSnapshot.marcas.length} marcas detectadas
          </div>
        </div>

        <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-5">
          <div className="flex items-center justify-between text-[#8E97A6] text-[12.5px]">
            <span>Factor de ganancia</span>
            <TrendingUp className="w-4 h-4 text-[#7C6AEF]" />
          </div>
          <div className="mt-2.5 font-display text-[30px] font-bold tracking-tight text-[#F4F6F9] tabular-nums leading-none">
            ×{settings.factorVenta.toFixed(2)}
          </div>
          <div className="mt-2 text-[12px] text-[#7D8798]">
            +{Math.round((settings.factorVenta - 1) * 100)}% sobre costo
          </div>
        </div>

        <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-5">
          <div className="flex items-center justify-between text-[#8E97A6] text-[12.5px]">
            <span>Por publicar</span>
            <FolderKanban className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2.5 font-display text-[30px] font-bold tracking-tight text-[#F4F6F9] tabular-nums leading-none">
            {pendingQueue}
          </div>
          <div className="mt-2 text-[12px] text-[#7D8798]">
            {withPhotos} con fotos de Mercado Libre
          </div>
        </div>

        <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-5">
          <div className="flex items-center justify-between text-[#8E97A6] text-[12.5px]">
            <span>Listas guardadas</span>
            <Tags className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2.5 font-display text-[30px] font-bold tracking-tight text-[#F4F6F9] tabular-nums leading-none">
            {snapshots.length}
          </div>
          <div className="mt-2 text-[12px] text-[#7D8798]">
            {diffSummary
              ? `${totalChanges} cambios vs ${previousSnapshot?.fecha_catalogo}`
              : 'Carga otra lista para comparar'}
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Bar Chart: SKUs by Brand */}
        <section className="lg:col-span-2 bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="font-display text-[16px] font-semibold text-[#F4F6F9]">
                Productos por marca
              </h2>
              <p className="text-[12.5px] text-[#8E97A6] mt-0.5">
                Distribución detectada en la lista del {activeSnapshot.fecha_catalogo}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('catalogo')}
              className="text-[12.5px] font-medium text-[#33C6F4] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Ver catálogo</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={brandStats} margin={{ top: 8, right: 8, left: -16, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#242831" vertical={false} />
                <XAxis
                  dataKey="marca"
                  tick={{ fill: '#8E97A6', fontSize: 11 }}
                  axisLine={{ stroke: '#282C35' }}
                  tickLine={false}
                  angle={-22}
                  textAnchor="end"
                  height={48}
                />
                <YAxis
                  tick={{ fill: '#8E97A6', fontSize: 11 }}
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
                  formatter={(value: unknown) => [`${Number(value)} repuestos`, 'Cantidad']}
                />
                <Bar dataKey="count" fill="#3E82F7" radius={[5, 5, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Quick Brand Export & Actions */}
        <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-[16px] font-semibold text-[#F4F6F9]">
              Marcas en lista
            </h2>
            <span className="font-mono text-[11.5px] text-[#7D8798] tabular-nums">
              {brandStats.length}
            </span>
          </div>

          <div className="divide-y divide-[#232730] flex-1 overflow-y-auto max-h-[290px] pr-1">
            {brandStats.map((b) => {
              const prog = progressByBrand.get(b.marca);
              const isDone = prog?.status === 'publicada';
              const isPartial = prog?.status === 'en_progreso';
              return (
                <div
                  key={b.marca}
                  className="py-2 flex items-center gap-2 hover:bg-[#1D2027] px-2 -mx-2 rounded-lg transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleBrand(b.marca, Boolean(isDone))}
                    title={isDone ? `Desmarcar ${b.marca}` : `Marcar ${b.marca} como publicada`}
                    aria-label={isDone ? `Desmarcar ${b.marca}` : `Marcar ${b.marca} como publicada`}
                    className="shrink-0 p-0.5 text-[#5D6677] hover:text-emerald-400 transition-colors"
                  >
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : isPartial ? (
                      <Clock3 className="w-4 h-4 text-amber-400" />
                    ) : (
                      <Circle className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectBrandInCatalog(b.marca)}
                    className="flex-1 min-w-0 flex items-center justify-between text-left"
                  >
                    <div className="min-w-0">
                      <div
                        className={`text-[13.5px] font-medium truncate ${
                          isDone ? 'text-emerald-300' : 'text-[#F4F6F9]'
                        }`}
                      >
                        {b.marca}
                      </div>
                      <div className="text-[11.5px] text-[#7D8798] tabular-nums">
                        {isDone
                          ? `Publicada · ${prog?.done}/${prog?.total}`
                          : isPartial
                            ? `Avance ${prog?.done}/${prog?.total}`
                            : `Prom. $${b.avgP1.toFixed(2)}`}
                      </div>
                    </div>
                    <span
                      className={`font-mono text-[12.5px] tabular-nums shrink-0 ml-3 ${
                        isDone ? 'text-emerald-400' : isPartial ? 'text-amber-300' : 'text-[#33C6F4]'
                      }`}
                    >
                      {b.count}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('exportar_json')}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg text-[13px] font-medium text-[#F4F6F9] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] transition-colors"
          >
            <FileJson2 className="w-4 h-4 text-[#33C6F4]" />
            <span>Preparar JSON por marca</span>
          </button>
        </section>
      </div>

      {/* Published Brands & Progress Tracker */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-[16px] font-semibold text-[#F4F6F9]">
              Marcas ya publicadas y avance
            </h2>
            <p className="text-[12.5px] text-[#8E97A6]">
              Marca una marca completa con un clic o entra a sus productos para llevar el control exacto de dónde te quedaste.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]/50 hover:text-[#F4F6F9] transition-colors"
            >
              <Upload className="w-3.5 h-3.5 text-[#33C6F4]" />
              <span>Sincronizar publicados_fb.json</span>
            </button>
          </div>
        </div>

        {/* Overall progress bar + Last marker */}
        <div className="bg-[#111215] border border-[#232730] rounded-lg p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[12.5px]">
            <div className="text-[#D2D7E0] tabular-nums">
              <strong className="text-[#F4F6F9] font-mono">{totalPublishedItems}</strong> /{' '}
              <span className="font-mono">{activeSnapshot.totalItems}</span> repuestos publicados ({totalPct}%)
              {' · '}
              <span className="text-emerald-400 font-medium">
                {publishedBrands.length} de {brandProgress.length} marcas completas
              </span>
            </div>
            {lastPublished && (
              <button
                type="button"
                onClick={() => onSelectBrandInCatalog(lastPublished.marca)}
                className="text-left sm:text-right text-[12px] text-[#33C6F4] hover:underline truncate max-w-full sm:max-w-[380px]"
                title={`Último marcado: ${lastPublished.marca} · ${lastPublished.item}`}
              >
                Último marcado: <span className="font-semibold">{lastPublished.marca}</span> · {lastPublished.item}
              </button>
            )}
          </div>
          <div className="h-2 rounded-full bg-[#1B1E24] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300 bg-gradient-to-r from-[#33C6F4] via-[#3E82F7] to-emerald-400"
              style={{ width: `${Math.min(100, Math.max(0, totalPct))}%` }}
            />
          </div>
        </div>

        {/* Filter tabs */}
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'todas' as const, label: `Todas (${brandProgress.length})` },
            { id: 'publicadas' as const, label: `Publicadas (${publishedBrands.length})` },
            { id: 'en_progreso' as const, label: `En progreso (${inProgressBrands.length})` },
            { id: 'pendientes' as const, label: `Pendientes (${pendingBrands.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setProgressFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-colors tabular-nums ${
                progressFilter === tab.id
                  ? 'bg-[#22262E] border-[#33C6F4] text-[#F4F6F9]'
                  : 'bg-[#111215] border-[#282C35] text-[#98A1B0] hover:text-[#F4F6F9]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Published brands block (always shown in 'todas' or 'publicadas') */}
        {(progressFilter === 'todas' || progressFilter === 'publicadas') && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[12px] font-medium text-emerald-400 uppercase tracking-wider">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Marcas ya publicadas ({publishedBrands.length})</span>
            </div>
            {publishedBrands.length === 0 ? (
              <div className="text-[12.5px] text-[#7D8798] bg-[#111215] border border-dashed border-[#282C35] rounded-lg px-4 py-3">
                Todavía no has marcado ninguna marca como publicada. Haz clic en el círculo junto a una marca (por ejemplo <strong className="text-[#D2D7E0]">TOYOTA</strong>) para marcarla como lista.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                {publishedBrands.map((b) => (
                  <div
                    key={b.marca}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-emerald-500/8 border border-emerald-500/30"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectBrandInCatalog(b.marca)}
                      className="min-w-0 flex items-center gap-2 text-left flex-1"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-emerald-200 truncate">{b.marca}</div>
                        <div className="text-[11px] text-emerald-400/80 font-mono tabular-nums">
                          {b.done}/{b.total} publicados
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleBrand(b.marca, true)}
                      className="text-[11px] text-[#98A1B0] hover:text-[#F4F6F9] px-2 py-1 rounded bg-[#16181D] border border-[#282C35] shrink-0"
                    >
                      Desmarcar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Pending / In-progress brands block */}
        {progressFilter !== 'publicadas' && (
          <div className="space-y-2.5">
            {progressFilter === 'todas' && (
              <div className="flex items-center gap-2 text-[12px] font-medium text-[#98A1B0] uppercase tracking-wider">
                <Clock3 className="w-3.5 h-3.5 text-[#33C6F4]" />
                <span>Faltan por publicar ({inProgressBrands.length + pendingBrands.length})</span>
              </div>
            )}
            {filteredProgressBrands.length === 0 ? (
              <div className="text-[12.5px] text-emerald-300 bg-emerald-500/8 border border-emerald-500/25 rounded-lg px-4 py-3">
                No hay marcas en esta categoría.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredProgressBrands.map((b) => (
                  <div
                    key={b.marca}
                    className={`rounded-lg p-3.5 border space-y-2.5 transition-colors ${
                      b.status === 'en_progreso'
                        ? 'bg-[#171C24] border-amber-500/35'
                        : 'bg-[#111215] border-[#232730] hover:border-[#33C6F4]/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectBrandInCatalog(b.marca)}
                        className="min-w-0 text-left flex-1"
                      >
                        <div className="text-[13.5px] font-semibold text-[#F4F6F9] truncate hover:text-[#33C6F4]">
                          {b.marca}
                        </div>
                        <div className="text-[11.5px] text-[#8E97A6] tabular-nums mt-0.5">
                          {b.status === 'en_progreso'
                            ? `${b.done}/${b.total} publicados · faltan ${b.pending}`
                            : `${b.total} productos pendientes`}
                        </div>
                      </button>
                      <span
                        className={`font-mono text-[11px] px-2 py-0.5 rounded border shrink-0 tabular-nums ${
                          b.status === 'en_progreso'
                            ? 'text-amber-300 bg-amber-500/10 border-amber-500/30'
                            : 'text-[#8E97A6] bg-[#16181D] border-[#282C35]'
                        }`}
                      >
                        {b.pct}%
                      </span>
                    </div>

                    <div className="h-1.5 rounded-full bg-[#1B1E24] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          b.status === 'en_progreso' ? 'bg-amber-400' : 'bg-[#2C313C]'
                        }`}
                        style={{ width: `${b.pct}%` }}
                      />
                    </div>

                    {b.status === 'en_progreso' && b.firstPending && (
                      <div className="text-[11px] text-[#98A1B0] truncate">
                        Siguiente pendiente: <span className="text-[#D2D7E0]">{b.firstPending}</span>
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleToggleBrand(b.marca, false)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12px] font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 hover:bg-emerald-500/20 transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Marcar publicada</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectBrandInCatalog(b.marca)}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md text-[12px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] transition-colors shrink-0"
                      >
                        <span>Ver ítems</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Stored PDF Snapshots */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-[16px] font-semibold text-[#F4F6F9]">
              Historial de listas importadas
            </h2>
            <p className="text-[12.5px] text-[#8E97A6] mt-0.5">
              Cada PDF cargado se almacena localmente para detectar precios cambiados y repuestos nuevos.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#282C35] text-[11.5px] uppercase tracking-wider text-[#7D8798]">
                <th className="py-2.5 pr-4 font-medium">Fecha lista</th>
                <th className="py-2.5 pr-4 font-medium">Archivo PDF</th>
                <th className="py-2.5 pr-4 font-medium">Marcas</th>
                <th className="py-2.5 pr-4 font-medium text-right">Repuestos</th>
                <th className="py-2.5 pr-4 font-medium">Importado</th>
                <th className="py-2.5 font-medium text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232730] text-[13px]">
              {snapshots.map((snap) => {
                const isActive = snap.id === activeSnapshot.id;
                return (
                  <tr key={snap.id} className="hover:bg-[#1B1E24]/70 transition-colors">
                    <td className="py-3 pr-4 font-mono text-[#F4F6F9] tabular-nums whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-[#33C6F4]" />
                        {snap.fecha_catalogo}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-[#D2D7E0] max-w-[280px] truncate">
                      {snap.nombreArchivo}
                    </td>
                    <td className="py-3 pr-4 text-[#98A1B0] tabular-nums">{snap.marcas.length}</td>
                    <td className="py-3 pr-4 text-right font-mono text-[#F4F6F9] tabular-nums">
                      {snap.totalItems}
                    </td>
                    <td className="py-3 pr-4 text-[#8E97A6] whitespace-nowrap">
                      {formatDateTimeEs(snap.importadoEn)}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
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
