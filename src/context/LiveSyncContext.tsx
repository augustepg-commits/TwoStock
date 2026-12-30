import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { LastPublishedMarker } from '../types/catalog';
import { useCatalog } from './CatalogContext';

const BRIDGE_BASE_URL = 'http://127.0.0.1:8765';
const BRIDGE_PREF_KEY = 'twostock_live_sync_bridge_v1';

interface FileSystemFileHandleLike {
  name: string;
  getFile: () => Promise<File>;
}

type WindowWithFilePicker = Window & {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandleLike[]>;
};

export interface BridgeLiveState {
  app?: string;
  version?: string;
  pausado: boolean;
  detener: boolean;
  fase: string;
  restante_seg: number;
  restante_txt: string;
  pausa_indefinida: boolean;
  publicados: number;
  errores: number;
  omitidos: number;
  idx: number;
  meta: number;
  cada_cuantas: number;
  pausa_tanda_min: number;
  titulo_actual?: string;
  codigo_actual?: string;
  actualizado_en?: string;
  publicados_codigos?: string[];
  ultimo_publicado?: LastPublishedMarker | null;
}

export type BridgeAction = 'toggle' | 'pause' | 'pause_min' | 'resume' | 'skip' | 'stop';

interface LiveSyncContextValue {
  // Opción 1: Puente local HTTP (127.0.0.1:8765)
  bridgeEnabled: boolean;
  bridgeConnected: boolean;
  bridgeChecking: boolean;
  bridgeState: BridgeLiveState | null;
  bridgeLastSyncAt: string | null;
  bridgeSyncedNewCount: number;
  setBridgeEnabled: (enabled: boolean) => void;
  sendBridgeAction: (action: BridgeAction, minutes?: number) => Promise<void>;
  refreshBridgeNow: () => Promise<void>;
  // Opción 2: Vigilar publicados_fb.json (Chrome/Edge)
  fileWatchSupported: boolean;
  watchingFile: boolean;
  watchedFileName: string | null;
  fileLastSyncAt: string | null;
  fileSyncedTotal: number;
  startWatchingFile: () => Promise<void>;
  stopWatchingFile: () => void;
}

const LiveSyncContext = createContext<LiveSyncContextValue | null>(null);

