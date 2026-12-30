import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Search,
  Trash2,
  Upload,
  X,
  AlertTriangle,
} from 'lucide-react';
import type { CatalogItem } from '../types/catalog';
import { downloadTextFile } from '../utils/catalogUtils';

interface FbLogEntry {
  estado?: string;
  codigo?: string;
  marca?: string;
  titulo?: string;
  fotos?: number;
  fotos_subidas?: number;
  fotos_esperadas?: number;
  version_script?: string;
  fecha?: string;
  [key: string]: unknown;
}

interface PublishedLogCleanerProps {
  currentSelectionCodes: Set<string>;
  currentSelectionLabel: string;
  onUnmarkItems: (items: Array<Pick<CatalogItem, 'codigo' | 'marca' | 'item'>>) => number;
  onNotify: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

function parseOptionalNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

export const PublishedLogCleaner: React.FC<PublishedLogCleanerProps> = ({
  currentSelectionCodes,
  currentSelectionLabel,
  onUnmarkItems,
  onNotify,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [rawData, setRawData] = useState<Record<string, FbLogEntry> | null>(null);
  const [fileName, setFileName] = useState('publicados_fb.json');
  const [query, setQuery] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [alsoUnmark, setAlsoUnmark] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const entries = useMemo(() => {
    if (!rawData) return [];
    return Object.entries(rawData).map(([key, entry]) => {
      const fotosFolder = parseOptionalNumber(entry?.fotos);
      const fotosSubidas = parseOptionalNumber(entry?.fotos_subidas);
      const fotosEsperadas = parseOptionalNumber(entry?.fotos_esperadas);
      const versionScript = String(entry?.version_script || '').trim();
      const estado = String(entry?.estado || '').trim();
      const isIncomplete =
        estado === 'error' ||
        (fotosSubidas !== null && fotosSubidas <= 1) ||
        (fotosFolder !== null && fotosFolder === 0) ||
        (fotosSubidas !== null && fotosEsperadas !== null && fotosSubidas < fotosEsperadas);
      const isLegacy = estado === 'publicado' && !versionScript && fotosSubidas === null;
      return {
        key,
        codigo: String(entry?.codigo || '').trim(),
        marca: String(entry?.marca || '').trim(),
        titulo: String(entry?.titulo || key).trim(),
        estado,
        fotosFolder,
        fotosSubidas,
        fotosEsperadas,
        versionScript,
        isIncomplete,
        isLegacy,
        fecha: String(entry?.fecha || '').trim(),
      };
    });
  }, [rawData]);

  const incompleteCount = useMemo(
    () => entries.filter((e) => e.isIncomplete || e.isLegacy).length,
    [entries]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.codigo.toLowerCase().includes(q) ||
        e.titulo.toLowerCase().includes(q) ||
        e.marca.toLowerCase().includes(q) ||
        e.key.toLowerCase().includes(q)
    );
  }, [entries, query]);

