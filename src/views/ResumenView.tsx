import React, { useMemo } from 'react';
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
import type { ExportOutputTab, NavSection } from '../types/catalog';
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
  const { activeSnapshot, previousSnapshot, snapshots, publishQueue, settings, setActiveSnapshotId } = useCatalog();

  const brandStats = useMemo(() => buildBrandStats(activeSnapshot.items), [activeSnapshot.items]);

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
            {brandStats.map((b) => (
              <button
                key={b.marca}
                type="button"
                onClick={() => onSelectBrandInCatalog(b.marca)}
                className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[#1D2027] px-2 -mx-2 rounded-lg transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-[13.5px] font-medium text-[#F4F6F9] truncate">{b.marca}</div>
                  <div className="text-[11.5px] text-[#7D8798] tabular-nums">
                    Prom. ${b.avgP1.toFixed(2)}
                  </div>
                </div>
                <span className="font-mono text-[12.5px] text-[#33C6F4] tabular-nums shrink-0 ml-3">
                  {b.count}
                </span>
              </button>
            ))}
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
