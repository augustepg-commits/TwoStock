import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileText,
  FileUp,
  FolderOpen,
  Loader2,
  RotateCcw,
  Store,
  Terminal,
  Upload,
  AlertTriangle,
  CheckCircle2,
  ListChecks,
  BookOpen,
} from 'lucide-react';
import type { CatalogSnapshot, EnrichedCatalogJson, NavSection } from '../types/catalog';
import { useCatalog } from '../context/CatalogContext';
import { parseCatalogPdf } from '../utils/pdfParser';
import {
  buildBrandStats,
  buildCarpetaUnificada,
  buildExportFilename,
  buildExportJson,
  buildFacebookMarketplaceScript,
  buildPythonFilename,
  buildPythonScript,
  buildScraperFilename,
  buildScraperScript,
  buildUnavailableReportText,
  calcSalePrice,
  compareCatalogs,
  downloadTextFile,
  formatMoney,
  padId,
} from '../utils/catalogUtils';
import { REFERENCE_PDF_NAME, REFERENCE_PDF_URL, REFERENCE_WABCO_JSON_URL } from '../data/initialCatalogData';

interface FlujoViewProps {
  onNavigate: (section: NavSection) => void;
  initialStep?: number;
  onClearInitialStep?: () => void;
}

const STORAGE_KEY = 'twostock_wizard_state_v1';

interface WizardPersistedState {
  step: number;
  completed: number[];
  marca: string;
  fotosPorItem: number;
  fbAuto: boolean;
  fbAutoDefaultV2?: boolean;
  fbPriceMode: 'venta' | 'costo';
  fbCategoria: string;
  fbEstado: 'Nuevo' | 'Usado - Como nuevo' | 'Usado - Buen estado';
  fbUbicacion: string;
  fbLimite: number;
  fbPausaMin: number;
  fbPausaMax: number;
  fbRedondear: boolean;
}

const STEPS = [
  { id: 1, title: 'Cargar PDF', short: 'PDF' },
  { id: 2, title: 'Revisar datos', short: 'Datos' },
  { id: 3, title: 'Fotos (JS → JSON)', short: 'Fotos ML' },
  { id: 4, title: 'Carpetas (.py)', short: 'Carpetas' },
  { id: 5, title: 'Publicar en FB', short: 'FB Market' },
];

function loadWizardState(): Partial<WizardPersistedState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<WizardPersistedState>) : {};
  } catch {
    return {};
  }
}