  const handleLoadFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setError('El archivo no tiene el formato esperado de publicados_fb.json.');
        return;
      }
      setRawData(parsed as Record<string, FbLogEntry>);
      setFileName(file.name || 'publicados_fb.json');
      setSelectedKeys(new Set());
      setQuery('');
      setOpen(true);
      onNotify(`Cargado ${file.name} (${Object.keys(parsed as object).length} registros)`, 'info');
    } catch {
      setError('No se pudo leer el JSON. Verifica que sea un archivo válido.');
    }
  };

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectCurrentSelection = () => {
    const next = new Set<string>(selectedKeys);
    let matched = 0;
    for (const entry of entries) {
      if (entry.codigo && currentSelectionCodes.has(entry.codigo.toUpperCase())) {
        next.add(entry.key);
        matched += 1;
      }
    }
    setSelectedKeys(next);
    if (matched === 0) {
      onNotify(`Ningún código de "${currentSelectionLabel}" aparece en este JSON.`, 'warning');
    } else {
      onNotify(`Seleccionados ${matched} registros de "${currentSelectionLabel}"`, 'info');
    }
  };

  const selectIncompleteOrLegacy = () => {
    const next = new Set<string>(selectedKeys);
    let matched = 0;
    for (const entry of entries) {
      if (entry.isIncomplete || entry.isLegacy) {
        next.add(entry.key);
        matched += 1;
      }
    }
    setSelectedKeys(next);
    if (matched === 0) {
      onNotify('Todos los registros tienen fotos verificadas.', 'success');
    } else {
      onNotify(`Seleccionados ${matched} registro(s) con 1 foto, error o versión vieja`, 'info');
    }
  };

  const selectFiltered = () => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      for (const e of filtered) next.add(e.key);
      return next;
    });
  };

  const handleDownloadClean = () => {
    if (!rawData || selectedKeys.size === 0) return;
    const cleaned: Record<string, FbLogEntry> = {};
    const removedItems: Array<Pick<CatalogItem, 'codigo' | 'marca' | 'item'>> = [];

    for (const [key, val] of Object.entries(rawData)) {
      if (selectedKeys.has(key)) {
        if (val?.codigo) {
          removedItems.push({
            codigo: String(val.codigo),
            marca: String(val.marca || ''),
            item: String(val.titulo || val.codigo),
          });
        }
        continue;
      }
      cleaned[key] = val;
    }

    downloadTextFile(
      fileName || 'publicados_fb.json',
      JSON.stringify(cleaned, null, 2),
      'application/json;charset=utf-8'
    );

    let unmarkedCount = 0;
    if (alsoUnmark && removedItems.length > 0) {
      unmarkedCount = onUnmarkItems(removedItems);
    }

    setRawData(cleaned);
    setSelectedKeys(new Set());
    onNotify(
      `Descargado ${fileName} sin ${removedItems.length} registro(s)${
        unmarkedCount > 0 ? ' y desmarcados en TwoStock' : ''
      }. Reemplaza el archivo en tu carpeta.`,
      'success'
    );
  };

  return (
    <div className="border-t border-[#232730] pt-3.5 space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          void handleLoadFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="space-y-0.5">
          <div className="text-[12.5px] font-semibold text-[#F4F6F9]">
            Limpiar anuncios para republicar (detecta anuncios con 1 sola foto)
          </div>
          <p className="text-[11.5px] text-[#8E97A6]">
            Carga <span className="font-mono text-[#D2D7E0]">publicados_fb.json</span>: te señala los anuncios que subieron 1 sola foto o quedaron sin verificar para quitarlos con un clic después de borrarlos en Facebook.
          </p>
        </div>

        <button
          type="button"
          onClick={() => (rawData ? setOpen((v) => !v) : inputRef.current?.click())}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12px] font-medium text-amber-300 bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/15 shrink-0 self-start sm:self-center"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{rawData ? (open ? 'Ocultar limpiador' : 'Abrir limpiador') : 'Abrir publicados_fb.json'}</span>
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 text-[12px] text-red-200 bg-red-500/10 border border-red-500/30 rounded-lg p-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {open && rawData && (
        <div className="bg-[#16181D] border border-[#2C313C] rounded-xl p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="text-[#C8D0DC]">
              Archivo: <span className="font-mono text-[#33C6F4]">{fileName}</span> ·{' '}
              <span className="font-mono tabular-nums">{entries.length}</span> registros ·{' '}
              <span className="font-mono text-amber-300 tabular-nums">{selectedKeys.size}</span> marcados para quitar
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] text-[#9BA5B5] bg-[#111215] border border-[#282C35] hover:text-[#F4F6F9]"
              >
                <Upload className="w-3 h-3" />
                <span>Cambiar archivo</span>
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-md text-[#8E97A6] hover:text-[#F4F6F9]"
                aria-label="Cerrar limpiador"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-[#7D8798] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por código (ej. CU-ANI-0001), marca o título..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#111215] border border-[#282C35] text-[12px] text-[#F4F6F9] placeholder:text-[#5C6473] focus:outline-none focus:border-[#33C6F4]"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 shrink-0">
              {incompleteCount > 0 && (
                <button
                  type="button"
                  onClick={selectIncompleteOrLegacy}
                  className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold text-amber-200 bg-amber-500/15 border border-amber-400/50 hover:bg-amber-500/25"
                >
                  Marcar incompletos ({incompleteCount})
                </button>
              )}
              <button
                type="button"
                onClick={selectCurrentSelection}
                className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium text-[#33C6F4] bg-[#111215] border border-[#282C35] hover:border-[#33C6F4]/60"
              >
                Esta selección
              </button>
              <button
                type="button"
                onClick={selectFiltered}
                disabled={filtered.length === 0}
                className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium text-[#D2D7E0] bg-[#111215] border border-[#282C35] hover:border-[#3E4554] disabled:opacity-40"
              >
                Filtrados ({filtered.length})
              </button>
              {selectedKeys.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedKeys(new Set())}
                  className="px-2.5 py-1.5 rounded-lg text-[11.5px] text-[#9BA5B5] bg-[#111215] border border-[#282C35] hover:text-[#F4F6F9]"
                >
                  Limpiar
                </button>
              )}
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto rounded-lg border border-[#232730] bg-[#111215] divide-y divide-[#1D2129]">
            {filtered.slice(0, 120).map((entry) => {
              const checked = selectedKeys.has(entry.key);
              const photoBadge =
                entry.fotosSubidas !== null
                  ? entry.fotosSubidas <= 1
                    ? { txt: `⚠ ${entry.fotosSubidas} foto`, cls: 'text-amber-300' }
                    : { txt: `✓ ${entry.fotosSubidas} fotos`, cls: 'text-emerald-400' }
                  : entry.fotosFolder === 0
                  ? { txt: '⚠ 0 fotos', cls: 'text-red-300' }
                  : entry.isLegacy
                  ? { txt: 'Sin verificar', cls: 'text-amber-300/80' }
                  : { txt: entry.estado || '—', cls: 'text-[#7D8798]' };

              return (
                <button
                  key={entry.key}
                  type="button"
                  onClick={() => toggleKey(entry.key)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors ${
                    checked ? 'bg-amber-500/10' : 'hover:bg-[#191C22]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                      checked
                        ? 'bg-amber-400 border-amber-400 text-[#0B0D11]'
                        : 'border-[#434B5C] bg-[#16181D]'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-[12px]">
                      <span className="font-mono text-[#33C6F4] shrink-0">
                        {entry.codigo || 'SIN-CÓD'}
                      </span>
                      {entry.marca && (
                        <span className="text-[11px] text-[#7D8798] shrink-0">{entry.marca}</span>
                      )}
                      <span className="text-[#E2E8F0] truncate">{entry.titulo}</span>
                    </span>
                  </span>
                  <span className={`text-[10.5px] font-mono shrink-0 ${photoBadge.cls}`}>
                    {photoBadge.txt}
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="px-3 py-5 text-center text-[12px] text-[#7D8798]">
                No hay registros que coincidan con la búsqueda.
              </div>
            )}
            {filtered.length > 120 && (
              <div className="px-3 py-2 text-[11px] text-[#7D8798] text-center">
                Mostrando los primeros 120 de {filtered.length}. Usa el buscador para filtrar.
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
            <label className="inline-flex items-center gap-2 text-[12px] text-[#C8D0DC] cursor-pointer">
              <input
                type="checkbox"
                checked={alsoUnmark}
                onChange={(e) => setAlsoUnmark(e.target.checked)}
                className="accent-amber-400"
              />
              <span>También desmarcar estos códigos en TwoStock</span>
            </label>

            <button
              type="button"
              disabled={selectedKeys.size === 0}
              onClick={handleDownloadClean}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-[12.5px] font-semibold text-[#0B0D11] bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              <Download className="w-4 h-4 stroke-[2.3]" />
              <span>Descargar {fileName} limpio ({selectedKeys.size} quitados)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
