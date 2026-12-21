import React, { useMemo, useState } from 'react';
import {
  Copy,
  Check,
  ExternalLink,
  CheckCircle2,
  RotateCcw,
  Trash2,
  Search,
  FolderOpen,
  Download,
  ImageOff,
  Terminal,
  Store,
  X,
} from 'lucide-react';
import type { PublishQueueEntry, PublishStatus } from '../types/catalog';
import { useCatalog } from '../context/CatalogContext';
import {
  buildFacebookMarketplaceScript,
  buildMarketplaceCopy,
  buildPythonScript,
  downloadTextFile,
  formatMoney,
} from '../utils/catalogUtils';

const ProductPhoto: React.FC<{ url?: string; alt: string }> = ({ url, alt }) => {
  const [failed, setFailed] = useState(false);

  if (!url || failed) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#111215] text-[#5C6473] gap-1">
        <ImageOff className="w-5 h-5" />
        <span className="text-[10px]">Sin foto</span>
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover"
    />
  );
};

export const PorPublicarView: React.FC = () => {
  const {
    publishQueue,
    settings,
    setQueueItemStatus,
    removeFromQueue,
    clearPublishedFromQueue,
    notify,
  } = useCatalog();

  const [statusFilter, setStatusFilter] = useState<'todos' | PublishStatus>('todos');
  const [brandFilter, setBrandFilter] = useState('TODAS');
  const [search, setSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pyModal, setPyModal] = useState<{
    kind: 'folders' | 'fb';
    code: string;
    filename: string;
    count: number;
  } | null>(null);
  const [fbAuto, setFbAuto] = useState(false);
  const [fbPriceMode, setFbPriceMode] = useState<'venta' | 'costo'>('venta');

  const brands = useMemo(
    () => [...new Set(publishQueue.map((q) => q.marca))].sort(),
    [publishQueue]
  );

  const counts = useMemo(() => {
    let porPublicar = 0;
    let publicado = 0;
    let error = 0;
    for (const q of publishQueue) {
      if (q.estado === 'por_publicar') porPublicar++;
      else if (q.estado === 'publicado') publicado++;
      else error++;
    }
    return { porPublicar, publicado, error };
  }, [publishQueue]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return publishQueue.filter((item) => {
      if (statusFilter !== 'todos' && item.estado !== statusFilter) return false;
      if (brandFilter !== 'TODAS' && item.marca !== brandFilter) return false;
      if (!q) return true;
      return (
        item.codigo.toLowerCase().includes(q) ||
        item.item.toLowerCase().includes(q) ||
        item.carpeta_unificada.toLowerCase().includes(q) ||
        item.marca.toLowerCase().includes(q)
      );
    });
  }, [publishQueue, statusFilter, brandFilter, search]);

  const handleCopy = async (text: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      notify(`${label} copiado`, 'success');
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      notify('No se pudo copiar automáticamente', 'warning');
    }
  };

  const handleExportQueueJson = () => {
    const payload = {
      fecha_catalogo: filtered[0]?.fecha_catalogo ?? '',
      generado: new Date().toISOString(),
      factor_venta: settings.factorVenta,
      marca: brandFilter === 'TODAS' ? 'POR_PUBLICAR' : brandFilter,
      catalogo: filtered.map((q, idx) => ({
        id: String(idx + 1).padStart(3, '0'),
        codigo: q.codigo,
        marca: q.marca,
        item: q.item,
        precio_1_dolares: q.precio_1_dolares,
        precio_2_bolivares: q.precio_2_bolivares,
        precio_usd_venta: q.precio_usd_venta,
        precio_bs_venta: q.precio_bs_venta,
        carpeta_unificada: q.carpeta_unificada,
        fotos: q.fotos,
        error: q.error,
      })),
    };
    downloadTextFile('paso3_publicaciones_por_publicar.json', JSON.stringify(payload, null, 2));
    notify(`JSON exportado (${filtered.length} publicaciones) — paso3_publicaciones_por_publicar.json`, 'success');
  };

  const handleOpenPythonModal = () => {
    const payload = {
      fecha_catalogo: filtered[0]?.fecha_catalogo ?? '',
      factor_venta: settings.factorVenta,
      marca: brandFilter === 'TODAS' ? 'POR_PUBLICAR' : brandFilter,
      items: filtered.map((q, idx) => ({
        id: String(idx + 1).padStart(3, '0'),
        codigo: q.codigo,
        marca: q.marca,
        item: q.item,
        precio_1_dolares: q.precio_1_dolares,
        precio_2_bolivares: q.precio_2_bolivares,
        precio_usd_venta: q.precio_usd_venta,
        precio_bs_venta: q.precio_bs_venta,
        carpeta_unificada: q.carpeta_unificada,
        fotos: q.fotos,
        estado: q.estado,
        error: q.error,
      })),
    };
    const { pythonCode, filename, count } = buildPythonScript(payload, {
      carpeta_destino: settings.carpetaDestinoNombre,
      nota_publicacion: settings.notaPublicacion,
    });
    setPyModal({ kind: 'folders', code: pythonCode, filename, count });
  };

  const openFacebookModal = (autoPublicar = fbAuto, modoPrecio: 'venta' | 'costo' = fbPriceMode) => {
    const marca = brandFilter === 'TODAS' ? 'TODAS' : brandFilter;
    const { pythonCode, filename } = buildFacebookMarketplaceScript({
      marca,
      carpeta_origen: settings.carpetaDestinoNombre,
      auto_publicar: autoPublicar,
      modo_precio: modoPrecio,
      nota_publicacion: settings.notaPublicacion,
      factor_venta: settings.factorVenta,
    });
    setPyModal({ kind: 'fb', code: pythonCode, filename, count: filtered.length });
  };

  const handleDownloadFolderManifest = () => {
    const lines = filtered.map((q) => {
      return [
        `[${q.estado.toUpperCase()}] ${q.carpeta_unificada}`,
        `Código: ${q.codigo} | Marca: ${q.marca}`,
        `Venta $: $${q.precio_usd_venta.toFixed(2)} | Venta Bs: ${q.precio_bs_venta.toFixed(2)}`,
        ...q.fotos.map((f) => `  - ${f.archivo}: ${f.url_hd}`),
        '',
      ].join('\n');
    });
    downloadTextFile(
      'paso4_indice_carpetas.txt',
      lines.join('\n'),
      'text/plain;charset=utf-8'
    );
    notify('Índice de carpetas descargado (paso4_indice_carpetas.txt)', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F4F6F9]">
            Publicaciones por publicar
          </h1>
          <p className="text-[13.5px] text-[#98A1B0] mt-1">
            Cola visual para tu carpeta <span className="font-mono text-[#D2D7E0]">{settings.carpetaDestinoNombre}</span> · Lista para Mercado Libre y Facebook Marketplace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadFolderManifest}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] disabled:opacity-40"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#33C6F4]" />
            <span>Índice carpetas</span>
          </button>
          <button
            type="button"
            onClick={handleOpenPythonModal}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 disabled:opacity-40"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Paso 4 (.py)</span>
          </button>
          <button
            type="button"
            onClick={() => openFacebookModal()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
          >
            <Store className="w-3.5 h-3.5 stroke-[2.3]" />
            <span>Paso 5: Publicar FB</span>
          </button>
          <button
            type="button"
            onClick={handleExportQueueJson}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5 text-[#33C6F4]" />
            <span>Exportar JSON</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {([
            ['todos', `Todas (${publishQueue.length})`],
            ['por_publicar', `Por publicar (${counts.porPublicar})`],
            ['publicado', `Publicadas (${counts.publicado})`],
            ...(counts.error > 0 ? [['error', `Con error (${counts.error})`]] : []),
          ] as ['todos' | PublishStatus, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusFilter(id)}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-colors ${
                statusFilter === id
                  ? 'bg-[#22262E] border-[#33C6F4] text-[#F4F6F9]'
                  : 'bg-[#111215] border-[#282C35] text-[#98A1B0] hover:text-[#F4F6F9]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#6C7585] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar carpeta o código..."
              className="pl-9 pr-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[13px] text-[#F4F6F9] placeholder:text-[#6C7585] focus:outline-none focus:border-[#33C6F4] w-56"
            />
          </div>
          <select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
          >
            <option value="TODAS">Todas las marcas</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
          {counts.publicado > 0 && (
            <button
              type="button"
              onClick={() => {
                const n = clearPublishedFromQueue();
                notify(`Se limpiaron ${n} publicaciones ya publicadas`, 'info');
              }}
              className="text-[12px] text-[#8E97A6] hover:text-red-400 px-2"
            >
              Limpiar publicadas
            </button>
          )}
        </div>
      </div>

      {/* Cards Grid */}
      {filtered.length === 0 ? (
        <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-12 text-center text-[#8E97A6] text-[13.5px]">
          No hay publicaciones en esta vista. Envía repuestos desde el Catálogo o Comparador, o importa un JSON con fotos.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((entry: PublishQueueEntry) => {
            const copyText = buildMarketplaceCopy(entry, settings);
            const isPublished = entry.estado === 'publicado';

            return (
              <article
                key={entry.queueId}
                className={`bg-[#16181D] border rounded-xl overflow-hidden flex flex-col transition-colors ${
                  isPublished ? 'border-[#232730] opacity-75' : 'border-[#282C35]'
                }`}
              >
                {/* 3-Photo Strip */}
                <div className="grid grid-cols-3 gap-0.5 bg-[#111215] h-[126px] border-b border-[#282C35]">
                  {[0, 1, 2].map((idx) => {
                    const photo = entry.fotos[idx];
                    return (
                      <div key={idx} className="relative h-full overflow-hidden">
                        <ProductPhoto url={photo?.url_hd} alt={photo?.titulo_origen ?? entry.item} />
                        {photo?.url_publicacion && (
                          <a
                            href={photo.url_publicacion}
                            target="_blank"
                            rel="noreferrer"
                            title={photo.titulo_origen}
                            className="absolute bottom-1 right-1 p-1 rounded bg-black/70 text-white/90 hover:text-[#33C6F4]"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="p-4 flex-1 flex flex-col space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11.5px] font-mono text-[#33C6F4]">
                        {entry.marca} · {entry.codigo}
                      </div>
                      <h3 className="font-display text-[14.5px] font-semibold text-[#F4F6F9] mt-0.5 leading-snug">
                        {entry.item}
                      </h3>
                    </div>
                    <span
                      className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                        isPublished
                          ? 'text-emerald-400'
                          : entry.estado === 'error'
                          ? 'text-red-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {isPublished ? 'Publicado' : entry.estado === 'error' ? 'Error' : 'Pendiente'}
                    </span>
                  </div>

                  {/* Prices */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="p-2.5 rounded-lg bg-[#111215] border border-[#232730]">
                      <div className="text-[10.5px] uppercase tracking-wider text-[#7D8798]">
                        Venta $ (costo {formatMoney(entry.precio_1_dolares, '$')})
                      </div>
                      <div className="font-mono text-[16px] font-bold text-emerald-400 tabular-nums mt-0.5">
                        {formatMoney(entry.precio_usd_venta, '$')}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#111215] border border-[#232730]">
                      <div className="text-[10.5px] uppercase tracking-wider text-[#7D8798]">
                        Venta Bs (costo {formatMoney(entry.precio_2_bolivares, '')})
                      </div>
                      <div className="font-mono text-[16px] font-bold text-[#F4F6F9] tabular-nums mt-0.5">
                        {formatMoney(entry.precio_bs_venta, 'Bs.')}
                      </div>
                    </div>
                  </div>

                  {/* Folder Name */}
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#111215] border border-[#232730]">
                    <code className="text-[11px] font-mono text-[#98A1B0] truncate flex-1">
                      {entry.carpeta_unificada}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopy(entry.carpeta_unificada, `f-${entry.queueId}`, 'Carpeta')}
                      className="text-[#6C7585] hover:text-[#33C6F4] p-0.5 shrink-0"
                      aria-label="Copiar carpeta"
                    >
                      {copiedKey === `f-${entry.queueId}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Actions */}
                  <div className="mt-auto pt-2 border-t border-[#232730] flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopy(copyText, `c-${entry.queueId}`, 'Publicación')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[12px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
                    >
                      {copiedKey === `c-${entry.queueId}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>Copiar texto</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setQueueItemStatus(
                          entry.queueId,
                          isPublished ? 'por_publicar' : 'publicado'
                        )
                      }
                      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[12px] font-medium border transition-colors ${
                        isPublished
                          ? 'bg-[#1B1E24] border-[#2C313C] text-[#98A1B0] hover:text-[#F4F6F9]'
                          : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25'
                      }`}
                      title={isPublished ? 'Devolver a pendientes' : 'Marcar como publicado'}
                    >
                      {isPublished ? (
                        <RotateCcw className="w-3.5 h-3.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        removeFromQueue(entry.queueId);
                        notify(`${entry.codigo} quitado de la cola`, 'info');
                      }}
                      className="p-2 rounded-lg text-[#6C7585] hover:text-red-400 hover:bg-[#1B1E24]"
                      aria-label="Eliminar de cola"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {pyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
            onClick={() => setPyModal(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-4xl max-h-[86vh] bg-[#16181D] border border-[#2F3440] rounded-xl flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-[#282C35] flex items-center justify-between gap-3 bg-[#1B1E24]">
              <div className="flex items-center gap-2 min-w-0">
                {pyModal.kind === 'fb' ? (
                  <Store className="w-4 h-4 text-[#33C6F4] shrink-0" />
                ) : (
                  <Terminal className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
                <span className="font-mono text-[13px] text-[#F4F6F9] truncate">
                  {pyModal.filename}
                </span>
                <span className="text-[12px] text-[#8E97A6] tabular-nums shrink-0">
                  {pyModal.kind === 'fb'
                    ? '(Paso 5 · Playwright)'
                    : `(${pyModal.count} publicaciones)`}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopy(pyModal.code, 'py-modal', 'Archivo Python')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium text-[#D2D7E0] bg-[#111215] border border-[#2C313C] hover:border-[#33C6F4]"
                >
                  {copiedKey === 'py-modal' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>Copiar</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadTextFile(pyModal.filename, pyModal.code, 'text/x-python;charset=utf-8');
                    notify(`Descargado ${pyModal.filename}`, 'success');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
                >
                  <Download className="w-3.5 h-3.5 stroke-[2.3]" />
                  <span>Descargar .py</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPyModal(null)}
                  className="p-1.5 rounded-lg text-[#8E97A6] hover:text-[#F4F6F9]"
                  aria-label="Cerrar visor Python"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {pyModal.kind === 'fb' && (
              <div className="px-5 py-3 bg-[#111215] border-b border-[#232730] flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#98A1B0]">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fbAuto}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setFbAuto(checked);
                        openFacebookModal(checked, fbPriceMode);
                      }}
                      className="accent-[#33C6F4]"
                    />
                    <span className="text-[#D2D7E0]">Auto-publicar sin pausa manual</span>
                  </label>
                  <select
                    value={fbPriceMode}
                    onChange={(e) => {
                      const mode = e.target.value === 'costo' ? 'costo' : 'venta';
                      setFbPriceMode(mode);
                      openFacebookModal(fbAuto, mode);
                    }}
                    className="px-2.5 py-1 rounded bg-[#1B1E24] border border-[#2C313C] text-[#F4F6F9] text-[12px]"
                  >
                    <option value="venta">Precio 1 Venta ($)</option>
                    <option value="costo">Precio 1 Costo ($)</option>
                  </select>
                </div>
                <div className="font-mono text-[11.5px] text-[#33C6F4]">
                  pip install playwright pillow &amp;&amp; playwright install chromium
                </div>
              </div>
            )}
            <pre className="p-4 text-[12px] font-mono text-[#C8D0DC] overflow-auto bg-[#111215] leading-relaxed flex-1">
              {pyModal.code}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