export const FlujoView: React.FC<FlujoViewProps> = ({
  onNavigate,
  initialStep,
  onClearInitialStep,
}) => {
  const {
    activeSnapshot,
    previousSnapshot,
    snapshots,
    settings,
    photosByCodigo,
    setActiveSnapshotId,
    importSnapshot,
    importEnrichedJson,
    updateSettings,
    notify,
  } = useCatalog();

  const saved = useMemo(() => loadWizardState(), []);

  const [step, setStep] = useState<number>(() =>
    initialStep && initialStep >= 1 && initialStep <= 5
      ? initialStep
      : saved.step && saved.step >= 1 && saved.step <= 5
      ? saved.step
      : 1
  );
  const [completed, setCompleted] = useState<number[]>(() =>
    Array.isArray(saved.completed) ? saved.completed : []
  );
  const [marca, setMarca] = useState<string>(() => {
    if (
      saved.marca &&
      (saved.marca === 'TODAS' ||
        saved.marca === 'SOLO_NUEVOS' ||
        saved.marca === 'SOLO_CAMBIOS' ||
        activeSnapshot.marcas.includes(saved.marca))
    ) {
      return saved.marca;
    }
    return activeSnapshot.marcas.includes('WABCO') ? 'WABCO' : activeSnapshot.marcas[0] ?? 'TODAS';
  });
  const [factor, setFactor] = useState<number>(settings.factorVenta);
  const [fotosPorItem, setFotosPorItem] = useState<number>(saved.fotosPorItem ?? 3);

  // Step 1 PDF upload state
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const [draggingPdf, setDraggingPdf] = useState(false);
  const [parsingPdf, setParsingPdf] = useState(false);
  const [pdfProgress, setPdfProgress] = useState({ page: 0, total: 0 });
  const [pdfError, setPdfError] = useState<string | null>(null);

  // Step 3 JSON import state
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Step 5 FB options
  const [fbAuto, setFbAuto] = useState<boolean>(saved.fbAutoDefaultV2 ? (saved.fbAuto ?? true) : true);
  const [fbPriceMode, setFbPriceMode] = useState<'venta' | 'costo'>(saved.fbPriceMode ?? 'venta');
  const [fbCategoria, setFbCategoria] = useState<string>(saved.fbCategoria ?? 'Autopartes y accesorios');
  const [fbEstado, setFbEstado] = useState<'Nuevo' | 'Usado - Como nuevo' | 'Usado - Buen estado'>(
    saved.fbEstado ?? 'Nuevo'
  );
  const [fbUbicacion, setFbUbicacion] = useState<string>(saved.fbUbicacion ?? '');
  const [fbLimite, setFbLimite] = useState<number>(saved.fbLimite ?? 10);
  const [fbPausaMin, setFbPausaMin] = useState<number>(saved.fbPausaMin ?? 25);
  const [fbPausaMax, setFbPausaMax] = useState<number>(saved.fbPausaMax ?? 55);
  const [fbRedondear, setFbRedondear] = useState<boolean>(saved.fbRedondear ?? true);

  useEffect(() => {
    if (initialStep && initialStep >= 1 && initialStep <= 5) {
      setStep(initialStep);
      onClearInitialStep?.();
    }
  }, [initialStep, onClearInitialStep]);

  useEffect(() => {
    try {
      const toSave: WizardPersistedState = {
        step,
        completed,
        marca,
        fotosPorItem,
        fbAuto,
        fbAutoDefaultV2: true,
        fbPriceMode,
        fbCategoria,
        fbEstado,
        fbUbicacion,
        fbLimite,
        fbPausaMin,
        fbPausaMax,
        fbRedondear,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
    } catch {
      // Ignore storage quota issues
    }
  }, [
    step,
    completed,
    marca,
    fotosPorItem,
    fbAuto,
    fbPriceMode,
    fbCategoria,
    fbEstado,
    fbUbicacion,
    fbLimite,
    fbPausaMin,
    fbPausaMax,
    fbRedondear,
  ]);

  const markDone = (stepId: number) => {
    setCompleted((prev) => (prev.includes(stepId) ? prev : [...prev, stepId]));
  };

  const goTo = (nextStep: number) => {
    setStep(Math.max(1, Math.min(5, nextStep)));
  };

  const brandStats = useMemo(() => buildBrandStats(activeSnapshot.items), [activeSnapshot.items]);

  const wizardDiff = useMemo(() => {
    if (!previousSnapshot || previousSnapshot.id === activeSnapshot.id) return null;
    return compareCatalogs(previousSnapshot, activeSnapshot);
  }, [previousSnapshot, activeSnapshot]);

  const isDiffMode = marca === 'SOLO_CAMBIOS' || marca === 'SOLO_NUEVOS';
  const effectiveMarcaLabel =
    marca === 'SOLO_NUEVOS' ? 'NUEVOS' : marca === 'SOLO_CAMBIOS' ? 'CAMBIOS' : marca;
  const fbMarcaFilter = isDiffMode ? 'TODAS' : marca;

  const brandItems = useMemo(() => {
    if (marca === 'SOLO_NUEVOS') {
      if (!wizardDiff) return [];
      return wizardDiff.entries
        .filter((e) => (e.status === 'nuevo' || e.status === 'reingreso') && e.next)
        .map((e) => e.next!);
    }
    if (marca === 'SOLO_CAMBIOS') {
      if (!wizardDiff) return [];
      return wizardDiff.entries
        .filter(
          (e) =>
            e.status !== 'sin_cambios' &&
            e.status !== 'eliminado' &&
            e.status !== 'agotado' &&
            e.next
        )
        .map((e) => e.next!);
    }
    if (marca === 'TODAS') return activeSnapshot.items;
    return activeSnapshot.items.filter((i) => i.marca === marca);
  }, [activeSnapshot.items, marca, wizardDiff]);

  const unavailableInWizard = useMemo(() => {
    if (!wizardDiff) return [];
    return wizardDiff.entries.filter((e) => e.status === 'eliminado' || e.status === 'agotado');
  }, [wizardDiff]);

  const itemsWithPhotosCount = useMemo(() => {
    return brandItems.filter((i) => (photosByCodigo.get(i.codigo.trim().toUpperCase())?.length ?? 0) > 0).length;
  }, [brandItems, photosByCodigo]);

  const exportPayload = useMemo(() => {
    return buildExportJson(brandItems, {
      fecha_catalogo: activeSnapshot.fecha_catalogo,
      factor_venta: factor,
      marca: effectiveMarcaLabel,
      photosByCodigo,
    });
  }, [brandItems, activeSnapshot.fecha_catalogo, factor, effectiveMarcaLabel, photosByCodigo]);

  const scraperScript = useMemo(() => {
    return buildScraperScript(brandItems, {
      fecha_catalogo: activeSnapshot.fecha_catalogo,
      factor_venta: factor,
      marca: effectiveMarcaLabel,
      fotos_por_item: fotosPorItem,
    });
  }, [brandItems, activeSnapshot.fecha_catalogo, factor, effectiveMarcaLabel, fotosPorItem]);

  const scraperFilename = buildScraperFilename(effectiveMarcaLabel);
  const jsonFilename = buildExportFilename(effectiveMarcaLabel);
  const pythonFilename = buildPythonFilename(effectiveMarcaLabel);

  const pythonPayload = useMemo(() => {
    return buildPythonScript(exportPayload, {
      fecha_catalogo: activeSnapshot.fecha_catalogo,
      factor_venta: factor,
      marca: effectiveMarcaLabel,
      carpeta_destino: settings.carpetaDestinoNombre,
      nota_publicacion: settings.notaPublicacion,
      filename: pythonFilename,
    });
  }, [
    exportPayload,
    activeSnapshot.fecha_catalogo,
    factor,
    effectiveMarcaLabel,
    settings.carpetaDestinoNombre,
    settings.notaPublicacion,
    pythonFilename,
  ]);

  const fbPayload = useMemo(() => {
    return buildFacebookMarketplaceScript({
      marca: fbMarcaFilter,
      carpeta_origen: settings.carpetaDestinoNombre,
      auto_publicar: fbAuto,
      modo_precio: fbPriceMode,
      categoria_fb: fbCategoria,
      estado_fb: fbEstado,
      ubicacion_fb: fbUbicacion,
      nota_publicacion: settings.notaPublicacion,
      limite_por_tanda: fbLimite,
      pausa_min_seg: fbPausaMin,
      pausa_max_seg: fbPausaMax,
      redondear_precio: fbRedondear,
      factor_venta: factor,
    });
  }, [
    fbMarcaFilter,
    settings.carpetaDestinoNombre,
    settings.notaPublicacion,
    fbAuto,
    fbPriceMode,
    fbCategoria,
    fbEstado,
    fbUbicacion,
    fbLimite,
    fbPausaMin,
    fbPausaMax,
    fbRedondear,
    factor,
  ]);

  const copyText = async (text: string, id: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      notify(message, 'success');
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      notify('No se pudo copiar automáticamente', 'warning');
    }
  };

  const handlePdfBuffer = async (buffer: ArrayBuffer, name: string) => {
    setPdfError(null);
    setParsingPdf(true);
    setPdfProgress({ page: 0, total: 0 });
    try {
      const result = await parseCatalogPdf(buffer, name, (page, total) => {
        setPdfProgress({ page, total });
      });
      if (result.items.length === 0) {
        setPdfError('No se detectaron productos en este PDF.');
        return;
      }
      const snap: CatalogSnapshot = {
        id: `snap-${Date.now()}`,
        fecha_catalogo: result.fecha_catalogo,
        nombreArchivo: result.nombreArchivo,
        proveedor: result.proveedor,
        importadoEn: new Date().toISOString(),
        totalItems: result.items.length,
        marcas: result.marcas,
        items: result.items,
      };
      importSnapshot(snap);
      if (result.marcas.length > 0) {
        setMarca(result.marcas.includes('WABCO') ? 'WABCO' : result.marcas[0]);
      }
      markDone(1);
      notify(`PDF cargado: ${snap.totalItems} repuestos en ${snap.marcas.length} marcas`, 'success');
      goTo(2);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Error al procesar el PDF.');
    } finally {
      setParsingPdf(false);
    }
  };

  const handlePdfFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setPdfError('Selecciona un archivo PDF (.pdf).');
      return;
    }
    const buffer = await file.arrayBuffer();
    await handlePdfBuffer(buffer, file.name);
  };

  const handleLoadRefPdf = async () => {
    setPdfError(null);
    setParsingPdf(true);
    try {
      const res = await fetch(REFERENCE_PDF_URL);
      if (!res.ok) throw new Error('No se encontró el PDF de referencia.');
      const buffer = await res.arrayBuffer();
      await handlePdfBuffer(buffer, REFERENCE_PDF_NAME);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Error cargando PDF de referencia.');
      setParsingPdf(false);
    }
  };

  const handleImportJson = async (file: File | undefined) => {
    if (!file) return;
    setJsonError(null);
    try {
      const parsed = JSON.parse(await file.text()) as EnrichedCatalogJson;
      if (!parsed || !Array.isArray(parsed.catalogo)) {
        throw new Error('El JSON debe tener la clave "catalogo" generada por el script JS.');
      }
      const count = importEnrichedJson(parsed);
      markDone(3);
      notify(`JSON cargado: ${count} repuestos con fotos`, 'success');
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'JSON inválido.');
    }
  };

  const handleLoadRefWabco = async () => {
    setJsonError(null);
    try {
      const res = await fetch(REFERENCE_WABCO_JSON_URL);
      const parsed = (await res.json()) as EnrichedCatalogJson;
      importEnrichedJson(parsed);
      setMarca('WABCO');
      markDone(3);
      notify('JSON WABCO de referencia cargado (13 con fotos)', 'success');
    } catch {
      setJsonError('No se pudo cargar el JSON WABCO de referencia.');
    }
  };

  const handleResetWizard = () => {
    setCompleted([]);
    setStep(1);
    localStorage.removeItem(STORAGE_KEY);
    notify('Progreso del asistente reiniciado', 'info');
  };

  const sampleFolderPreview = brandItems.slice(0, 3).map((it, idx) => {
    const id = padId(idx + 1);
    const saleUsd = calcSalePrice(it.precio_1_dolares, factor);
    return `${buildCarpetaUnificada(id, it.marca, it.item)} - $${saleUsd.toFixed(2)}`;
  });

  const progressPct = Math.round((completed.length / STEPS.length) * 100);

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-[12px] font-mono text-[#33C6F4] mb-1">
            <ListChecks className="w-4 h-4" />
            <span>ASISTENTE GUIADO · {progressPct}% COMPLETADO</span>
          </div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F4F6F9] leading-tight">
            Flujo paso a paso
          </h1>
          <p className="text-[13.5px] text-[#98A1B0] mt-1">
            Del PDF del proveedor hasta las publicaciones automatizadas en Facebook Marketplace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => onNavigate('guia')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#33C6F4] bg-[#16181D] border border-[#282C35] hover:border-[#33C6F4]"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Ver guía fácil</span>
          </button>
          <button
            type="button"
            onClick={handleResetWizard}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#98A1B0] bg-[#16181D] border border-[#282C35] hover:text-[#F4F6F9]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reiniciar progreso</span>
          </button>
        </div>
      </div>

      {/* Stepper Bar */}
      <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-3">
        <div className="grid grid-cols-5 gap-2">
          {STEPS.map((s) => {
            const isCurrent = step === s.id;
            const isDone = completed.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => goTo(s.id)}
                className={`flex flex-col sm:flex-row items-center sm:items-center gap-1.5 sm:gap-2.5 p-2.5 rounded-lg border text-center sm:text-left transition-colors ${
                  isCurrent
                    ? 'bg-[#1D232E] border-[#33C6F4] text-[#F4F6F9]'
                    : isDone
                    ? 'bg-[#141A18] border-emerald-500/35 text-emerald-300 hover:border-emerald-400/60'
                    : 'bg-[#111215] border-[#232730] text-[#8E97A6] hover:text-[#F4F6F9] hover:border-[#343A47]'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-md flex items-center justify-center font-mono text-[11.5px] font-semibold shrink-0 ${
                    isDone
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : isCurrent
                      ? 'brand-gradient-bg text-[#0B0D11]'
                      : 'bg-[#1B1E24] text-[#8E97A6]'
                  }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5 stroke-[2.6]" /> : s.id}
                </span>
                <span className="min-w-0">
                  <span className="hidden md:block text-[12.5px] font-semibold truncate">
                    {s.title}
                  </span>
                  <span className="block md:hidden text-[11px] font-medium truncate">
                    {s.short}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-3 h-1 rounded-full bg-[#111215] overflow-hidden">
          <div
            className="h-full brand-gradient-bg transition-all duration-300"
            style={{ width: `${Math.max(step * 20, progressPct)}%` }}
          />
        </div>
      </div>

      {/* Step Content Card */}
      <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-7 space-y-6">
        {/* STEP 1: PDF */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-[20px] font-bold text-[#F4F6F9]">
                Paso 1 · Carga la lista PDF del proveedor
              </h2>
              <p className="text-[13.5px] text-[#98A1B0] mt-1">
                Sube una lista nueva o continúa usando la que ya está guardada.
              </p>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDraggingPdf(true);
              }}
              onDragLeave={() => setDraggingPdf(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDraggingPdf(false);
                void handlePdfFile(e.dataTransfer.files?.[0]);
              }}
              className={`rounded-xl border-2 border-dashed p-8 sm:p-10 text-center transition-colors ${
                draggingPdf
                  ? 'border-[#33C6F4] bg-[#33C6F4]/5'
                  : 'border-[#2C313C] bg-[#111215] hover:border-[#3E4554]'
              }`}
            >
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  void handlePdfFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />

              {parsingPdf ? (
                <div className="flex flex-col items-center gap-2.5">
                  <Loader2 className="w-8 h-8 text-[#33C6F4] animate-spin" />
                  <div className="text-[14px] font-semibold text-[#F4F6F9]">
                    Extrayendo marcas y precios...
                  </div>
                  {pdfProgress.total > 0 && (
                    <div className="text-[12px] font-mono text-[#98A1B0]">
                      Página {pdfProgress.page} / {pdfProgress.total}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-[#1B1E24] border border-[#2C313C] flex items-center justify-center">
                    <FileUp className="w-6 h-6 text-[#33C6F4]" />
                  </div>
                  <div className="text-[15px] font-semibold text-[#F4F6F9]">
                    Arrastra tu PDF aquí o selecciónalo
                  </div>
                  <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => pdfInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
                    >
                      <FileUp className="w-4 h-4 stroke-[2.2]" />
                      <span>Seleccionar PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleLoadRefPdf()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
                    >
                      <FileText className="w-4 h-4 text-[#33C6F4]" />
                      <span>Releer PDF 10/12/2026</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {pdfError && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-200 text-[12.5px]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{pdfError}</span>
              </div>
            )}

            <div className="bg-[#111215] border border-[#232730] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-[12px] text-[#8E97A6]">Lista activa guardada</div>
                <div className="text-[14px] font-semibold text-[#F4F6F9] mt-0.5">
                  <span className="font-mono text-[#33C6F4]">{activeSnapshot.fecha_catalogo}</span>
                  {' · '}
                  {activeSnapshot.totalItems} repuestos en {activeSnapshot.marcas.length} marcas
                </div>
                {snapshots.length > 1 && (
                  <select
                    value={activeSnapshot.id}
                    onChange={(e) => setActiveSnapshotId(e.target.value)}
                    className="mt-2 px-2.5 py-1.5 rounded-lg bg-[#1B1E24] border border-[#2C313C] text-[12px] text-[#F4F6F9]"
                  >
                    {snapshots.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fecha_catalogo} — {s.totalItems} ítems
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  markDone(1);
                  goTo(2);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90 shrink-0"
              >
                <span>Usar esta lista</span>
                <ChevronRight className="w-4 h-4 stroke-[2.3]" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: EXTRACT & CHOOSE BRAND / FACTOR */}
        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-[20px] font-bold text-[#F4F6F9]">
                Paso 2 · Elige la marca y confirma la fórmula
              </h2>
              <p className="text-[13.5px] text-[#98A1B0] mt-1">
                Esta selección se usará automáticamente en los pasos 3, 4 y 5.
              </p>
            </div>

            {wizardDiff && (
              <div className="bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-[12.5px] text-[#D2D7E0]">
                    Cambios detectados vs lista anterior{' '}
                    <span className="font-mono text-[#33C6F4]">{previousSnapshot?.fecha_catalogo}</span>:{' '}
                    <strong className="text-[#33C6F4]">{wizardDiff.nuevos} nuevos</strong> ·{' '}
                    <strong className="text-emerald-400">{wizardDiff.reingresos} volvieron</strong> ·{' '}
                    <strong className="text-amber-400">
                      {wizardDiff.subieron + wizardDiff.bajaron + wizardDiff.cambioMixto} precios
                    </strong>{' '}
                    · <strong className="text-[#F4F6F9]">{wizardDiff.cambioStock} stock</strong> ·{' '}
                    <strong className="text-red-400">{unavailableInWizard.length} no disponibles</strong>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {unavailableInWizard.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const txt = buildUnavailableReportText(
                            unavailableInWizard,
                            previousSnapshot?.fecha_catalogo ?? '',
                            activeSnapshot.fecha_catalogo
                          );
                          downloadTextFile('paso2_no_disponibles_CAMBIOS.txt', txt, 'text/plain;charset=utf-8');
                          notify(`Descargada lista para desactivar (${unavailableInWizard.length})`, 'success');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold text-white bg-red-500/80 hover:bg-red-500"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Desactivar ({unavailableInWizard.length})</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigate('comparador')}
                      className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium text-[#33C6F4] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]/50"
                    >
                      Ver comparador
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block space-y-1.5 sm:col-span-2">
                <span className="text-[12px] text-[#98A1B0]">¿Qué deseas procesar?</span>
                <select
                  value={marca}
                  onChange={(e) => setMarca(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#111215] border border-[#282C35] text-[13.5px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
                >
                  {wizardDiff && (
                    <>
                      <option value="SOLO_NUEVOS">
                        ★ SOLO NUEVOS Y REINGRESOS ({wizardDiff.nuevos + wizardDiff.reingresos} para publicar)
                      </option>
                      <option value="SOLO_CAMBIOS">
                        ★ SOLO CAMBIOS DISPONIBLES (
                        {
                          wizardDiff.entries.filter(
                            (e) =>
                              e.status !== 'sin_cambios' &&
                              e.status !== 'eliminado' &&
                              e.status !== 'agotado'
                          ).length
                        }{' '}
                        repuestos — excluye agotados)
                      </option>
                    </>
                  )}
                  <option value="TODAS">TODAS ({activeSnapshot.totalItems} repuestos)</option>
                  {brandStats.map((b) => (
                    <option key={b.marca} value={b.marca}>
                      {b.marca} ({b.count} repuestos · prom. ${b.avgP1.toFixed(2)})
                    </option>
                  ))}
                </select>
              </label>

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
                    if (Number.isFinite(v) && v >= 0.1) {
                      setFactor(v);
                      updateSettings({ factorVenta: v });
                    }
                  }}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#111215] border border-[#282C35] text-[#33C6F4] font-mono text-[14px] tabular-nums focus:outline-none focus:border-[#33C6F4]"
                />
              </label>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#282C35] bg-[#111215]">
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr className="border-b border-[#232730] text-[11px] uppercase tracking-wider text-[#7D8798] bg-[#1B1E24]">
                    <th className="py-2.5 px-3.5 font-medium">Código</th>
                    <th className="py-2.5 px-3 font-medium">Producto</th>
                    <th className="py-2.5 px-3 font-medium text-right">Precio 1 ($)</th>
                    <th className="py-2.5 px-3.5 font-medium text-right">Venta (×{factor.toFixed(2)})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D2129]">
                  {brandItems.slice(0, 6).map((it) => (
                    <tr key={`${it.itemNumber}-${it.codigo}`}>
                      <td className="py-2.5 px-3.5 font-mono text-[#D2D7E0] whitespace-nowrap">
                        {it.codigo}
                      </td>
                      <td className="py-2.5 px-3 text-[#F4F6F9]">{it.item}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#98A1B0] tabular-nums whitespace-nowrap">
                        {formatMoney(it.precio_1_dolares, '$')}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                        {formatMoney(calcSalePrice(it.precio_1_dolares, factor), '$')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {brandItems.length > 6 && (
                <div className="px-3.5 py-2 border-t border-[#232730] text-[11.5px] text-[#7D8798]">
                  Mostrando 6 de {brandItems.length} repuestos de {effectiveMarcaLabel}.
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 3: JS SCRAPER -> JSON */}
        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-[20px] font-bold text-[#F4F6F9]">
                Paso 3 · Extrae las fotos de Mercado Libre
              </h2>
              <p className="text-[13.5px] text-[#98A1B0] mt-1">
                Copia o descarga el script para <strong className="text-[#F4F6F9]">{effectiveMarcaLabel}</strong> ({brandItems.length} ítems), ejecútalo en la consola de Mercado Libre y vuelve a subir el JSON descargado.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#F4F6F9]">
                    <FileCode2 className="w-4 h-4 text-[#33C6F4]" />
                    <span>3A. Ejecutar script JS</span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[#98A1B0]">
                    <span>Fotos/ítem:</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={fotosPorItem}
                      onChange={(e) => {
                        const v = parseInt(e.target.value, 10);
                        if (Number.isFinite(v) && v >= 1 && v <= 10) setFotosPorItem(v);
                      }}
                      className="w-12 px-2 py-0.5 rounded bg-[#1B1E24] border border-[#2C313C] text-[#F4F6F9] font-mono tabular-nums"
                    />
                  </label>
                </div>

                <ol className="text-[12.5px] text-[#98A1B0] space-y-1.5 list-decimal list-inside">
                  <li>
                    Abre <span className="font-mono text-[#D2D7E0]">mercadolibre.com.ve</span> en tu navegador.
                  </li>
                  <li>
                    Pulsa <span className="font-mono text-[#D2D7E0]">F12 → Consola</span>, pega el script y presiona Enter.
                  </li>
                  <li>
                    Espera a que se descargue <span className="font-mono text-[#33C6F4]">{jsonFilename}</span>.
                  </li>
                </ol>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(scraperScript, 'js', `Script JS copiado (${brandItems.length} ítems)`)
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
                  >
                    {copiedId === 'js' ? (
                      <Check className="w-4 h-4 stroke-[2.5]" />
                    ) : (
                      <Copy className="w-4 h-4 stroke-[2.3]" />
                    )}
                    <span>{copiedId === 'js' ? 'Copiado' : 'Copiar script JS'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadTextFile(scraperFilename, scraperScript, 'text/javascript;charset=utf-8');
                      notify(`Descargado ${scraperFilename}`, 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
                  >
                    <Download className="w-4 h-4 text-[#33C6F4]" />
                    <span>.js</span>
                  </button>
                </div>
              </div>

              <div className="bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#F4F6F9]">
                    <Upload className="w-4 h-4 text-emerald-400" />
                    <span>3B. Subir JSON descargado</span>
                  </div>
                  <span className="font-mono text-[11.5px] text-emerald-400 tabular-nums">
                    {itemsWithPhotosCount}/{brandItems.length} con fotos
                  </span>
                </div>

                <p className="text-[12.5px] text-[#98A1B0] leading-relaxed">
                  Al subir <span className="font-mono text-[#D2D7E0]">{jsonFilename}</span>, las fotos se guardan en <strong className="text-[#F4F6F9]">Por publicar</strong> y se integran en el script de carpetas del Paso 4.
                </p>

                <input
                  ref={jsonInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    void handleImportJson(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => jsonInputRef.current?.click()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg text-[13px] font-medium text-[#F4F6F9] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]"
                  >
                    <Upload className="w-4 h-4 text-[#33C6F4]" />
                    <span>Subir {jsonFilename}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLoadRefWabco()}
                    className="px-3 py-2.5 rounded-lg text-[12px] text-[#98A1B0] bg-[#16181D] border border-[#282C35] hover:text-[#33C6F4]"
                  >
                    Probar WABCO
                  </button>
                </div>

                {jsonError && (
                  <div className="text-[12px] text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg p-2.5">
                    {jsonError}
                  </div>
                )}

                {itemsWithPhotosCount > 0 && (
                  <div className="flex items-center gap-2 text-[12px] text-emerald-300">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{itemsWithPhotosCount} repuestos de {effectiveMarcaLabel} ya tienen fotos listas.</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: PYTHON FOLDERS */}
        {step === 4 && (
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-[20px] font-bold text-[#F4F6F9]">
                Paso 4 · Ordena las carpetas y fotos con Python
              </h2>
              <p className="text-[13.5px] text-[#98A1B0] mt-1">
                Solo usa librerías estándar de Python 3 (no requiere instalar nada). Descarga las fotos HD y genera <span className="font-mono text-[#D2D7E0]">info.txt</span> y <span className="font-mono text-[#D2D7E0]">datos.json</span> dentro de cada carpeta.
              </p>
            </div>

            <div className="bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-[12px] font-medium text-[#98A1B0]">
                <FolderOpen className="w-4 h-4 text-[#33C6F4]" />
                <span>Estructura que se creará en tu PC</span>
              </div>
              <div className="font-mono text-[12px] text-[#C8D0DC] space-y-1 pl-1">
                <div className="text-[#33C6F4]">
                  {settings.carpetaDestinoNombre}/{marca === 'TODAS' ? '<MARCA>' : marca.replace(/[^A-Z0-9]+/gi, '_')}/
                </div>
                {sampleFolderPreview.map((folder) => (
                  <div key={folder} className="pl-4 text-[#D2D7E0] truncate">
                    ├── {folder}/
                  </div>
                ))}
                <div className="pl-8 text-[#7D8798]">
                  └── foto_01.webp · foto_02.webp · foto_03.webp · info.txt · datos.json
                </div>
              </div>
            </div>

            <div className="bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-2.5">
              <div className="text-[12px] text-[#98A1B0]">
                Coloca <span className="font-mono text-[#D2D7E0]">{pythonFilename}</span> en la misma carpeta que <span className="font-mono text-[#D2D7E0]">{jsonFilename}</span> y ejecuta:
              </div>
              <div className="flex items-center justify-between gap-2 bg-[#16181D] border border-[#2C313C] rounded-lg px-3 py-2.5">
                <code className="font-mono text-[12.5px] text-emerald-400 truncate">
                  python {pythonFilename} {jsonFilename}
                </code>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      `python ${pythonFilename} ${jsonFilename}`,
                      'cmd4',
                      'Comando copiado'
                    )
                  }
                  className="text-[#8E97A6] hover:text-[#33C6F4] shrink-0"
                  aria-label="Copiar comando"
                >
                  {copiedId === 'cmd4' ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => {
                  downloadTextFile(pythonFilename, pythonPayload.pythonCode, 'text/x-python;charset=utf-8');
                  markDone(4);
                  notify(`Descargado ${pythonFilename} (${pythonPayload.count} publicaciones)`, 'success');
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-[13.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
              >
                <Download className="w-4 h-4 stroke-[2.3]" />
                <span>Descargar {pythonFilename}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void copyText(pythonPayload.pythonCode, 'py4', 'Código Python copiado')
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
              >
                {copiedId === 'py4' ? (
                  <Check className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Terminal className="w-4 h-4 text-emerald-400" />
                )}
                <span>Copiar código</span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 5: FACEBOOK MARKETPLACE */}
        {step === 5 && (
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-[20px] font-bold text-[#F4F6F9]">
                Paso 5 · Automatiza Facebook Marketplace
              </h2>
              <p className="text-[13.5px] text-[#98A1B0] mt-1">
                Lee las carpetas del Paso 4, abre tu sesión de Facebook sin guardar contraseñas, sube las fotos y llena cada anuncio evitando duplicados en <span className="font-mono text-[#D2D7E0]">publicados_fb.json</span>.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#111215] border border-[#282C35] rounded-xl p-4">
              <label className="block space-y-1">
                <span className="text-[11.5px] text-[#8E97A6]">Modo</span>
                <select
                  value={fbAuto ? 'auto' : 'manual'}
                  onChange={(e) => setFbAuto(e.target.value === 'auto')}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#F4F6F9]"
                >
                  <option value="manual">Revisar antes de publicar</option>
                  <option value="auto">Auto-publicar</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11.5px] text-[#8E97A6]">Precio en FB</span>
                <select
                  value={fbPriceMode}
                  onChange={(e) => setFbPriceMode(e.target.value === 'costo' ? 'costo' : 'venta')}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#F4F6F9]"
                >
                  <option value="venta">Precio 1 Venta ($)</option>
                  <option value="costo">Precio 1 Costo ($)</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11.5px] text-[#8E97A6]">Estado</span>
                <select
                  value={fbEstado}
                  onChange={(e) =>
                    setFbEstado(e.target.value as 'Nuevo' | 'Usado - Como nuevo' | 'Usado - Buen estado')
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#F4F6F9]"
                >
                  <option value="Nuevo">Nuevo</option>
                  <option value="Usado - Como nuevo">Usado - Como nuevo</option>
                  <option value="Usado - Buen estado">Usado - Buen estado</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11.5px] text-[#8E97A6]">Límite por tanda</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={fbLimite}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (Number.isFinite(v) && v >= 1 && v <= 200) setFbLimite(v);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] font-mono text-[#F4F6F9] tabular-nums"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11.5px] text-[#8E97A6]">Categoría</span>
                <input
                  type="text"
                  value={fbCategoria}
                  onChange={(e) => setFbCategoria(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#F4F6F9]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11.5px] text-[#8E97A6]">Ubicación (opcional)</span>
                <input
                  type="text"
                  value={fbUbicacion}
                  onChange={(e) => setFbUbicacion(e.target.value)}
                  placeholder="Ej. Caracas, Venezuela"
                  className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#F4F6F9] placeholder:text-[#5C6473]"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11.5px] text-[#8E97A6]">Pausa min</span>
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
                    className="w-full px-2 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] font-mono text-[#F4F6F9]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11.5px] text-[#8E97A6]">Pausa max</span>
                  <input
                    type="number"
                    min={10}
                    max={600}
                    value={fbPausaMax}
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10);
                      if (Number.isFinite(v) && v >= fbPausaMin + 5) setFbPausaMax(v);
                    }}
                    className="w-full px-2 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] font-mono text-[#F4F6F9]"
                  />
                </label>
              </div>

              <label className="flex items-end pb-2 gap-2 cursor-pointer text-[12.5px] text-[#D2D7E0]">
                <input
                  type="checkbox"
                  checked={fbRedondear}
                  onChange={(e) => setFbRedondear(e.target.checked)}
                  className="accent-[#33C6F4]"
                />
                <span>Redondear precio</span>
              </label>
            </div>

            <div className="bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-2.5 text-[12.5px]">
              <div className="text-[#98A1B0]">
                Guarda <span className="font-mono text-[#D2D7E0]">{fbPayload.filename}</span> dentro de{' '}
                <span className="font-mono text-[#D2D7E0]">{settings.carpetaDestinoNombre}/</span> y ejecuta en este orden:
              </div>
              {[
                { id: 'c1', label: '1. Instalar (una vez)', cmd: 'pip install playwright pillow && playwright install chromium', color: 'text-[#33C6F4]' },
                { id: 'c2', label: '2. Simular primero', cmd: `python ${fbPayload.filename} --dry-run`, color: 'text-amber-300' },
                { id: 'c3', label: '3. Publicar en FB', cmd: `python ${fbPayload.filename}`, color: 'text-emerald-400' },
              ].map((row) => (
                <div
                  key={row.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#16181D] border border-[#2C313C] rounded-lg px-3 py-2"
                >
                  <div className="min-w-0">
                    <span className="text-[11px] text-[#7D8798] mr-2">{row.label}:</span>
                    <code className={`font-mono text-[12px] ${row.color} break-all`}>{row.cmd}</code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(row.cmd, row.id, 'Comando copiado')}
                    className="text-[#8E97A6] hover:text-[#33C6F4] shrink-0 self-end sm:self-center"
                    aria-label={`Copiar ${row.label}`}
                  >
                    {copiedId === row.id ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => {
                  downloadTextFile(fbPayload.filename, fbPayload.pythonCode, 'text/x-python;charset=utf-8');
                  markDone(5);
                  notify(`Descargado ${fbPayload.filename}`, 'success');
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-[13.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
              >
                <Store className="w-4 h-4 stroke-[2.3]" />
                <span>Descargar {fbPayload.filename}</span>
              </button>
              <button
                type="button"
                onClick={() => void copyText(fbPayload.pythonCode, 'py5', 'Bot de Facebook copiado')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
              >
                {copiedId === 'py5' ? (
                  <Check className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>Copiar código</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('por_publicar')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]"
              >
                <FolderOpen className="w-4 h-4 text-[#33C6F4]" />
                <span>Ver cola Por publicar</span>
              </button>
            </div>
          </div>
        )}

        {/* Footer Navigation */}
        <div className="pt-4 border-t border-[#232730] flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={step <= 1}
            onClick={() => goTo(step - 1)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] disabled:opacity-35"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Anterior</span>
          </button>

          <span className="text-[12px] font-mono text-[#7D8798] tabular-nums">
            Paso {step} de 5
          </span>

          {step < 5 ? (
            <button
              type="button"
              onClick={() => {
                markDone(step);
                goTo(step + 1);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
            >
              <span>Siguiente paso</span>
              <ChevronRight className="w-4 h-4 stroke-[2.3]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                markDone(5);
                notify('Flujo de 5 pasos completado', 'success');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-500/40 hover:bg-emerald-500/25"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Marcar listo</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
