import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AppSettings,
  CatalogItem,
  CatalogSnapshot,
  EnrichedCatalogJson,
  ExportPhotoEntry,
  PublishQueueEntry,
  PublishStatus,
  ToastItem,
} from '../types/catalog';
import { INITIAL_SNAPSHOT, INITIAL_WABCO_ENRICHED } from '../data/initialCatalogData';
import {
  DEFAULT_NOTA_PUBLICACION,
  LEGACY_DEFAULT_NOTA_PUBLICACION,
  LEGACY_DEFAULT_NOTA_PUBLICACION_V2,
  buildCarpetaUnificada,
  calcSalePrice,
  padId,
} from '../utils/catalogUtils';
import { loadPersistedState, saveMeta, savePublishQueue, saveSnapshots } from '../utils/storage';

const DEFAULT_SETTINGS: AppSettings = {
  factorVenta: 1.6,
  simboloMoneda1: '$',
  simboloMoneda2: 'Bs.',
  etiquetaPrecio1: 'Precio 1 ($)',
  etiquetaPrecio2: 'Precio 2 (Bs)',
  notaPublicacion: DEFAULT_NOTA_PUBLICACION,
  carpetaDestinoNombre: 'publicaciones por publicar',
};

function enrichedToQueueEntries(json: EnrichedCatalogJson, status: PublishStatus = 'por_publicar'): PublishQueueEntry[] {
  const now = new Date().toISOString();
  return json.catalogo.map((entry) => ({
    ...entry,
    queueId: `${entry.codigo.trim().toUpperCase()}`,
    fecha_catalogo: json.fecha_catalogo,
    factor_venta: json.factor_venta,
    estado: entry.error ? 'error' : status,
    agregadoEn: now,
  }));
}

interface CatalogContextValue {
  ready: boolean;
  snapshots: CatalogSnapshot[];
  activeSnapshot: CatalogSnapshot;
  activeSnapshotId: string;
  previousSnapshot: CatalogSnapshot | null;
  publishQueue: PublishQueueEntry[];
  settings: AppSettings;
  toasts: ToastItem[];
  photosByCodigo: Map<string, ExportPhotoEntry[]>;
  setActiveSnapshotId: (id: string) => void;
  importSnapshot: (snapshot: CatalogSnapshot) => void;
  deleteSnapshot: (id: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  sendItemsToQueue: (items: CatalogItem[], fechaCatalogo: string, factor?: number) => number;
  importEnrichedJson: (json: EnrichedCatalogJson) => number;
  setQueueItemStatus: (queueId: string, estado: PublishStatus) => void;
  removeFromQueue: (queueId: string) => void;
  clearPublishedFromQueue: () => number;
  recalculateQueuePrices: (factor: number) => void;
  resetToReferenceData: () => void;
  notify: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
}

const CatalogContext = createContext<CatalogContextValue | null>(null);

export const CatalogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [snapshots, setSnapshots] = useState<CatalogSnapshot[]>([INITIAL_SNAPSHOT]);
  const [activeSnapshotId, setActiveSnapshotIdState] = useState<string>(INITIAL_SNAPSHOT.id);
  const [publishQueue, setPublishQueue] = useState<PublishQueueEntry[]>(() =>
    enrichedToQueueEntries(INITIAL_WABCO_ENRICHED)
  );
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    let alive = true;
    loadPersistedState().then((saved) => {
      if (!alive) return;
      if (saved) {
        if (saved.snapshots && saved.snapshots.length > 0) {
          setSnapshots(saved.snapshots);
          const validActive = saved.snapshots.some((s) => s.id === saved.activeSnapshotId)
            ? (saved.activeSnapshotId as string)
            : saved.snapshots[0].id;
          setActiveSnapshotIdState(validActive);
        }
        if (saved.publishQueue) {
          setPublishQueue(saved.publishQueue);
        }
        if (saved.settings) {
          const savedNota = (saved.settings.notaPublicacion ?? '').trim();
          const shouldMigrateNota =
            !savedNota ||
            savedNota === LEGACY_DEFAULT_NOTA_PUBLICACION ||
            savedNota === LEGACY_DEFAULT_NOTA_PUBLICACION_V2;
          setSettings({
            ...DEFAULT_SETTINGS,
            ...saved.settings,
            notaPublicacion: shouldMigrateNota
              ? DEFAULT_NOTA_PUBLICACION
              : saved.settings.notaPublicacion,
          });
        }
      }
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    void saveSnapshots(snapshots);
  }, [snapshots, ready]);

  useEffect(() => {
    if (!ready) return;
    void savePublishQueue(publishQueue);
  }, [publishQueue, ready]);

