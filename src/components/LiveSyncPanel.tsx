import React from 'react';
import {
  FileCheck2,
  Pause,
  Play,
  Plug,
  PlugZap,
  RefreshCw,
  SkipForward,
  Square,
  Unplug,
} from 'lucide-react';
import { useLiveSync } from '../context/LiveSyncContext';

interface LiveSyncPanelProps {
  compact?: boolean;
}

export const LiveSyncPanel: React.FC<LiveSyncPanelProps> = ({ compact = false }) => {
  const {
    bridgeEnabled,
    bridgeConnected,
    bridgeChecking,
    bridgeState,
    bridgeLastSyncAt,
    bridgeSyncedNewCount,
    setBridgeEnabled,
    sendBridgeAction,
    refreshBridgeNow,
    fileWatchSupported,
    watchingFile,
    watchedFileName,
    fileLastSyncAt,
    fileSyncedTotal,
    startWatchingFile,
    stopWatchingFile,
  } = useLiveSync();

  const idx = bridgeState?.idx ?? 0;
  const meta = bridgeState?.meta ?? 0;
  const pct = meta > 0 ? Math.min(100, Math.round((idx / meta) * 100)) : 0;
  const pubOk = bridgeState?.publicados ?? 0;
  const pubErr = bridgeState?.errores ?? 0;
  const pubSkip = bridgeState?.omitidos ?? 0;

  let statusLabel = 'Esperando script local';
  let dotColor = 'bg-[#697386]';
  if (bridgeConnected && bridgeState) {
    if (bridgeState.detener || bridgeState.fase === 'deteniendo') {
      statusLabel = 'Deteniendo...';
      dotColor = 'bg-red-400';
    } else if (bridgeState.fase === 'finalizado') {
      statusLabel = 'Finalizado';
      dotColor = 'bg-emerald-400';
    } else if (bridgeState.pausado) {
      statusLabel = bridgeState.restante_txt
        ? `Pausado · ${bridgeState.restante_txt}`
        : 'Pausado';
      dotColor = 'bg-amber-400';
    } else if (bridgeState.fase === 'descanso_tanda') {
      statusLabel = bridgeState.restante_txt
        ? `Descanso · ${bridgeState.restante_txt}`
        : 'Descanso entre tandas';
      dotColor = 'bg-[#33C6F4]';
    } else if (bridgeState.fase === 'espera_seguridad') {
      statusLabel = bridgeState.restante_txt
        ? `Espera · ${bridgeState.restante_txt}`
        : 'Esperando siguiente';
      dotColor = 'bg-[#33C6F4]';
    } else {
      statusLabel = 'Publicando en vivo';
      dotColor = 'bg-emerald-400 animate-pulse';
    }
  }

  return (
    <div className={compact ? 'space-y-3' : 'bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-3.5'}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full shrink-0 ${bridgeConnected || watchingFile ? dotColor : 'bg-[#454D5E]'}`} />
            <h3 className="text-[13.5px] font-semibold text-[#F4F6F9]">
              Sincronización automática en vivo
            </h3>
          </div>
          {!compact && (
            <p className="text-[12px] text-[#9BA5B5]">
              Conecta el script del Paso 5 (<span className="font-mono text-[#D2D7E0]">v2.16+</span>) y/o vigila{' '}
              <span className="font-mono text-[#D2D7E0]">publicados_fb.json</span> para actualizar tu catálogo solo.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {bridgeEnabled ? (
            <>
              <button
                type="button"
                onClick={() => void refreshBridgeNow()}
                title="Reintentar conexión"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]/50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#33C6F4] ${bridgeChecking ? 'animate-spin' : ''}`} />
                <span>{bridgeConnected ? 'Conectado' : 'Buscando...'}</span>
              </button>
              <button
                type="button"
                onClick={() => setBridgeEnabled(false)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-[#9BA5B5] bg-[#1B1E24] border border-[#2C313C] hover:text-[#F4F6F9]"
              >
                <Unplug className="w-3.5 h-3.5" />
                <span>Desconectar</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setBridgeEnabled(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4] hover:text-[#F4F6F9]"
            >
              <Plug className="w-3.5 h-3.5 text-[#33C6F4]" />
              <span>Conectar al script</span>
            </button>
          )}

          {fileWatchSupported ? (
            watchingFile ? (
              <button
                type="button"
                onClick={stopWatchingFile}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/35 hover:bg-emerald-500/20"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>Vigilando {watchedFileName}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startWatchingFile()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-emerald-400/50 hover:text-[#F4F6F9]"
              >
                <FileCheck2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Vigilar publicados_fb.json</span>
              </button>
            )
          ) : (
            <span className="text-[11.5px] text-[#7D8798]">
              Vigilar archivo solo está disponible en Chrome o Edge.
            </span>
          )}
        </div>
      </div>

      {/* Estado en vivo del puente local cuando está conectado */}
      {bridgeEnabled && bridgeConnected && bridgeState && (
        <div className="bg-[#16181D] border border-[#282C35] rounded-lg p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <PlugZap className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-[13px] font-semibold text-[#F4F6F9]">{statusLabel}</span>
              {bridgeState.titulo_actual && (
                <span className="text-[12px] text-[#9BA5B5] truncate max-w-[260px]">
                  · {bridgeState.titulo_actual}
                </span>
              )}
            </div>
            <span className="text-[12.5px] font-mono tabular-nums text-[#F4F6F9]">
              {meta > 0 ? `Publicación ${idx} de ${meta} (${pct}%)` : 'Preparando lote...'}
            </span>
          </div>

          <div className="h-1.5 rounded-full bg-[#111215] overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#33C6F4] to-[#3E82F7] transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-3 text-[12px] font-medium tabular-nums">
              <span className="text-emerald-400">
                ✓ {pubOk} {pubOk === 1 ? 'exitosa' : 'exitosas'}
              </span>
              <span className="text-red-400">✕ {pubErr} con error</span>
              {pubSkip > 0 && (
                <span className="text-[#9BA5B5]">
                  ⏭ {pubSkip} {pubSkip === 1 ? 'omitida' : 'omitidas'}
                </span>
              )}
              {bridgeLastSyncAt && (
                <span className="text-[11.5px] text-[#697386] font-normal">
                  Actualizado {bridgeLastSyncAt}
                </span>
              )}
            </div>

            {bridgeState.fase !== 'finalizado' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void sendBridgeAction('toggle')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[12px] font-semibold ${
                    bridgeState.pausado
                      ? 'bg-[#33C6F4] text-[#0B0D11] hover:opacity-90'
                      : 'bg-amber-500 text-[#0B0D11] hover:bg-amber-400'
                  }`}
                >
                  {bridgeState.pausado ? (
                    <>
                      <Play className="w-3 h-3 fill-current" />
                      <span>Reanudar</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3 h-3 fill-current" />
                      <span>Pausar</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void sendBridgeAction('pause_min', 10)}
                  className="px-2 py-1 rounded-md text-[11.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]/50"
                >
                  10m
                </button>
                <button
                  type="button"
                  onClick={() => void sendBridgeAction('skip')}
                  title="Saltar espera actual"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]/50"
                >
                  <SkipForward className="w-3 h-3" />
                  <span>Saltar</span>
                </button>
                <button
                  type="button"
                  onClick={() => void sendBridgeAction('stop')}
                  title="Detener guardando progreso"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] font-medium text-red-300 bg-[#1B1E24] border border-red-500/30 hover:bg-red-500/15"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Detener</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Aviso suave si está buscando el script local */}
      {bridgeEnabled && !bridgeConnected && (
        <p className="text-[12px] text-[#9BA5B5] leading-relaxed">
          Esperando al script <span className="font-mono text-[#D2D7E0]">v2.16+</span> en{' '}
          <span className="font-mono text-[#D2D7E0]">127.0.0.1:8765</span>. Al ejecutar el `.py` se conectará solo (si Chrome pide permiso de red local, pulsa Permitir).
        </p>
      )}

      {/* Resumen de sincronización de archivo vigilado */}
      {(watchingFile || bridgeSyncedNewCount > 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-[#8E97A6]">
          {watchingFile && (
            <span>
              Archivo vigilado: <strong className="text-[#D2D7E0]">{watchedFileName}</strong>
              {fileLastSyncAt ? ` · última lectura ${fileLastSyncAt}` : ''}
              {fileSyncedTotal > 0 ? ` · ${fileSyncedTotal} nueva(s) marcada(s)` : ''}
            </span>
          )}
          {bridgeSyncedNewCount > 0 && (
            <span className="text-emerald-400">
              +{bridgeSyncedNewCount} marcada(s) en vivo desde Python
            </span>
          )}
        </div>
      )}
    </div>
  );
};
