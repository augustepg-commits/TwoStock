import React, { useMemo, useRef, useState } from 'react';
import {
  FileUp,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Search,
  GitCompareArrows,
  RotateCcw,
  FileText,
  FileCode2,
  Download,
} from 'lucide-react';
import type { CatalogSnapshot, NavSection, ParsedPdfResult } from '../types/catalog';
import { parseCatalogPdf } from '../utils/pdfParser';
import {
  buildBrandStats,
  buildScraperFilename,
  buildScraperScript,
  buildUnavailableReportText,
  calcSalePrice,
  compareCatalogs,
  downloadTextFile,
  formatMoney,
} from '../utils/catalogUtils';
import { useCatalog } from '../context/CatalogContext';
import { REFERENCE_PDF_NAME, REFERENCE_PDF_URL } from '../data/initialCatalogData';

interface CargarPdfViewProps {
  onNavigate: (section: NavSection) => void;
}

export const CargarPdfView: React.FC<CargarPdfViewProps> = ({ onNavigate }) => {
  const { importSnapshot, activeSnapshot, snapshots, settings, notify } = useCatalog();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [progress, setProgress] = useState({ page: 0, total: 0 });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedPdfResult | null>(null);

  const [fechaEdit, setFechaEdit] = useState('');
  const [proveedorEdit, setProveedorEdit] = useState('DCN Comercializadora C.A.');
  const [brandFilter, setBrandFilter] = useState('TODAS');
  const [search, setSearch] = useState('');

  const handleBuffer = async (buffer: ArrayBuffer, name: string) => {
    setErrorMsg(null);
    setParsing(true);
    setProgress({ page: 0, total: 0 });
    try {
      const result = await parseCatalogPdf(buffer, name, (page, total) => {
        setProgress({ page, total });
      });
      setParsed(result);
      setFechaEdit(result.fecha_catalogo);
      setProveedorEdit(result.proveedor);
      setBrandFilter('TODAS');
      setSearch('');
      if (result.items.length > 0) {
        notify(`Se detectaron ${result.items.length} repuestos en ${result.marcas.length} marcas`, 'success');
      } else {
        notify('El PDF se leyó, pero no se encontraron filas de productos.', 'warning');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo leer el archivo PDF.';
      setErrorMsg(msg);
      notify('Error al procesar el PDF', 'error');
    } finally {
      setParsing(false);
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setErrorMsg('Selecciona un archivo en formato PDF (.pdf).');
      return;
    }
    const buffer = await file.arrayBuffer();
    await handleBuffer(buffer, file.name);
  };

  const handleLoadReferencePdf = async () => {
    setErrorMsg(null);
    setParsing(true);
    try {
      const res = await fetch(REFERENCE_PDF_URL);
      if (!res.ok) throw new Error('No se encontró el PDF de referencia en el servidor.');
      const buffer = await res.arrayBuffer();
      await handleBuffer(buffer, REFERENCE_PDF_NAME);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error cargando PDF de referencia.');
      setParsing(false);
    }
  };

  const brandStats = useMemo(() => (parsed ? buildBrandStats(parsed.items) : []), [parsed]);

  const previewDiff = useMemo(() => {
    if (!parsed || !activeSnapshot || parsed.items.length === 0) return null;
    const tempNext: CatalogSnapshot = {
      id: 'preview-next',
      fecha_catalogo: fechaEdit.trim() || parsed.fecha_catalogo,
      nombreArchivo: parsed.nombreArchivo,
      proveedor: proveedorEdit.trim() || parsed.proveedor,
      importadoEn: new Date().toISOString(),
      totalItems: parsed.items.length,
      marcas: parsed.marcas,
      items: parsed.items,
    };
    return compareCatalogs(activeSnapshot, tempNext);
  }, [parsed, activeSnapshot, fechaEdit, proveedorEdit]);

  const filteredItems = useMemo(() => {
    if (!parsed) return [];
    const q = search.trim().toLowerCase();
    return parsed.items.filter((it) => {
      if (brandFilter !== 'TODAS' && it.marca !== brandFilter) return false;
      if (!q) return true;
      return (
        it.codigo.toLowerCase().includes(q) ||
        it.item.toLowerCase().includes(q) ||
        it.subcategoria.toLowerCase().includes(q) ||
        it.marca.toLowerCase().includes(q)
      );
    });
  }, [parsed, brandFilter, search]);

  const handleSave = (goToCompare: boolean) => {
    if (!parsed || parsed.items.length === 0) return;
    const snap: CatalogSnapshot = {
      id: `snap-${Date.now()}`,
      fecha_catalogo: fechaEdit.trim() || parsed.fecha_catalogo,
      nombreArchivo: parsed.nombreArchivo,
      proveedor: proveedorEdit.trim() || parsed.proveedor,
      importadoEn: new Date().toISOString(),
      totalItems: parsed.items.length,
      marcas: parsed.marcas,
      items: parsed.items,
    };
    importSnapshot(snap);
    notify(`Lista "${snap.fecha_catalogo}" guardada con ${snap.totalItems} repuestos`, 'success');
    setParsed(null);
    onNavigate(goToCompare && snapshots.length >= 1 ? 'comparador' : 'catalogo');
  };

  const handleGenerateScriptFromParsed = async () => {
    if (!parsed || filteredItems.length === 0) return;
    const marcaLabel = brandFilter === 'TODAS' ? 'TODAS' : brandFilter;
    const script = buildScraperScript(filteredItems, {
      fecha_catalogo: fechaEdit.trim() || parsed.fecha_catalogo,
      factor_venta: settings.factorVenta,
      marca: marcaLabel,
      fotos_por_item: 3,
    });
    const filename = buildScraperFilename(marcaLabel);
    downloadTextFile(filename, script, 'text/javascript;charset=utf-8');
    try {
      await navigator.clipboard.writeText(script);
      notify(`Script JS descargado y copiado (${filteredItems.length} repuestos) — ${filename}`, 'success');
    } catch {
      notify(`Script JS descargado (${filteredItems.length} repuestos) — ${filename}`, 'success');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F4F6F9] leading-tight">
            Cargar lista de precios PDF
          </h1>
          <p className="text-[13.5px] text-[#98A1B0] mt-1">
            Detecta automáticamente las secciones por marca, subcategoría, código, precio en $ y precio en Bolívares.
          </p>
        </div>
        {parsed && (
          <button
            type="button"
            onClick={() => {
              setParsed(null);
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Cargar otro archivo</span>
          </button>
        )}
      </div>

      {/* Dropzone */}
      {!parsed && (
        <div className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files?.[0];
              void handleFile(file);
            }}
            className={`relative rounded-xl border-2 border-dashed p-10 sm:p-14 text-center transition-colors ${
              dragging
                ? 'border-[#33C6F4] bg-[#33C6F4]/5'
                : 'border-[#2C313C] bg-[#16181D] hover:border-[#3E4554]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                void handleFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            {parsing ? (
              <div className="flex flex-col items-center gap-3">
                <Loader2 className="w-9 h-9 text-[#33C6F4] animate-spin" />
                <div className="font-display text-[17px] font-semibold text-[#F4F6F9]">
                  Leyendo PDF y detectando marcas...
                </div>
                {progress.total > 0 && (
                  <p className="font-mono text-[12.5px] text-[#98A1B0] tabular-nums">
                    Página {progress.page} de {progress.total}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4 max-w-md mx-auto">
                <div className="w-14 h-14 rounded-2xl bg-[#1B1E24] border border-[#2C313C] flex items-center justify-center">
                  <FileUp className="w-7 h-7 text-[#33C6F4]" />
                </div>
                <div>
                  <div className="font-display text-[18px] font-semibold text-[#F4F6F9]">
                    Arrastra tu lista PDF aquí
                  </div>
                  <p className="text-[13px] text-[#8E97A6] mt-1">
                    Compatible con listas semanales o quincenales con encabezados de marca y doble precio (Precio 1 y Precio 2).
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-[13.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90 transition-opacity"
                  >
                    <FileUp className="w-4 h-4 stroke-[2.2]" />
                    <span>Seleccionar PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLoadReferencePdf()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] transition-colors"
                  >
                    <FileText className="w-4 h-4 text-[#33C6F4]" />
                    <span>Probar con PDF 10/12/2026</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="flex items-start gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-[13px]">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>
      )}

      {/* Parsed Preview */}
      {parsed && (
        <div className="space-y-6">
          <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-[17px] font-semibold text-[#F4F6F9]">
                    {parsed.items.length} repuestos extraídos en {parsed.marcas.length} marcas
                  </h2>
                  <p className="text-[12.5px] text-[#8E97A6] mt-0.5">
                    {parsed.nombreArchivo} · {parsed.totalPaginas} páginas leídas
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleGenerateScriptFromParsed()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
                >
                  <FileCode2 className="w-4 h-4 text-[#33C6F4]" />
                  <span>Generar script JS</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSave(false)}
                  className="px-4 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
                >
                  Guardar lista
                </button>
                <button
                  type="button"
                  onClick={() => handleSave(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
                >
                  <GitCompareArrows className="w-4 h-4 stroke-[2.2]" />
                  <span>Guardar y comparar</span>
                </button>
              </div>
            </div>

            {parsed.advertencias.length > 0 && (
              <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[12.5px] space-y-1">
                {parsed.advertencias.map((adv, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span>{adv}</span>
                  </div>
                ))}
              </div>
            )}

            {previewDiff && (
              <div className="p-4 rounded-xl bg-[#111215] border border-[#282C35] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-[13px] font-semibold text-[#F4F6F9]">
                    Comparación automática contra tu lista activa{' '}
                    <span className="font-mono text-[#33C6F4]">{activeSnapshot.fecha_catalogo}</span>
                  </div>
                  {previewDiff.eliminados + previewDiff.agotados > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const txt = buildUnavailableReportText(
                          previewDiff.entries,
                          activeSnapshot.fecha_catalogo,
                          fechaEdit.trim() || parsed.fecha_catalogo
                        );
                        downloadTextFile('paso2_no_disponibles_CAMBIOS.txt', txt, 'text/plain;charset=utf-8');
                        notify('Lista de productos no disponibles descargada', 'success');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold text-white bg-red-500/80 hover:bg-red-500 shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>No disponibles (.txt)</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-[12px]">
                  <div className="rounded-lg bg-[#16181D] border border-[#232730] p-2.5">
                    <div className="text-[#33C6F4]">Nuevos</div>
                    <div className="font-mono text-[18px] font-bold text-[#F4F6F9] tabular-nums">
                      {previewDiff.nuevos}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#16181D] border border-[#232730] p-2.5">
                    <div className="text-emerald-400">Volvieron (stock)</div>
                    <div className="font-mono text-[18px] font-bold text-[#F4F6F9] tabular-nums">
                      {previewDiff.reingresos}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#16181D] border border-[#232730] p-2.5">
                    <div className="text-amber-400">Cambio precio</div>
                    <div className="font-mono text-[18px] font-bold text-[#F4F6F9] tabular-nums">
                      {previewDiff.subieron + previewDiff.bajaron + previewDiff.cambioMixto}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#16181D] border border-[#232730] p-2.5">
                    <div className="text-[#98A1B0]">Cambio stock</div>
                    <div className="font-mono text-[18px] font-bold text-[#F4F6F9] tabular-nums">
                      {previewDiff.cambioStock}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#16181D] border border-red-500/35 p-2.5">
                    <div className="text-red-400">No disponibles</div>
                    <div className="font-mono text-[18px] font-bold text-[#F4F6F9] tabular-nums">
                      {previewDiff.eliminados + previewDiff.agotados}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Editable metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#232730]">
              <label className="block space-y-1.5">
                <span className="text-[12px] font-medium text-[#98A1B0]">Fecha del catálogo</span>
                <input
                  type="text"
                  value={fechaEdit}
                  onChange={(e) => setFechaEdit(e.target.value)}
                  placeholder="10/12/2026"
                  className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[#F4F6F9] font-mono text-[13px] focus:outline-none focus:border-[#33C6F4]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-[12px] font-medium text-[#98A1B0]">Proveedor / Importador</span>
                <input
                  type="text"
                  value={proveedorEdit}
                  onChange={(e) => setProveedorEdit(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[#F4F6F9] text-[13px] focus:outline-none focus:border-[#33C6F4]"
                />
              </label>
            </div>

            {/* Brand Summary Strip */}
            <div className="flex flex-wrap gap-2 pt-2 border-t border-[#232730]">
              <button
                type="button"
                onClick={() => setBrandFilter('TODAS')}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-colors ${
                  brandFilter === 'TODAS'
                    ? 'bg-[#22262E] border-[#33C6F4] text-[#F4F6F9]'
                    : 'bg-[#111215] border-[#282C35] text-[#98A1B0] hover:text-[#F4F6F9]'
                }`}
              >
                Todas ({parsed.items.length})
              </button>
              {brandStats.map((b) => (
                <button
                  key={b.marca}
                  type="button"
                  onClick={() => setBrandFilter(b.marca)}
                  className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-colors tabular-nums ${
                    brandFilter === b.marca
                      ? 'bg-[#22262E] border-[#33C6F4] text-[#F4F6F9]'
                      : 'bg-[#111215] border-[#282C35] text-[#98A1B0] hover:text-[#F4F6F9]'
                  }`}
                >
                  {b.marca} ({b.count})
                </button>
              ))}
            </div>
          </div>

          {/* Search & Preview Table */}
          <div className="bg-[#16181D] border border-[#282C35] rounded-xl overflow-hidden">
            <div className="p-4 border-b border-[#282C35] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-[#6C7585] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por código, título o subcategoría..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[13px] text-[#F4F6F9] placeholder:text-[#6C7585] focus:outline-none focus:border-[#33C6F4]"
                />
              </div>
              <span className="text-[12px] text-[#8E97A6] tabular-nums">
                Mostrando {Math.min(filteredItems.length, 120)} de {filteredItems.length} filas
              </span>
            </div>

            <div className="overflow-x-auto max-h-[500px]">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-[#1B1E24] z-10">
                  <tr className="border-b border-[#282C35] text-[11px] uppercase tracking-wider text-[#8E97A6]">
                    <th className="py-2.5 px-4 font-medium">#</th>
                    <th className="py-2.5 px-3 font-medium">Marca</th>
                    <th className="py-2.5 px-3 font-medium">Código</th>
                    <th className="py-2.5 px-3 font-medium">Descripción</th>
                    <th className="py-2.5 px-3 font-medium text-right">Precio 1 ($)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Precio 2 (Bs)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Venta ×{settings.factorVenta}</th>
                    <th className="py-2.5 px-4 font-medium text-right">Exist.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#232730] text-[12.5px]">
                  {filteredItems.slice(0, 120).map((row) => (
                    <tr key={`${row.itemNumber}-${row.codigo}`} className="hover:bg-[#1B1E24]/70">
                      <td className="py-2.5 px-4 font-mono text-[#6C7585] tabular-nums">
                        {row.itemNumber}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-[#33C6F4] whitespace-nowrap">
                        {row.marca}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[#D2D7E0] whitespace-nowrap">
                        {row.codigo}
                      </td>
                      <td className="py-2.5 px-3 text-[#F4F6F9] min-w-[260px]">
                        <div>{row.item}</div>
                        {row.subcategoria && (
                          <div className="text-[11px] text-[#7D8798]">{row.subcategoria}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#F4F6F9] tabular-nums whitespace-nowrap">
                        {formatMoney(row.precio_1_dolares, '$')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#98A1B0] tabular-nums whitespace-nowrap">
                        {formatMoney(row.precio_2_bolivares, 'Bs.')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-400 tabular-nums whitespace-nowrap">
                        {formatMoney(calcSalePrice(row.precio_1_dolares, settings.factorVenta), '$')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-[#98A1B0] tabular-nums">
                        {row.existencia}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