  useEffect(() => {
    if (!ready) return;
    void saveMeta(settings, activeSnapshotId);
  }, [settings, activeSnapshotId, ready]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const setActiveSnapshotId = useCallback((id: string) => {
    setActiveSnapshotIdState(id);
  }, []);

  const importSnapshot = useCallback((snapshot: CatalogSnapshot) => {
    setSnapshots((prev) => [snapshot, ...prev.filter((s) => s.id !== snapshot.id)]);
    setActiveSnapshotIdState(snapshot.id);
  }, []);

  const deleteSnapshot = useCallback(
    (id: string) => {
      setSnapshots((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((s) => s.id !== id);
        setActiveSnapshotIdState((cur) => (cur === id ? next[0].id : cur));
        return next;
      });
    },
    []
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const photosByCodigo = useMemo(() => {
    const map = new Map<string, ExportPhotoEntry[]>();
    for (const q of publishQueue) {
      if (q.fotos && q.fotos.length > 0) {
        map.set(q.codigo.trim().toUpperCase(), q.fotos);
      }
    }
    return map;
  }, [publishQueue]);

  const sendItemsToQueue = useCallback(
    (items: CatalogItem[], fechaCatalogo: string, factorOverride?: number): number => {
      const factor = factorOverride ?? settings.factorVenta;
      const now = new Date().toISOString();
      let addedOrUpdated = 0;

      setPublishQueue((prev) => {
        const byKey = new Map(prev.map((p) => [p.queueId, p]));
        let nextCounter = prev.length + 1;

        for (const item of items) {
          const queueId = item.codigo.trim().toUpperCase();
          const existing = byKey.get(queueId);
          const idStr = existing?.id ?? padId(nextCounter++);
          const entry: PublishQueueEntry = {
            queueId,
            id: idStr,
            codigo: item.codigo,
            marca: item.marca,
            item: item.item,
            subcategoria: item.subcategoria,
            existencia: item.existencia,
            precio_1_dolares: item.precio_1_dolares,
            precio_2_bolivares: item.precio_2_bolivares,
            precio_usd_venta: calcSalePrice(item.precio_1_dolares, factor),
            precio_bs_venta: calcSalePrice(item.precio_2_bolivares, factor),
            carpeta_unificada: buildCarpetaUnificada(idStr, item.marca, item.item),
            fotos: existing?.fotos ?? [],
            error: null,
            fecha_catalogo: fechaCatalogo,
            factor_venta: factor,
            estado: existing?.estado === 'publicado' ? 'por_publicar' : (existing?.estado ?? 'por_publicar'),
            agregadoEn: now,
          };
          byKey.set(queueId, entry);
          addedOrUpdated += 1;
        }

        return [...byKey.values()].sort((a, b) => a.marca.localeCompare(b.marca) || a.id.localeCompare(b.id));
      });

      return addedOrUpdated;
    },
    [settings.factorVenta]
  );

  const importEnrichedJson = useCallback((json: EnrichedCatalogJson): number => {
    const incoming = enrichedToQueueEntries(json);
    setPublishQueue((prev) => {
      const byKey = new Map(prev.map((p) => [p.queueId, p]));
      for (const entry of incoming) {
        const existing = byKey.get(entry.queueId);
        byKey.set(entry.queueId, {
          ...entry,
          fotos: entry.fotos.length > 0 ? entry.fotos : (existing?.fotos ?? []),
          estado: entry.error ? 'error' : (existing?.estado === 'publicado' ? 'publicado' : 'por_publicar'),
        });
      }
      return [...byKey.values()].sort((a, b) => a.marca.localeCompare(b.marca) || a.id.localeCompare(b.id));
    });
    return incoming.length;
  }, []);

  const setQueueItemStatus = useCallback((queueId: string, estado: PublishStatus) => {
    const now = new Date().toISOString();
    setPublishQueue((prev) =>
      prev.map((item) =>
        item.queueId === queueId
          ? {
              ...item,
              estado,
              publicadoEn: estado === 'publicado' ? now : undefined,
            }
          : item
      )
    );
  }, []);

  const removeFromQueue = useCallback((queueId: string) => {
    setPublishQueue((prev) => prev.filter((item) => item.queueId !== queueId));
  }, []);

  const clearPublishedFromQueue = useCallback((): number => {
    let removed = 0;
    setPublishQueue((prev) => {
      const remaining = prev.filter((item) => item.estado !== 'publicado');
      removed = prev.length - remaining.length;
      return remaining;
    });
    return removed;
  }, []);

  const recalculateQueuePrices = useCallback((factor: number) => {
    setPublishQueue((prev) =>
      prev.map((item) => ({
        ...item,
        factor_venta: factor,
        precio_usd_venta: calcSalePrice(item.precio_1_dolares, factor),
        precio_bs_venta: calcSalePrice(item.precio_2_bolivares, factor),
      }))
    );
  }, []);

  const resetToReferenceData = useCallback(() => {
    setSnapshots([INITIAL_SNAPSHOT]);
    setActiveSnapshotIdState(INITIAL_SNAPSHOT.id);
    setPublishQueue(enrichedToQueueEntries(INITIAL_WABCO_ENRICHED));
    setSettings(DEFAULT_SETTINGS);
  }, []);

  const activeSnapshot = useMemo(
    () => snapshots.find((s) => s.id === activeSnapshotId) ?? snapshots[0],
    [snapshots, activeSnapshotId]
  );

  const previousSnapshot = useMemo(() => {
    if (snapshots.length < 2) return null;
    const idx = snapshots.findIndex((s) => s.id === activeSnapshot.id);
    if (idx >= 0 && idx + 1 < snapshots.length) return snapshots[idx + 1];
    return snapshots.find((s) => s.id !== activeSnapshot.id) ?? null;
  }, [snapshots, activeSnapshot]);

  const value: CatalogContextValue = {
    ready,
    snapshots,
    activeSnapshot,
    activeSnapshotId: activeSnapshot.id,
    previousSnapshot,
    publishQueue,
    settings,
    toasts,
    photosByCodigo,
    setActiveSnapshotId,
    importSnapshot,
    deleteSnapshot,
    updateSettings,
    sendItemsToQueue,
    importEnrichedJson,
    setQueueItemStatus,
    removeFromQueue,
    clearPublishedFromQueue,
    recalculateQueuePrices,
    resetToReferenceData,
    notify,
    dismissToast,
  };

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
};

export function useCatalog(): CatalogContextValue {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error('useCatalog must be used inside CatalogProvider');
  return ctx;
}