function formatHora(date: Date): string {
  return date.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function parsePublishedJsonObject(
  data: unknown
): { codes: string[]; newest: LastPublishedMarker | null } | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const record = data as Record<
    string,
    { estado?: string; codigo?: string; marca?: string; titulo?: string; fecha?: string }
  >;
  const codes: string[] = [];
  let newest: LastPublishedMarker | null = null;
  for (const entry of Object.values(record)) {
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
  return { codes, newest };
}

export const LiveSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { publishedCodes, importPublishedCodes, notify } = useCatalog();
  const publishedCodesRef = useRef<Set<string>>(publishedCodes);
  useEffect(() => {
    publishedCodesRef.current = publishedCodes;
  }, [publishedCodes]);

  // Opción 1: Puente local
  const [bridgeEnabled, setBridgeEnabledState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(BRIDGE_PREF_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [bridgeConnected, setBridgeConnected] = useState(false);
  const [bridgeChecking, setBridgeChecking] = useState(false);
  const [bridgeState, setBridgeState] = useState<BridgeLiveState | null>(null);
  const [bridgeLastSyncAt, setBridgeLastSyncAt] = useState<string | null>(null);
  const [bridgeSyncedNewCount, setBridgeSyncedNewCount] = useState(0);

  // Opción 2: Vigilancia de publicados_fb.json
  const fileWatchSupported =
    typeof window !== 'undefined' && typeof (window as WindowWithFilePicker).showOpenFilePicker === 'function';
  const fileHandleRef = useRef<FileSystemFileHandleLike | null>(null);
  const lastModifiedRef = useRef<number>(0);
  const [watchingFile, setWatchingFile] = useState(false);
  const [watchedFileName, setWatchedFileName] = useState<string | null>(null);
  const [fileLastSyncAt, setFileLastSyncAt] = useState<string | null>(null);
  const [fileSyncedTotal, setFileSyncedTotal] = useState(0);

  const syncNewCodes = useCallback(
    (incomingCodes: string[], marker?: LastPublishedMarker | null): number => {
      if (!incomingCodes.length) return 0;
      const existing = publishedCodesRef.current;
      const fresh: string[] = [];
      const seen = new Set<string>();
      for (const raw of incomingCodes) {
        const key = String(raw || '').trim().toUpperCase();
        if (!key || existing.has(key) || seen.has(key)) continue;
        seen.add(key);
        fresh.push(key);
      }
      if (fresh.length === 0) return 0;
      const added = importPublishedCodes(fresh, marker ?? null);
      if (added > 0) {
        const next = new Set(existing);
        for (const c of fresh) next.add(c);
        publishedCodesRef.current = next;
      }
      return added;
    },
    [importPublishedCodes]
  );

  const setBridgeEnabled = useCallback((enabled: boolean) => {
    setBridgeEnabledState(enabled);
    try {
      localStorage.setItem(BRIDGE_PREF_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore storage quota errors
    }
    if (!enabled) {
      setBridgeConnected(false);
      setBridgeChecking(false);
    }
  }, []);

  const applyBridgePayload = useCallback(
    (payload: BridgeLiveState) => {
      setBridgeState(payload);
      setBridgeConnected(true);
      setBridgeLastSyncAt(formatHora(new Date()));
      if (Array.isArray(payload.publicados_codigos) && payload.publicados_codigos.length > 0) {
        const added = syncNewCodes(payload.publicados_codigos, payload.ultimo_publicado ?? null);
        if (added > 0) {
          setBridgeSyncedNewCount((prev) => prev + added);
        }
      }
    },
    [syncNewCodes]
  );

  const fetchBridgeState = useCallback(async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2000);
    setBridgeChecking(true);
    try {
      const res = await fetch(`${BRIDGE_BASE_URL}/estado`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) throw new Error('bad status');
      const data = (await res.json()) as BridgeLiveState;
      if (data && data.app === 'twostock-paso5') {
        applyBridgePayload(data);
      } else {
        setBridgeConnected(false);
      }
    } catch {
      setBridgeConnected(false);
    } finally {
      window.clearTimeout(timer);
      setBridgeChecking(false);
    }
  }, [applyBridgePayload]);

  const sendBridgeAction = useCallback(
    async (action: BridgeAction, minutes?: number) => {
      try {
        const body =
          action === 'pause_min' ? { action, minutes: minutes ?? 10 } : { action };
        const res = await fetch(`${BRIDGE_BASE_URL}/accion`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          cache: 'no-store',
        });
        if (!res.ok) throw new Error('action failed');
        const data = (await res.json()) as BridgeLiveState;
        applyBridgePayload(data);
      } catch {
        setBridgeConnected(false);
        notify('No se pudo enviar el comando al script local.', 'error');
      }
    },
    [applyBridgePayload, notify]
  );

  useEffect(() => {
    if (!bridgeEnabled) return;
    let alive = true;
    let timeoutId: number | undefined;

    const tick = async () => {
      if (!alive) return;
      await fetchBridgeState();
      if (!alive) return;
      timeoutId = window.setTimeout(tick, bridgeConnected ? 2200 : 5000);
    };

    void tick();
    return () => {
      alive = false;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, [bridgeEnabled, bridgeConnected, fetchBridgeState]);

  const readWatchedFile = useCallback(
    async (force: boolean) => {
      const handle = fileHandleRef.current;
      if (!handle) return;
      try {
        const file = await handle.getFile();
        if (!force && file.lastModified === lastModifiedRef.current) return;
        lastModifiedRef.current = file.lastModified;
        const text = await file.text();
        const parsed = parsePublishedJsonObject(JSON.parse(text));
        if (!parsed) {
          if (force) {
            notify('El archivo vigilado no tiene el formato de publicados_fb.json.', 'warning');
          }
          return;
        }
        setFileLastSyncAt(formatHora(new Date()));
        const added = syncNewCodes(parsed.codes, parsed.newest);
        if (added > 0) {
          setFileSyncedTotal((prev) => prev + added);
          if (!force) {
            notify(`Sincronizadas ${added} nueva(s) publicación(es) desde ${file.name}`, 'success');
          }
        }
        if (force) {
          notify(
            added > 0
              ? `Vigilando ${file.name} (${added} nueva(s) sincronizada(s))`
              : `Vigilando ${file.name} en tiempo real`,
            'success'
          );
        }
      } catch {
        if (force) {
          notify('No se pudo leer el archivo seleccionado.', 'error');
        }
      }
    },
    [notify, syncNewCodes]
  );

  const startWatchingFile = useCallback(async () => {
    const picker = (window as WindowWithFilePicker).showOpenFilePicker;
    if (!picker) {
      notify('Tu navegador no admite vigilar archivos. Usa "Subir publicados_fb.json".', 'warning');
      return;
    }
    try {
      const [handle] = await picker({
        multiple: false,
        types: [
          {
            description: 'Registro de Facebook (JSON)',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      if (!handle) return;
      fileHandleRef.current = handle;
      lastModifiedRef.current = 0;
      setWatchedFileName(handle.name);
      setWatchingFile(true);
      await readWatchedFile(true);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      notify('No se pudo abrir el selector de archivo.', 'error');
    }
  }, [notify, readWatchedFile]);

  const stopWatchingFile = useCallback(() => {
    fileHandleRef.current = null;
    lastModifiedRef.current = 0;
    setWatchingFile(false);
    setWatchedFileName(null);
  }, []);

  useEffect(() => {
    if (!watchingFile) return;
    const id = window.setInterval(() => {
      void readWatchedFile(false);
    }, 3000);
    return () => window.clearInterval(id);
  }, [watchingFile, readWatchedFile]);

  return (
    <LiveSyncContext.Provider
      value={{
        bridgeEnabled,
        bridgeConnected,
        bridgeChecking,
        bridgeState,
        bridgeLastSyncAt,
        bridgeSyncedNewCount,
        setBridgeEnabled,
        sendBridgeAction,
        refreshBridgeNow: fetchBridgeState,
        fileWatchSupported,
        watchingFile,
        watchedFileName,
        fileLastSyncAt,
        fileSyncedTotal,
        startWatchingFile,
        stopWatchingFile,
      }}
    >
      {children}
    </LiveSyncContext.Provider>
  );
};

export function useLiveSync(): LiveSyncContextValue {
  const ctx = useContext(LiveSyncContext);
  if (!ctx) throw new Error('useLiveSync debe usarse dentro de LiveSyncProvider');
  return ctx;
}
