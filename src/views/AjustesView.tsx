import React, { useEffect, useRef, useState } from 'react';
import { Trash2, RotateCcw, Calculator, Save, Download, Upload, Image as ImageIcon, ShieldCheck } from 'lucide-react';
import { useCatalog } from '../context/CatalogContext';
import { DEFAULT_NOTA_PUBLICACION, downloadTextFile, formatDateTimeEs } from '../utils/catalogUtils';
import fotoCierreMarauno from '../assets/images/foto_cierre_marauno.jpg';

export const AjustesView: React.FC = () => {
  const {
    settings,
    updateSettings,
    recalculateQueuePrices,
    snapshots,
    deleteSnapshot,
    resetToReferenceData,
    exportFullBackup,
    importFullBackup,
    publishedCodes,
    notify,
  } = useCatalog();

  const backupInputRef = useRef<HTMLInputElement>(null);
  const [factorDraft, setFactorDraft] = useState(String(settings.factorVenta));
  const [notaDraft, setNotaDraft] = useState(settings.notaPublicacion);
  const [carpetaDraft, setCarpetaDraft] = useState(settings.carpetaDestinoNombre);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleExportBackup = () => {
    const data = exportFullBackup();
    const fecha = new Date().toISOString().slice(0, 10);
    const filename = `twostock_respaldo_${fecha}.json`;
    downloadTextFile(filename, JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
    notify(`Respaldo descargado: ${filename}`, 'success');
  };

  const handleImportBackup = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const res = importFullBackup(parsed);
      if (!res.ok) {
        notify(res.error || 'No se pudo restaurar el respaldo.', 'error');
        return;
      }
      notify('Respaldo completo restaurado (listas, progreso y ajustes)', 'success');
    } catch {
      notify('El archivo seleccionado no es un JSON válido.', 'error');
    }
  };

  useEffect(() => {
    setNotaDraft(settings.notaPublicacion);
  }, [settings.notaPublicacion]);

  const handleSaveSettings = () => {
    const num = parseFloat(factorDraft);
    if (!Number.isFinite(num) || num <= 0) {
      notify('Ingresa un factor de ganancia válido (ej. 1.6).', 'warning');
      return;
    }
    updateSettings({
      factorVenta: num,
      notaPublicacion: notaDraft,
      carpetaDestinoNombre: carpetaDraft.trim() || 'publicaciones por publicar',
    });
    notify('Ajustes guardados correctamente', 'success');
  };

  const handleRecalcQueue = () => {
    const num = parseFloat(factorDraft);
    if (!Number.isFinite(num) || num <= 0) return;
    updateSettings({ factorVenta: num });
    recalculateQueuePrices(num);
    notify(`Precios de "Por publicar" recalculados con ×${num.toFixed(2)}`, 'success');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F4F6F9]">
          Ajustes y listas guardadas
        </h1>
        <p className="text-[13.5px] text-[#98A1B0] mt-1">
          Configura la fórmula de ganancia predeterminada, el texto base de publicación y el historial local.
        </p>
      </div>

      {/* Formula & Template */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6 space-y-5">
        <h2 className="font-display text-[16px] font-semibold text-[#F4F6F9]">
          Fórmula de ganancia y publicación
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-[12.5px] text-[#98A1B0]">Factor de venta predeterminado</span>
            <input
              type="number"
              step="0.05"
              min="0.5"
              max="10"
              value={factorDraft}
              onChange={(e) => setFactorDraft(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[#33C6F4] font-mono text-[14px] tabular-nums focus:outline-none focus:border-[#33C6F4]"
            />
            <span className="block text-[11.5px] text-[#7D8798]">
              Ejemplo: costo $24.99 × 1.60 = $39.98
            </span>
          </label>

          <label className="block space-y-1.5">
            <span className="text-[12.5px] text-[#98A1B0]">Nombre de carpeta destino</span>
            <input
              type="text"
              value={carpetaDraft}
              onChange={(e) => setCarpetaDraft(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[#F4F6F9] font-mono text-[13px] focus:outline-none focus:border-[#33C6F4]"
            />
          </label>
        </div>

        <label className="block space-y-1.5">
          <span className="text-[12.5px] text-[#98A1B0]">
            Nota final al copiar publicaciones (Mercado Libre / Facebook Marketplace)
          </span>
          <textarea
            rows={12}
            value={notaDraft}
            onChange={(e) => setNotaDraft(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#282C35] text-[#F4F6F9] text-[12.5px] font-mono leading-relaxed focus:outline-none focus:border-[#33C6F4]"
          />
        </label>

        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#232730]">
          <button
            type="button"
            onClick={handleSaveSettings}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
          >
            <Save className="w-4 h-4 stroke-[2.2]" />
            <span>Guardar ajustes</span>
          </button>
          <button
            type="button"
            onClick={handleRecalcQueue}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
          >
            <Calculator className="w-4 h-4 text-[#33C6F4]" />
            <span>Recalcular cola Por publicar</span>
          </button>
        </div>
      </section>

      {/* Closing Flyer Photo */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-5">
        <div className="w-28 h-28 rounded-lg overflow-hidden border border-[#2C313C] bg-[#111215] shrink-0">
          <img
            src={fotoCierreMarauno}
            alt="Foto final MARAUNO PARTS para Facebook Marketplace"
            className="w-full h-full object-cover"
          />
        </div>
        <div className="space-y-2 min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[#F4F6F9] font-display text-[15.5px] font-semibold">
            <ImageIcon className="w-4 h-4 text-[#33C6F4] shrink-0" />
            <span>Foto final automática en Facebook Marketplace</span>
          </div>
          <p className="text-[12.5px] text-[#98A1B0] leading-relaxed">
            El script del Paso 5 incluye esta imagen integrada y la agrega siempre como la <strong className="text-[#D2D7E0]">última foto</strong> en cada publicación (respetando el límite de 10 fotos). El teléfono en la descripción se escribe en letras para evitar que Facebook lo borre automáticamente.
          </p>
          <a
            href={fotoCierreMarauno}
            download="foto_cierre_marauno.jpg"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]/50 hover:text-[#F4F6F9]"
          >
            <Download className="w-3.5 h-3.5 text-[#33C6F4]" />
            <span>Descargar foto final</span>
          </a>
        </div>
      </section>

      {/* Stored Snapshots */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-[16px] font-semibold text-[#F4F6F9]">
            Listas PDF almacenadas ({snapshots.length})
          </h2>
        </div>

        <div className="divide-y divide-[#232730]">
          {snapshots.map((snap) => (
            <div key={snap.id} className="py-3 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-[13.5px] font-medium text-[#F4F6F9] flex items-center gap-2">
                  <span className="font-mono text-[#33C6F4]">{snap.fecha_catalogo}</span>
                  <span className="truncate text-[#D2D7E0]">{snap.nombreArchivo}</span>
                </div>
                <div className="text-[12px] text-[#7D8798] mt-0.5 tabular-nums">
                  {snap.totalItems} repuestos · {snap.marcas.length} marcas · Guardada{' '}
                  {formatDateTimeEs(snap.importadoEn)}
                </div>
              </div>
              <button
                type="button"
                disabled={snapshots.length <= 1}
                onClick={() => {
                  deleteSnapshot(snap.id);
                  notify(`Lista ${snap.fecha_catalogo} eliminada`, 'info');
                }}
                className="p-2 rounded-lg text-[#6C7585] hover:text-red-400 hover:bg-[#1B1E24] disabled:opacity-30 shrink-0"
                aria-label={`Eliminar lista ${snap.fecha_catalogo}`}
                title={snapshots.length <= 1 ? 'Debe quedar al menos una lista' : 'Eliminar lista'}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Full Backup / Transfer PC */}
      <section className="bg-[#16181D] border border-[#33C6F4]/30 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#111215] border border-[#282C35] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-[#33C6F4]" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-[16px] font-semibold text-[#F4F6F9]">
              Respaldo completo (guardar copia o pasar a otra computadora)
            </h2>
            <p className="text-[12.5px] text-[#98A1B0] leading-relaxed">
              Tus listas PDF, cola de fotos, progreso publicado ({publishedCodes.size} códigos), reglas de Auto-Respuestas y ajustes se guardan en este navegador. Descarga una copia semanal o antes de limpiar el historial.
            </p>
          </div>
        </div>

        <input
          ref={backupInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            void handleImportBackup(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
          >
            <Download className="w-4 h-4 stroke-[2.2]" />
            <span>Descargar respaldo completo (.json)</span>
          </button>
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]"
          >
            <Upload className="w-4 h-4 text-[#33C6F4]" />
            <span>Restaurar respaldo (.json)</span>
          </button>
        </div>
      </section>

      {/* Restore Reference Data */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-[15.5px] font-semibold text-[#F4F6F9]">
            Restaurar datos de referencia
          </h2>
          <p className="text-[12.5px] text-[#8E97A6] mt-0.5">
            Vuelve a cargar el PDF 10/12/2026 (722 repuestos) y el JSON WABCO (13 con fotos).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmReset(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-red-500/40 hover:text-red-300 shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Restaurar</span>
        </button>
      </section>

      {confirmReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
            onClick={() => setConfirmReset(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-sm bg-[#16181D] border border-[#2F3440] rounded-xl p-6 space-y-4 shadow-2xl">
            <h3 className="font-display text-[17px] font-semibold text-[#F4F6F9]">
              ¿Restaurar datos iniciales?
            </h3>
            <p className="text-[13px] text-[#98A1B0] leading-relaxed">
              Se reemplazarán las listas y la cola local por los archivos de referencia (10/12/2026 y catalogo_WABCO.json).
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3.5 py-2 rounded-lg text-[13px] text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  resetToReferenceData();
                  setFactorDraft('1.6');
                  setNotaDraft(DEFAULT_NOTA_PUBLICACION);
                  setCarpetaDraft('publicaciones por publicar');
                  setConfirmReset(false);
                  notify('Datos de referencia restaurados', 'success');
                }}
                className="px-4 py-2 rounded-lg text-[13px] font-semibold bg-red-500/90 text-white hover:bg-red-500"
              >
                Sí, restaurar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
