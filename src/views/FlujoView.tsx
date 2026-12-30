import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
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
  Filter,
  ImageOff,
  ShieldCheck,
} from 'lucide-react';
import type {
  CatalogSnapshot,
  EnrichedCatalogJson,
  LastPublishedMarker,
  NavSection,
} from '../types/catalog';
import { useCatalog } from '../context/CatalogContext';
import { LiveSyncPanel } from '../components/LiveSyncPanel';
import { PublishedLogCleaner } from '../components/PublishedLogCleaner';
import { parseCatalogPdf } from '../utils/pdfParser';
import {
  buildBrandStats,
  buildCarpetaUnificada,
  buildCombinedPhotoOrganizerFilename,
  buildCombinedPhotoOrganizerScript,
  buildExportFilename,
  buildExportJson,
  buildFacebookMarketplaceScript,
  buildPythonFilename,
  buildPythonScript,
  buildScraperFilename,
  buildScraperScript,
  buildUnavailableReportText,
  buildWindowsLauncherBat,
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
  marcaMode?: 'MARCAS' | 'TODAS' | 'SOLO_NUEVOS' | 'SOLO_CAMBIOS';
  selectedMarcas?: string[];
  fotosPorItem: number;
  fbAuto: boolean;
  fbAutoDefaultV2?: boolean;
  fbMasterMode?: boolean;
  fbPriceMode: 'venta' | 'costo';
  fbCategoria: string;
  fbEstado: 'Nuevo' | 'Usado - Como nuevo' | 'Usado - Buen estado';
  fbUbicacion: string;
  fbLimite: number;
  fbPausarCada?: number;
  fbPausaTandaMin?: number;
  fbPausaMin: number;
  fbPausaMax: number;
  fbRedondear: boolean;
  fbFormatoTitulo?: 'marca_espacio' | 'sin_marca' | 'codigo';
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
    publishedCodes,
    setItemsPublished,
    importPublishedCodes,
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
  const [marcaMode, setMarcaMode] = useState<'MARCAS' | 'TODAS' | 'SOLO_NUEVOS' | 'SOLO_CAMBIOS'>(() => {
    if (
      saved.marcaMode === 'TODAS' ||
      saved.marcaMode === 'SOLO_NUEVOS' ||
      saved.marcaMode === 'SOLO_CAMBIOS' ||
      saved.marcaMode === 'MARCAS'
    ) {
      return saved.marcaMode;
    }
    if (saved.marca === 'TODAS' || saved.marca === 'SOLO_NUEVOS' || saved.marca === 'SOLO_CAMBIOS') {
      return saved.marca;
    }
    return 'MARCAS';
  });
  const [selectedMarcas, setSelectedMarcas] = useState<string[]>(() => {
    if (Array.isArray(saved.selectedMarcas)) {
      const valid = saved.selectedMarcas.filter((m) => activeSnapshot.marcas.includes(m));
      if (valid.length > 0) return valid;
    }
    if (saved.marca && activeSnapshot.marcas.includes(saved.marca)) {
      return [saved.marca];
    }
    const def = activeSnapshot.marcas.includes('WABCO') ? 'WABCO' : activeSnapshot.marcas[0];
    return def ? [def] : [];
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
  const [fbMasterMode, setFbMasterMode] = useState<boolean>(saved.fbMasterMode ?? true);
  const [fbPriceMode, setFbPriceMode] = useState<'venta' | 'costo'>(saved.fbPriceMode ?? 'venta');
  const [fbCategoria, setFbCategoria] = useState<string>(saved.fbCategoria ?? 'Autopartes y accesorios');
  const [fbEstado, setFbEstado] = useState<'Nuevo' | 'Usado - Como nuevo' | 'Usado - Buen estado'>(
    saved.fbEstado ?? 'Nuevo'
  );
  const [fbUbicacion, setFbUbicacion] = useState<string>(saved.fbUbicacion ?? '');
  const [fbLimite, setFbLimite] = useState<number>(saved.fbLimite ?? 10);
  const [fbPausarCada, setFbPausarCada] = useState<number>(saved.fbPausarCada ?? 0);
  const [fbPausaTandaMin, setFbPausaTandaMin] = useState<number>(saved.fbPausaTandaMin ?? 10);
  const [fbPausaMin, setFbPausaMin] = useState<number>(saved.fbPausaMin ?? 25);
  const [fbPausaMax, setFbPausaMax] = useState<number>(saved.fbPausaMax ?? 55);
  const [fbRedondear, setFbRedondear] = useState<boolean>(saved.fbRedondear ?? true);
  const [fbFormatoTitulo, setFbFormatoTitulo] = useState<'marca_espacio' | 'sin_marca' | 'codigo'>(
    saved.fbFormatoTitulo ?? 'marca_espacio'
  );
  const fbLogInputRef = useRef<HTMLInputElement>(null);
  const [confirmMarkSelection, setConfirmMarkSelection] = useState(false);

  // Step 2 sub-filters (range & missing photos)
  const [onlyWithoutPhotos, setOnlyWithoutPhotos] = useState(false);
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');

  useEffect(() => {
    if (initialStep && initialStep >= 1 && initialStep <= 5) {
      setStep(initialStep);
      onClearInitialStep?.();
    }
  }, [initialStep, onClearInitialStep]);

  const persistedMarcaToken = useMemo(() => {
    if (marcaMode !== 'MARCAS') return marcaMode;
    return selectedMarcas.length === 1 ? selectedMarcas[0] : 'TODAS';
  }, [marcaMode, selectedMarcas]);

  useEffect(() => {
    try {
      const toSave: WizardPersistedState = {
        step,
        completed,
        marca: persistedMarcaToken,
        marcaMode,
        selectedMarcas,
        fotosPorItem,
        fbAuto,
        fbAutoDefaultV2: true,
        fbMasterMode,
        fbPriceMode,
        fbCategoria,
        fbEstado,
        fbUbicacion,
        fbLimite,
        fbPausarCada,
        fbPausaTandaMin,
        fbPausaMin,
        fbPausaMax,
        fbRedondear,
        fbFormatoTitulo,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
    } catch {
      // Ignore storage quota issues
    }
  }, [
    step,
    completed,
    persistedMarcaToken,
    marcaMode,
    selectedMarcas,
    fotosPorItem,
    fbAuto,
    fbMasterMode,
    fbPriceMode,
    fbCategoria,
    fbEstado,
    fbUbicacion,
    fbLimite,
    fbPausarCada,
    fbPausaTandaMin,
    fbPausaMin,
    fbPausaMax,
    fbRedondear,
    fbFormatoTitulo,
  ]);

  const markDone = (stepId: number) => {
    setCompleted((prev) => (prev.includes(stepId) ? prev : [...prev, stepId]));
  };

  const goTo = (nextStep: number) => {
    setStep(Math.max(1, Math.min(5, nextStep)));
  };

  const toggleMarca = (target: string) => {
    setMarcaMode('MARCAS');
    setSelectedMarcas((prev) =>
      prev.includes(target) ? prev.filter((m) => m !== target) : [...prev, target]
    );
  };

  const brandStats = useMemo(() => buildBrandStats(activeSnapshot.items), [activeSnapshot.items]);

  const wizardDiff = useMemo(() => {
    if (!previousSnapshot || previousSnapshot.id === activeSnapshot.id) return null;
    return compareCatalogs(previousSnapshot, activeSnapshot);
  }, [previousSnapshot, activeSnapshot]);

  const activeSelectedMarcas = useMemo(
    () => selectedMarcas.filter((m) => activeSnapshot.marcas.includes(m)),
    [selectedMarcas, activeSnapshot.marcas]
  );

  const isDiffMode = marcaMode === 'SOLO_CAMBIOS' || marcaMode === 'SOLO_NUEVOS';
  const effectiveMarcaLabel = useMemo(() => {
    if (marcaMode === 'SOLO_NUEVOS') return 'NUEVOS';
    if (marcaMode === 'SOLO_CAMBIOS') return 'CAMBIOS';
    if (marcaMode === 'TODAS') return 'TODAS';
    if (activeSelectedMarcas.length === 0) return 'NINGUNA';
    if (activeSelectedMarcas.length === 1) return activeSelectedMarcas[0];
    if (activeSelectedMarcas.length <= 3) return activeSelectedMarcas.join('_');
    return `${activeSelectedMarcas.length}_MARCAS`;
  }, [marcaMode, activeSelectedMarcas]);

  const displayMarcaLabel = useMemo(() => {
    if (marcaMode === 'SOLO_NUEVOS') return 'Solo nuevos y reingresos';
    if (marcaMode === 'SOLO_CAMBIOS') return 'Solo cambios disponibles';
    if (marcaMode === 'TODAS') return 'TODAS';
    if (activeSelectedMarcas.length === 0) return 'Sin marcas seleccionadas';
    if (activeSelectedMarcas.length <= 3) return activeSelectedMarcas.join(', ');
    return `${activeSelectedMarcas.length} marcas (${activeSelectedMarcas.slice(0, 2).join(', ')} +${activeSelectedMarcas.length - 2})`;
  }, [marcaMode, activeSelectedMarcas]);

  const fbMarcaFilter = useMemo(() => {
    if (isDiffMode || marcaMode === 'TODAS') return 'TODAS';
    if (activeSelectedMarcas.length === 0) return 'TODAS';
    return activeSelectedMarcas.join(',');
  }, [isDiffMode, marcaMode, activeSelectedMarcas]);

  const baseBrandItems = useMemo(() => {
    if (marcaMode === 'SOLO_NUEVOS') {
      if (!wizardDiff) return [];
      return wizardDiff.entries
        .filter((e) => (e.status === 'nuevo' || e.status === 'reingreso') && e.next)
        .map((e) => e.next!);
    }
    if (marcaMode === 'SOLO_CAMBIOS') {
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
    if (marcaMode === 'TODAS') return activeSnapshot.items;
    const set = new Set(activeSelectedMarcas);
    return activeSnapshot.items.filter((i) => set.has(i.marca));
  }, [activeSnapshot.items, marcaMode, activeSelectedMarcas, wizardDiff]);

  const indexedBaseItems = useMemo(
    () =>
      baseBrandItems.map((item, idx) => ({
        item,
        pos: idx + 1,
        id: padId(idx + 1),
        photoCount: photosByCodigo.get(item.codigo.trim().toUpperCase())?.length ?? 0,
      })),
    [baseBrandItems, photosByCodigo]
  );

  const missingPhotosInBaseCount = useMemo(
    () => indexedBaseItems.filter((e) => e.photoCount === 0).length,
    [indexedBaseItems]
  );

  const parsedRangeStart = rangeStart.trim() ? Math.max(1, parseInt(rangeStart, 10) || 1) : null;
  const parsedRangeEnd = rangeEnd.trim() ? Math.max(1, parseInt(rangeEnd, 10) || indexedBaseItems.length) : null;
  const hasRangeFilter = parsedRangeStart !== null || parsedRangeEnd !== null;
  const hasSubFilter = onlyWithoutPhotos || hasRangeFilter;

  const filteredEntries = useMemo(() => {
    let list = indexedBaseItems;
    if (parsedRangeStart !== null || parsedRangeEnd !== null) {
      const start = parsedRangeStart ?? 1;
      const end = parsedRangeEnd ?? indexedBaseItems.length;
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      list = list.filter((e) => e.pos >= lo && e.pos <= hi);
    }
    if (onlyWithoutPhotos) {
      list = list.filter((e) => e.photoCount === 0);
    }
    return list;
  }, [indexedBaseItems, parsedRangeStart, parsedRangeEnd, onlyWithoutPhotos]);

  const brandItems = useMemo(() => filteredEntries.map((e) => e.item), [filteredEntries]);
  const brandItemIds = useMemo(() => filteredEntries.map((e) => e.id), [filteredEntries]);
  const currentSelectionCodes = useMemo(
    () => new Set(brandItems.map((i) => i.codigo.trim().toUpperCase()).filter(Boolean)),
    [brandItems]
  );

  const unavailableInWizard = useMemo(() => {
    if (!wizardDiff) return [];
    return wizardDiff.entries.filter((e) => e.status === 'eliminado' || e.status === 'agotado');
  }, [wizardDiff]);

  const itemsMissingPhotos = useMemo(
    () => filteredEntries.filter((e) => e.photoCount === 0),
    [filteredEntries]
  );

  const itemsWithPhotosCount = filteredEntries.length - itemsMissingPhotos.length;

  const subFilterLabel = useMemo(() => {
    const parts: string[] = [];
    if (hasRangeFilter) {
      const start = parsedRangeStart ?? 1;
      const end = parsedRangeEnd ?? indexedBaseItems.length;
      parts.push(`#${Math.min(start, end)}–#${Math.max(start, end)}`);
    }
    if (onlyWithoutPhotos) parts.push('solo sin fotos');
    return parts.join(' · ');
  }, [hasRangeFilter, parsedRangeStart, parsedRangeEnd, indexedBaseItems.length, onlyWithoutPhotos]);

  const clearSubFilters = () => {
    setOnlyWithoutPhotos(false);
    setRangeStart('');
    setRangeEnd('');
  };

  const brandPublishedCount = useMemo(() => {
    let count = 0;
    for (const item of brandItems) {
      const key = item.codigo.trim().toUpperCase();
      if (key && publishedCodes.has(key)) count += 1;
    }
    return count;
  }, [brandItems, publishedCodes]);

  const pendingBrandCount = Math.max(0, brandItems.length - brandPublishedCount);
  const brandPublishedPct =
    brandItems.length > 0 ? Math.round((brandPublishedCount / brandItems.length) * 100) : 0;

  const handleImportFbLog = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
      setConfirmMarkSelection(false);
      notify(`Se sincronizaron ${imported} publicaciones desde ${file.name}`, 'success');
    } catch {
      notify('No se pudo leer publicados_fb.json. Verifica que sea JSON válido.', 'error');
    }
  };

  const handleConfirmMarkSelectionPublished = () => {
    const count = setItemsPublished(brandItems, true);
    setConfirmMarkSelection(false);
    if (count > 0) {
      notify(`Se marcaron ${count} repuestos de "${displayMarcaLabel}" como publicados`, 'success');
    }
  };

  const exportPayload = useMemo(() => {
    return buildExportJson(brandItems, {
      fecha_catalogo: activeSnapshot.fecha_catalogo,
      factor_venta: factor,
      marca: effectiveMarcaLabel,
      photosByCodigo,
      ids: hasSubFilter ? brandItemIds : undefined,
    });
  }, [brandItems, brandItemIds, hasSubFilter, activeSnapshot.fecha_catalogo, factor, effectiveMarcaLabel, photosByCodigo]);

  const scraperScript = useMemo(() => {
    return buildScraperScript(brandItems, {
      fecha_catalogo: activeSnapshot.fecha_catalogo,
      factor_venta: factor,
      marca: effectiveMarcaLabel,
      fotos_por_item: fotosPorItem,
      ids: hasSubFilter ? brandItemIds : undefined,
    });
  }, [brandItems, brandItemIds, hasSubFilter, activeSnapshot.fecha_catalogo, factor, effectiveMarcaLabel, fotosPorItem]);

  const scraperFilename = buildScraperFilename(effectiveMarcaLabel);
  const jsonFilename = buildExportFilename(effectiveMarcaLabel);
  const pythonFilename = buildPythonFilename(effectiveMarcaLabel);
  const combinedFilename = buildCombinedPhotoOrganizerFilename(effectiveMarcaLabel);

  const combinedPayload = useMemo(() => {
    return buildCombinedPhotoOrganizerScript(brandItems, {
      fecha_catalogo: activeSnapshot.fecha_catalogo,
      factor_venta: factor,
      marca: effectiveMarcaLabel,
      fotos_por_item: fotosPorItem,
      carpeta_destino: settings.carpetaDestinoNombre,
      nota_publicacion: settings.notaPublicacion,
      ids: hasSubFilter ? brandItemIds : undefined,
    });
  }, [
    brandItems,
    brandItemIds,
    hasSubFilter,
    activeSnapshot.fecha_catalogo,
    factor,
    effectiveMarcaLabel,
    fotosPorItem,
    settings.carpetaDestinoNombre,
    settings.notaPublicacion,
  ]);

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
      pausar_cada: fbPausarCada,
      pausa_tanda_min: fbPausaTandaMin,
      pausa_min_seg: fbPausaMin,
      pausa_max_seg: fbPausaMax,
      redondear_precio: fbRedondear,
      factor_venta: factor,
      formato_titulo: fbFormatoTitulo,
      maestro: fbMasterMode,
    });
  }, [
    fbMarcaFilter,
    fbMasterMode,
    settings.carpetaDestinoNombre,
    settings.notaPublicacion,
    fbAuto,
    fbPriceMode,
    fbCategoria,
    fbEstado,
    fbUbicacion,
    fbLimite,
    fbPausarCada,
    fbPausaTandaMin,
    fbPausaMin,
    fbPausaMax,
    fbRedondear,
    fbFormatoTitulo,
    factor,
  ]);

  const launcherPayload = useMemo(() => {
    return buildWindowsLauncherBat({
      combinedScript: combinedFilename,
      step4Script: pythonFilename,
      jsonFilename,
      step5Script: fbPayload.filename,
      autoReplyScript: 'bot_respuestas_fb.py',
      carpetaDestino: settings.carpetaDestinoNombre,
    });
  }, [combinedFilename, pythonFilename, jsonFilename, fbPayload.filename, settings.carpetaDestinoNombre]);

  const copyText = async (text: string, id: string, message: string) => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedId(id);
      notify(message, 'success');
      setTimeout(() => setCopiedId(null), 1800);
    } else {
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
        const defMarca = result.marcas.includes('WABCO') ? 'WABCO' : result.marcas[0];
        setMarcaMode('MARCAS');
        setSelectedMarcas([defMarca]);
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
      setMarcaMode('MARCAS');
      setSelectedMarcas(['WABCO']);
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

  const sampleFolderPreview = filteredEntries.slice(0, 3).map((entry) => {
    const saleUsd = calcSalePrice(entry.item.precio_1_dolares, factor);
    return `${buildCarpetaUnificada(entry.id, entry.item.marca, entry.item.item)} - $${saleUsd.toFixed(2)}`;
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
                Paso 2 · Elige una o varias marcas y confirma la fórmula
              </h2>
              <p className="text-[13.5px] text-[#98A1B0] mt-1">
                Puedes marcar varias marcas a la vez o elegir todas; esta selección se aplicará en los pasos 3, 4 y 5.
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

            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-2 flex-1 min-w-0">
                  <span className="text-[12px] text-[#98A1B0] block">¿Qué deseas procesar?</span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setMarcaMode('MARCAS')}
                      className={`px-3 py-2 rounded-lg text-[12.5px] font-medium border transition-colors whitespace-nowrap ${
                        marcaMode === 'MARCAS'
                          ? 'bg-[#33C6F4]/15 border-[#33C6F4] text-[#F4F6F9]'
                          : 'bg-[#111215] border-[#282C35] text-[#9BA5B5] hover:border-[#3E4554] hover:text-[#F4F6F9]'
                      }`}
                    >
                      Elegir marcas ({activeSelectedMarcas.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMarcaMode('TODAS')}
                      className={`px-3 py-2 rounded-lg text-[12.5px] font-medium border transition-colors whitespace-nowrap ${
                        marcaMode === 'TODAS'
                          ? 'bg-[#33C6F4]/15 border-[#33C6F4] text-[#F4F6F9]'
                          : 'bg-[#111215] border-[#282C35] text-[#9BA5B5] hover:border-[#3E4554] hover:text-[#F4F6F9]'
                      }`}
                    >
                      Todas ({activeSnapshot.totalItems})
                    </button>
                    {wizardDiff && (
                      <>
                        <button
                          type="button"
                          onClick={() => setMarcaMode('SOLO_NUEVOS')}
                          className={`px-3 py-2 rounded-lg text-[12.5px] font-medium border transition-colors whitespace-nowrap ${
                            marcaMode === 'SOLO_NUEVOS'
                              ? 'bg-[#33C6F4]/15 border-[#33C6F4] text-[#F4F6F9]'
                              : 'bg-[#111215] border-[#282C35] text-[#9BA5B5] hover:border-[#3E4554] hover:text-[#F4F6F9]'
                          }`}
                        >
                          ★ Solo nuevos ({wizardDiff.nuevos + wizardDiff.reingresos})
                        </button>
                        <button
                          type="button"
                          onClick={() => setMarcaMode('SOLO_CAMBIOS')}
                          className={`px-3 py-2 rounded-lg text-[12.5px] font-medium border transition-colors whitespace-nowrap ${
                            marcaMode === 'SOLO_CAMBIOS'
                              ? 'bg-[#33C6F4]/15 border-[#33C6F4] text-[#F4F6F9]'
                              : 'bg-[#111215] border-[#282C35] text-[#9BA5B5] hover:border-[#3E4554] hover:text-[#F4F6F9]'
                          }`}
                        >
                          ★ Solo cambios (
                          {
                            wizardDiff.entries.filter(
                              (e) =>
                                e.status !== 'sin_cambios' &&
                                e.status !== 'eliminado' &&
                                e.status !== 'agotado'
                            ).length
                          }
                          )
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <label className="block space-y-1.5 sm:w-44 shrink-0">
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
                    className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[#33C6F4] font-mono text-[14px] tabular-nums focus:outline-none focus:border-[#33C6F4]"
                  />
                </label>
              </div>

              {marcaMode === 'MARCAS' && (
                <div className="bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <span className="text-[#9BA5B5]">
                      Seleccionadas:{' '}
                      <strong className="text-[#F4F6F9]">{displayMarcaLabel}</strong>
                      {' · '}
                      <span className="font-mono text-[#33C6F4] tabular-nums">{brandItems.length}</span>{' '}
                      repuestos
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedMarcas(brandStats.map((b) => b.marca))}
                        className="px-2.5 py-1 rounded-md text-[11.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]/60"
                      >
                        Marcar todas
                      </button>
                      <button
                        type="button"
                        disabled={activeSelectedMarcas.length === 0}
                        onClick={() => setSelectedMarcas([])}
                        className="px-2.5 py-1 rounded-md text-[11.5px] font-medium text-[#9BA5B5] bg-[#1B1E24] border border-[#2C313C] hover:text-[#F4F6F9] disabled:opacity-40"
                      >
                        Limpiar
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[260px] overflow-y-auto pr-1">
                    {brandStats.map((b) => {
                      const checked = activeSelectedMarcas.includes(b.marca);
                      return (
                        <button
                          key={b.marca}
                          type="button"
                          onClick={() => toggleMarca(b.marca)}
                          aria-pressed={checked}
                          className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-left transition-colors ${
                            checked
                              ? 'bg-[#33C6F4]/12 border-[#33C6F4]/70 text-[#F4F6F9]'
                              : 'bg-[#16181D] border-[#262A34] text-[#C8D0DC] hover:border-[#3E4554]'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                              checked
                                ? 'bg-[#33C6F4] border-[#33C6F4] text-[#0B0D11]'
                                : 'border-[#434B5C] bg-[#111215]'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[12.5px] font-semibold truncate">{b.marca}</span>
                            <span className="block text-[11px] font-mono text-[#8E97A6] tabular-nums">
                              {b.count} ítems · prom. ${b.avgP1.toFixed(2)}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {activeSelectedMarcas.length === 0 && (
                    <p className="text-[12px] text-amber-300">
                      Selecciona al menos una marca para continuar al Paso 3.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Recorte opcional de tanda (rango o solo sin fotos) */}
            {baseBrandItems.length > 0 && (
              <div className="bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#F4F6F9]">
                    <Filter className="w-4 h-4 text-[#33C6F4]" />
                    <span>Recortar tanda (opcional — conserva el número original)</span>
                  </div>
                  <div className="text-[12px] font-mono tabular-nums text-[#9BA5B5]">
                    <span className="text-[#33C6F4] font-semibold">{brandItems.length}</span> de {baseBrandItems.length} ítems en esta tanda
                    {missingPhotosInBaseCount > 0 && (
                      <span className="text-amber-300"> · {missingPhotosInBaseCount} sin fotos</span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="inline-flex items-center gap-1.5 text-[12px] text-[#9BA5B5]">
                    <span>Del #</span>
                    <input
                      type="number"
                      min={1}
                      max={baseBrandItems.length}
                      value={rangeStart}
                      onChange={(e) => setRangeStart(e.target.value)}
                      placeholder="1"
                      className="w-16 px-2 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12px] font-mono text-[#F4F6F9] placeholder:text-[#5C6473] tabular-nums focus:outline-none focus:border-[#33C6F4]"
                    />
                    <span>al #</span>
                    <input
                      type="number"
                      min={1}
                      max={baseBrandItems.length}
                      value={rangeEnd}
                      onChange={(e) => setRangeEnd(e.target.value)}
                      placeholder={String(baseBrandItems.length)}
                      className="w-16 px-2 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12px] font-mono text-[#F4F6F9] placeholder:text-[#5C6473] tabular-nums focus:outline-none focus:border-[#33C6F4]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setOnlyWithoutPhotos((v) => !v)}
                    aria-pressed={onlyWithoutPhotos}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-colors ${
                      onlyWithoutPhotos
                        ? 'bg-amber-500/15 border-amber-400/70 text-amber-200'
                        : 'bg-[#16181D] border-[#2C313C] text-[#C8D0DC] hover:border-amber-400/50'
                    }`}
                  >
                    <ImageOff className="w-3.5 h-3.5" />
                    <span>Solo sin fotos ({missingPhotosInBaseCount})</span>
                  </button>

                  {hasSubFilter && (
                    <button
                      type="button"
                      onClick={clearSubFilters}
                      className="px-2.5 py-1.5 rounded-lg text-[12px] text-[#9BA5B5] bg-[#1B1E24] border border-[#2C313C] hover:text-[#F4F6F9]"
                    >
                      Quitar filtro
                    </button>
                  )}
                </div>

                {hasSubFilter && (
                  <p className="text-[11.5px] text-[#8E97A6]">
                    Ejemplo: si antes te fallaron las publicaciones <span className="font-mono text-[#D2D7E0]">297 al 327</span>, escribe <span className="font-mono text-[#D2D7E0]">297</span> y <span className="font-mono text-[#D2D7E0]">327</span>. Los Pasos 3 y 4 conservarán esos mismos números de carpeta.
                  </p>
                )}
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-[#282C35] bg-[#111215]">
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr className="border-b border-[#232730] text-[11px] uppercase tracking-wider text-[#7D8798] bg-[#1B1E24]">
                    <th className="py-2.5 px-3 font-medium">#</th>
                    <th className="py-2.5 px-3 font-medium">Código</th>
                    {(marcaMode !== 'MARCAS' || activeSelectedMarcas.length > 1) && (
                      <th className="py-2.5 px-3 font-medium">Marca</th>
                    )}
                    <th className="py-2.5 px-3 font-medium">Producto</th>
                    <th className="py-2.5 px-3 font-medium text-right">Fotos</th>
                    <th className="py-2.5 px-3 font-medium text-right">Precio 1 ($)</th>
                    <th className="py-2.5 px-3.5 font-medium text-right">Venta (×{factor.toFixed(2)})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D2129]">
                  {filteredEntries.slice(0, 6).map((entry) => {
                    const it = entry.item;
                    return (
                      <tr key={`${entry.id}-${it.codigo}`}>
                        <td className="py-2.5 px-3 font-mono text-[#7D8798] tabular-nums whitespace-nowrap">
                          {entry.id}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#D2D7E0] whitespace-nowrap">
                          {it.codigo}
                        </td>
                        {(marcaMode !== 'MARCAS' || activeSelectedMarcas.length > 1) && (
                          <td className="py-2.5 px-3 text-[#33C6F4] text-[11.5px] font-medium whitespace-nowrap">
                            {it.marca}
                          </td>
                        )}
                        <td className="py-2.5 px-3 text-[#F4F6F9]">{it.item}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-[11.5px] tabular-nums whitespace-nowrap">
                          {entry.photoCount > 0 ? (
                            <span className="text-emerald-400">{entry.photoCount}</span>
                          ) : (
                            <span className="text-amber-300">0</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[#98A1B0] tabular-nums whitespace-nowrap">
                          {formatMoney(it.precio_1_dolares, '$')}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                          {formatMoney(calcSalePrice(it.precio_1_dolares, factor), '$')}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredEntries.length === 0 && (
                    <tr>
                      <td
                        colSpan={marcaMode !== 'MARCAS' || activeSelectedMarcas.length > 1 ? 7 : 6}
                        className="py-6 px-3.5 text-center text-[#8E97A6]"
                      >
                        No hay repuestos en la selección o filtro actual.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {filteredEntries.length > 6 && (
                <div className="px-3.5 py-2 border-t border-[#232730] text-[11.5px] text-[#7D8798]">
                  Mostrando 6 de {filteredEntries.length} repuestos ({displayMarcaLabel}
                  {subFilterLabel ? ` · ${subFilterLabel}` : ''}).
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
                Paso 3 · Extrae las fotos HD de Mercado Libre
              </h2>
              <p className="text-[13.5px] text-[#98A1B0] mt-1">
                Copia o descarga el script para <strong className="text-[#F4F6F9]">{displayMarcaLabel}</strong>
                {subFilterLabel ? (
                  <span className="text-[#33C6F4] font-mono text-[12.5px]"> ({subFilterLabel})</span>
                ) : null}{' '}
                ({brandItems.length} ítems), ejecútalo en la consola de Mercado Libre y vuelve a subir el JSON descargado.
              </p>
            </div>

            {hasSubFilter && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#141A24] border border-[#33C6F4]/35 rounded-lg px-3.5 py-2 text-[12px] text-[#C8D0DC]">
                <span>
                  Filtro activo: <strong className="text-[#33C6F4]">{subFilterLabel}</strong> · El script solo buscará estos{' '}
                  <strong className="text-[#F4F6F9]">{brandItems.length}</strong> repuestos conservando su número original.
                </span>
                <button
                  type="button"
                  onClick={clearSubFilters}
                  className="text-[11.5px] text-[#33C6F4] hover:underline shrink-0"
                >
                  Quitar filtro
                </button>
              </div>
            )}

            {/* Atajo Todo-en-Uno Python (sin F12) */}
            <div className="bg-[#121922] border border-[#33C6F4]/40 rounded-xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-[#F4F6F9]">
                    <Terminal className="w-4 h-4 text-[#33C6F4]" />
                    <span>Opción rápida (sin F12): Script Python Todo-en-Uno (Paso 3 + 4)</span>
                  </div>
                  <p className="text-[12px] text-[#9BA5B5]">
                    Ahora busca fotos directo en la web <strong className="text-[#F4F6F9]">sin login ni captcha de Mercado Libre</strong>, crea todas las carpetas, genera <span className="font-mono text-[#D2D7E0]">{jsonFilename}</span> y arma <span className="font-mono text-[#D2D7E0]">revisar_fotos.html</span> en una sola corrida.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    downloadTextFile(combinedPayload.filename, combinedPayload.pythonCode, 'text/x-python;charset=utf-8');
                    markDone(3);
                    markDone(4);
                    notify(`Descargado ${combinedPayload.filename} (${combinedPayload.count} ítems)`, 'success');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90 shrink-0 self-start sm:self-center"
                >
                  <Download className="w-4 h-4 stroke-[2.3]" />
                  <span>Descargar {combinedPayload.filename}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[12px]">
                <div className="flex items-center justify-between gap-2 bg-[#16181D] border border-[#2C313C] rounded-lg px-3 py-2">
                  <div className="min-w-0">
                    <span className="text-[10.5px] text-emerald-300 block">Normal (directo sin captcha):</span>
                    <code className="font-mono text-emerald-400 break-all">
                      python {combinedPayload.filename}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(`python ${combinedPayload.filename}`, 'cmd34', 'Comando copiado')}
                    className="text-[#8E97A6] hover:text-[#33C6F4] shrink-0"
                    aria-label="Copiar comando todo-en-uno"
                  >
                    {copiedId === 'cmd34' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 bg-[#16181D] border border-[#2C313C] rounded-lg px-3 py-2">
                  <div className="min-w-0">
                    <span className="text-[10.5px] text-[#8E97A6] block">Solo carpetas que quedaron en 0:</span>
                    <code className="font-mono text-[#33C6F4] break-all">
                      python {combinedPayload.filename} --solo-sin-fotos
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(`python ${combinedPayload.filename} --solo-sin-fotos`, 'cmd34_sf', 'Comando copiado')}
                    className="text-[#8E97A6] hover:text-[#33C6F4] shrink-0"
                    aria-label="Copiar comando solo sin fotos"
                  >
                    {copiedId === 'cmd34_sf' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 bg-[#16181D] border border-[#2C313C] rounded-lg px-3 py-2">
                  <div className="min-w-0">
                    <span className="text-[10.5px] text-[#8E97A6] block">Reemplazar todas las fotos en HD:</span>
                    <code className="font-mono text-[#D2D7E0] break-all">
                      python {combinedPayload.filename} --reemplazar-fotos
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(`python ${combinedPayload.filename} --reemplazar-fotos`, 'cmd34_rep', 'Comando copiado')}
                    className="text-[#8E97A6] hover:text-[#33C6F4] shrink-0"
                    aria-label="Copiar comando reemplazar fotos"
                  >
                    {copiedId === 'cmd34_rep' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#F4F6F9]">
                    <FileCode2 className="w-4 h-4 text-[#33C6F4]" />
                    <span>3A. Método clásico (JS en navegador)</span>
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

                <div className="space-y-2 pt-1">
                  <a
                    href="https://listado.mercadolibre.com.ve/compra#D[A:compra]"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      void copyText(
                        scraperScript,
                        'js_open',
                        `Script copiado (${brandItems.length} ítems) — pega en F12 → Console`
                      )
                    }
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90 transition-opacity whitespace-nowrap"
                  >
                    {copiedId === 'js_open' ? (
                      <Check className="w-4 h-4 stroke-[2.5]" />
                    ) : (
                      <ExternalLink className="w-4 h-4 stroke-[2.3]" />
                    )}
                    <span>
                      {copiedId === 'js_open'
                        ? 'Copiado · Abriendo Mercado Libre'
                        : 'Copiar y abrir Mercado Libre'}
                    </span>
                  </a>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(scraperScript, 'js', `Script JS copiado (${brandItems.length} ítems)`)
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4] whitespace-nowrap"
                    >
                      {copiedId === 'js' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#33C6F4]" />
                      )}
                      <span>{copiedId === 'js' ? 'Copiado' : 'Solo copiar JS'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        downloadTextFile(scraperFilename, scraperScript, 'text/javascript;charset=utf-8');
                        notify(`Descargado ${scraperFilename}`, 'success');
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 text-[#33C6F4]" />
                      <span>Descargar .js</span>
                    </button>
                  </div>

                  <p className="text-[11.5px] text-[#7F899B] leading-relaxed">
                    Si Chrome bloquea pegar, escribe <span className="font-mono text-[#D2D7E0]">allow pasting</span> y pulsa Enter. Esta versión busca en <span className="text-[#C8D0DC]">HD original (D_NQ_NP_ / -O)</span>, reintenta si Mercado Libre limita peticiones y simplifica títulos largos si no aparecen fotos.
                  </p>
                </div>
              </div>

              <div className="bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#F4F6F9]">
                    <Upload className="w-4 h-4 text-emerald-400" />
                    <span>3B. Subir JSON descargado</span>
                  </div>
                  <span className="font-mono text-[11.5px] tabular-nums">
                    <span className="text-emerald-400">{itemsWithPhotosCount} con fotos</span>
                    {itemsMissingPhotos.length > 0 && (
                      <span className="text-amber-300"> · {itemsMissingPhotos.length} sin</span>
                    )}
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
                    <span>{itemsWithPhotosCount} repuestos ({displayMarcaLabel}) ya tienen fotos listas.</span>
                  </div>
                )}

                {itemsWithPhotosCount > 0 && itemsMissingPhotos.length > 0 && (
                  <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 space-y-2">
                    <div className="flex items-start gap-2 text-[12px] text-amber-200">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Faltan fotos en <strong>{itemsMissingPhotos.length}</strong> repuesto(s):
                      </span>
                    </div>
                    <ul className="text-[11px] font-mono text-amber-100/85 space-y-0.5 pl-6 max-h-24 overflow-y-auto">
                      {itemsMissingPhotos.slice(0, 6).map((e) => (
                        <li key={e.id} className="truncate">
                          [{e.id}] {e.item.item}
                        </li>
                      ))}
                      {itemsMissingPhotos.length > 6 && (
                        <li className="text-amber-300/80">... y {itemsMissingPhotos.length - 6} más</li>
                      )}
                    </ul>
                    {!onlyWithoutPhotos && (
                      <button
                        type="button"
                        onClick={() => {
                          setOnlyWithoutPhotos(true);
                          notify(`Filtrado: solo ${itemsMissingPhotos.length} ítems sin fotos`, 'info');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11.5px] font-semibold text-[#0B0D11] bg-amber-400 hover:bg-amber-300"
                      >
                        <ImageOff className="w-3.5 h-3.5" />
                        <span>Filtrar solo los {itemsMissingPhotos.length} sin fotos y reintentar</span>
                      </button>
                    )}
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
                  {settings.carpetaDestinoNombre}/
                  {marcaMode === 'MARCAS' && activeSelectedMarcas.length === 1
                    ? activeSelectedMarcas[0].replace(/[^A-Z0-9]+/gi, '_')
                    : '<MARCA>'}
                  /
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

            <div className="bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-3">
              <div className="text-[12px] text-[#98A1B0]">
                Coloca <span className="font-mono text-[#D2D7E0]">{pythonFilename}</span> en la misma carpeta que <span className="font-mono text-[#D2D7E0]">{jsonFilename}</span> y elige el modo:
              </div>

              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#16181D] border border-[#2C313C] rounded-lg px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#8E97A6]">Normal (baja faltantes y salta las que ya existen):</div>
                    <code className="font-mono text-[12.5px] text-emerald-400 break-all">
                      python {pythonFilename} {jsonFilename}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        `python ${pythonFilename} ${jsonFilename}`,
                        'cmd4',
                        'Comando normal copiado'
                      )
                    }
                    className="text-[#8E97A6] hover:text-[#33C6F4] shrink-0 self-end sm:self-center"
                    aria-label="Copiar comando normal"
                  >
                    {copiedId === 'cmd4' ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#16181D] border border-[#33C6F4]/35 rounded-lg px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#33C6F4]">Mejorar a HD (re-descarga y reemplaza fotos viejas de baja calidad):</div>
                    <code className="font-mono text-[12.5px] text-[#33C6F4] break-all">
                      python {pythonFilename} {jsonFilename} --reemplazar-fotos
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        `python ${pythonFilename} ${jsonFilename} --reemplazar-fotos`,
                        'cmd4_hd',
                        'Comando HD (--reemplazar-fotos) copiado'
                      )
                    }
                    className="text-[#8E97A6] hover:text-[#33C6F4] shrink-0 self-end sm:self-center"
                    aria-label="Copiar comando HD"
                  >
                    {copiedId === 'cmd4_hd' ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <p className="text-[11.5px] text-[#8E97A6] leading-relaxed">
                Prueba primero <span className="font-mono text-[#D2D7E0]">D_NQ_NP_ / -O</span> (HD original), cae a <span className="font-mono text-[#D2D7E0]">2X -F</span> si falla, genera el archivo visual <span className="font-mono text-emerald-300">revisar_fotos.html</span> dentro de <span className="font-mono text-[#D2D7E0]">{settings.carpetaDestinoNombre}/</span> para verificar las fotos con doble clic, y al final lista cualquier carpeta con <strong className="text-amber-300">0 fotos</strong>.
              </p>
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

            <div className="bg-[#111215] border border-[#282C35] rounded-xl divide-y divide-[#232730]">
              {/* Grupo 1: Datos del anuncio */}
              <div className="p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-[12px] font-semibold text-[#E2E8F0]">
                    1. Datos de cada publicación
                  </div>
                  <label className="inline-flex items-center gap-2 text-[12px] text-[#33C6F4] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fbMasterMode}
                      onChange={(e) => setFbMasterMode(e.target.checked)}
                      className="accent-[#33C6F4]"
                    />
                    <span>Script maestro único (paso5_publicar_fb.py para todas las marcas)</span>
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11.5px] text-[#9BA5B5]">Modo</span>
                    <select
                      value={fbAuto ? 'auto' : 'manual'}
                      onChange={(e) => setFbAuto(e.target.value === 'auto')}
                      className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#F4F6F9]"
                    >
                      <option value="auto">Auto-publicar</option>
                      <option value="manual">Revisar antes de publicar</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11.5px] text-[#9BA5B5]">Precio en FB</span>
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
                    <span className="text-[11.5px] text-[#9BA5B5]">Estado</span>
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
                    <span className="text-[11.5px] text-[#9BA5B5]">Categoría</span>
                    <input
                      type="text"
                      value={fbCategoria}
                      onChange={(e) => setFbCategoria(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#F4F6F9]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11.5px] text-[#9BA5B5]">Ubicación (opcional)</span>
                    <input
                      type="text"
                      value={fbUbicacion}
                      onChange={(e) => setFbUbicacion(e.target.value)}
                      placeholder="Ej. Caracas, Venezuela"
                      className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#F4F6F9] placeholder:text-[#5C6473]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11.5px] text-[#9BA5B5]">Formato del título (sin paréntesis)</span>
                    <select
                      value={fbFormatoTitulo}
                      onChange={(e) =>
                        setFbFormatoTitulo(
                          e.target.value as 'marca_espacio' | 'sin_marca' | 'codigo'
                        )
                      }
                      className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#F4F6F9]"
                    >
                      <option value="marca_espacio">Nombre + marca (sin paréntesis)</option>
                      <option value="sin_marca">Solo nombre del repuesto (marca en descripción)</option>
                      <option value="codigo">Nombre + marca + código (anti-duplicados)</option>
                    </select>
                  </label>

                  <label className="flex items-end pb-2 gap-2 cursor-pointer text-[12.5px] text-[#D2D7E0]">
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

              {/* Grupo 2: Ritmo y pausas */}
              <div className="p-4 space-y-4">
                <div className="text-[12px] font-semibold text-[#E2E8F0]">
                  2. Ritmo y pausas (para evitar bloqueos)
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {/* Pausa corta en segundos */}
                  <div className="space-y-2">
                    <div>
                      <div className="text-[12.5px] font-medium text-[#F4F6F9]">
                        Espera entre un anuncio y otro
                      </div>
                      <p className="text-[11.5px] text-[#8E97A6]">
                        Pausa corta al azar en <strong className="text-[#D2D7E0]">segundos</strong>.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block space-y-1">
                        <span className="text-[11px] text-[#9BA5B5]">Mínimo (seg)</span>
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
                          className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] font-mono text-[#F4F6F9] tabular-nums"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] text-[#9BA5B5]">Máximo (seg)</span>
                        <input
                          type="number"
                          min={10}
                          max={600}
                          value={fbPausaMax}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            if (Number.isFinite(v) && v >= fbPausaMin + 5) setFbPausaMax(v);
                          }}
                          className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] font-mono text-[#F4F6F9] tabular-nums"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Descanso largo por tandas en minutos */}
                  <div className="space-y-2 lg:border-l lg:border-[#232730] lg:pl-4">
                    <div>
                      <div className="text-[12.5px] font-medium text-[#F4F6F9]">
                        Descanso largo por tandas
                      </div>
                      <p className="text-[11.5px] text-[#8E97A6]">
                        Cada X anuncios, para unos <strong className="text-[#D2D7E0]">minutos</strong> y vuelve.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block space-y-1">
                        <span className="text-[11px] text-[#9BA5B5]">Cada (anuncios)</span>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          value={fbPausarCada}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            if (Number.isFinite(v) && v >= 0 && v <= 200) setFbPausarCada(v);
                          }}
                          className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] font-mono text-[#F4F6F9] tabular-nums"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] text-[#9BA5B5]">Descanso (min)</span>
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
                          className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] font-mono text-[#F4F6F9] tabular-nums disabled:opacity-45"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Total de la sesión */}
                  <div className="space-y-2 lg:border-l lg:border-[#232730] lg:pl-4">
                    <div>
                      <div className="text-[12.5px] font-medium text-[#F4F6F9]">
                        Límite de esta sesión
                      </div>
                      <p className="text-[11.5px] text-[#8E97A6]">
                        Pon <strong className="text-[#D2D7E0]">0</strong> para publicar todas las pendientes.
                      </p>
                    </div>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#9BA5B5]">Total a publicar</span>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={fbLimite}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (Number.isFinite(v) && v >= 0 && v <= 500) setFbLimite(v);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] font-mono text-[#F4F6F9] tabular-nums"
                      />
                    </label>
                  </div>
                </div>

                <div className="text-[12.5px] text-[#C8D0DC] bg-[#16181D] border border-[#232730] rounded-lg px-3.5 py-2.5 leading-relaxed">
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

            <div className="bg-[#141A18] border border-emerald-500/25 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-start gap-3 text-[12px] text-[#C8D0DC]">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-emerald-300">
                  Protecciones activas en este script (v2.19)
                </div>
                <p className="text-[#B6C2BC] leading-relaxed">
                  Salta carpetas sin fotos de producto, convierte <span className="font-mono text-[#F4F6F9]">.webp → .jpg</span> en calidad 95 (requiere <span className="font-mono text-[#F4F6F9]">pillow</span>), reintenta foto por foto si Facebook intenta dejar solo 1, y guarda <span className="font-mono text-[#F4F6F9]">fotos_subidas</span> en <span className="font-mono text-[#F4F6F9]">publicados_fb.json</span>. Puede correr al mismo tiempo que <strong className="text-[#F4F6F9]">Auto-Respuestas FB</strong>.
                </p>
              </div>
            </div>

            <div className="bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-2.5 text-[12.5px]">
              <div className="text-[#98A1B0]">
                Guarda <span className="font-mono text-[#D2D7E0]">{fbPayload.filename}</span> dentro de{' '}
                <span className="font-mono text-[#D2D7E0]">{settings.carpetaDestinoNombre}/</span> y ejecuta en este orden:
              </div>
              {[
                { id: 'c1', label: '1. Instalar / actualizar', cmd: 'pip install --upgrade playwright pillow && playwright install chromium', color: 'text-[#33C6F4]' },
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
              <p className="text-[11.5px] text-[#9BA5B5] pt-1">
                En vivo incluye botón flotante <span className="text-[#F4F6F9]">Pausar / Reanudar</span> arriba a la derecha del navegador y comandos en consola:{' '}
                <code className="font-mono text-[#33C6F4]">p</code>,{' '}
                <code className="font-mono text-[#33C6F4]">p 10</code>,{' '}
                <code className="font-mono text-[#33C6F4]">r</code>,{' '}
                <code className="font-mono text-[#33C6F4]">s</code>,{' '}
                <code className="font-mono text-[#33C6F4]">tanda 5</code>,{' '}
                <code className="font-mono text-[#33C6F4]">espera 10</code>,{' '}
                <code className="font-mono text-[#33C6F4]">limite 20</code>,{' '}
                <code className="font-mono text-[#33C6F4]">q</code>.
              </p>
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
                onClick={() => {
                  downloadTextFile(launcherPayload.filename, launcherPayload.batCode, 'text/plain;charset=utf-8');
                  notify(`Descargado lanzador Windows: ${launcherPayload.filename}`, 'success');
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-medium text-[#33C6F4] bg-[#16181D] border border-[#33C6F4]/40 hover:bg-[#1B2330]"
              >
                <Download className="w-4 h-4" />
                <span>Descargar menú Windows (.bat)</span>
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

            {/* Sincronización automática en vivo (Opción 1 + Opción 2) */}
            <LiveSyncPanel />

            {/* Sincronizar progreso de publicación */}
            <div className="bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <h3 className="text-[13.5px] font-semibold text-[#F4F6F9]">
                    Actualizar progreso de esta selección
                  </h3>
                  <p className="text-[12px] text-[#9BA5B5]">
                    Cuando termines de publicar en Facebook, sube <span className="font-mono text-[#D2D7E0]">publicados_fb.json</span> para marcar exacto lo subido o márcalo manualmente.
                  </p>
                </div>
                <div className="text-[12.5px] font-mono tabular-nums text-[#D2D7E0] shrink-0">
                  <span className="text-emerald-400 font-semibold">{brandPublishedCount}</span>
                  <span className="text-[#697386]"> / {brandItems.length} publicados</span>
                </div>
              </div>

              <div className="h-1.5 rounded-full bg-[#1B1E24] overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-all duration-300"
                  style={{ width: `${brandPublishedPct}%` }}
                />
              </div>

              <input
                ref={fbLogInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportFbLog}
                className="hidden"
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fbLogInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4] hover:text-[#F4F6F9]"
                >
                  <Upload className="w-4 h-4 text-[#33C6F4]" />
                  <span>Subir publicados_fb.json</span>
                </button>

                {pendingBrandCount === 0 && brandItems.length > 0 ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/25">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Toda la selección ya está publicada</span>
                  </span>
                ) : confirmMarkSelection ? (
                  <div className="inline-flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleConfirmMarkSelectionPublished}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] bg-emerald-400 hover:bg-emerald-300"
                    >
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>Confirmar ({brandItems.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmMarkSelection(false)}
                      className="px-3 py-2 rounded-lg text-[13px] font-medium text-[#9BA5B5] hover:text-[#F4F6F9] bg-[#1B1E24] border border-[#2C313C]"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={brandItems.length === 0}
                    onClick={() => setConfirmMarkSelection(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/35 hover:bg-emerald-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Marcar selección como publicada ({brandItems.length})</span>
                  </button>
                )}
              </div>

              <PublishedLogCleaner
                currentSelectionCodes={currentSelectionCodes}
                currentSelectionLabel={displayMarcaLabel}
                onUnmarkItems={(items) => setItemsPublished(items, false)}
                onNotify={notify}
              />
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
              disabled={step === 2 && brandItems.length === 0}
              onClick={() => {
                markDone(step);
                goTo(step + 1);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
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
