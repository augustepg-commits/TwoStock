import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BatteryCharging,
  BellRing,
  CheckCircle2,
  Download,
  History,
  Home,
  ListChecks,
  MessageCircle,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wifi,
} from 'lucide-react';
import type { CatalogItem } from '../types/catalog';
import {
  evaluateAutoReplyPreview,
  type AutoReplyConfig,
  type AutoReplyRule,
} from '../utils/autoReplyScript';

interface AndroidAppPreviewProps {
  config: AutoReplyConfig;
  items: CatalogItem[];
  factor: number;
  onUpdateRule: (id: string, patch: Partial<AutoReplyRule>) => void;
  onUpdateConfig: (patch: Partial<AutoReplyConfig>) => void;
  onExportAndroidJson: () => void;
}

type PhoneTab = 'inicio' | 'probar' | 'reglas' | 'ajustes';

interface ActivityEntry {
  id: string;
  sender: string;
  incoming: string;
  reply: string;
  ruleName: string;
  time: string;
  skipped: boolean;
}

interface ActiveBanner {
  id: number;
  sender: string;
  incoming: string;
  status: 'reading' | 'sending' | 'replied' | 'skipped';
  reply?: string;
  ruleName?: string;
}

const SAMPLE_MESSAGES: Array<{ sender: string; text: string; label: string }> = [
  { sender: 'Joel Martínez', text: 'Hola. ¿Está disponible?', label: '¿Está disponible?' },
  { sender: 'Carlos Gómez', text: '¿Cuál es el precio y dónde están ubicados?', label: 'Precio / ubicación' },
  { sender: 'Luis Herrera', text: '¿Hacen envíos por MRW o Zoom?', label: 'Envíos' },
  { sender: 'Pedro Rojas', text: '¿Qué horario tienen los sábados?', label: 'Horario' },
  { sender: 'Ana Silva', text: 'ok gracias', label: 'Agradecimiento corto' },
];

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' });
}

export const AndroidAppPreview: React.FC<AndroidAppPreviewProps> = ({
  config,
  items,
  factor,
  onUpdateRule,
  onUpdateConfig,
  onExportAndroidJson,
}) => {
  const [phoneTab, setPhoneTab] = useState<PhoneTab>('inicio');
  const [serviceActive, setServiceActive] = useState(true);
  const [notifPermission, setNotifPermission] = useState(true);
  const [batteryFree, setBatteryFree] = useState(true);
  const [customMsg, setCustomMsg] = useState('');
  const [customSender, setCustomSender] = useState('Jesús Eduardo');
  const [banner, setBanner] = useState<ActiveBanner | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[]>([
    {
      id: 'seed_1',
      sender: 'Joel Martínez',
      incoming: 'Hola. ¿Está disponible?',
      reply: `¡Sí, seguimos disponibles! Estamos en ${config.ubicacion}.`,
      ruleName: '¿Sigue disponible?',
      time: '09:30',
      skipped: false,
    },
    {
      id: 'seed_2',
      sender: 'Ana Silva',
      incoming: 'ok gracias',
      reply: '',
      ruleName: 'Omitido (agradecimiento corto)',
      time: '09:18',
      skipped: true,
    },
  ]);

  const timersRef = useRef<number[]>([]);
  const bannerSeqRef = useRef(1);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  const repliedCount = useMemo(
    () => activity.filter((a) => !a.skipped).length,
    [activity]
  );
  const activeRulesCount = useMemo(
    () => config.reglas.filter((r) => r.activa).length,
    [config.reglas]
  );

  const firstCatalogItem = items[0];

  const triggerNotification = (sender: string, text: string) => {
    const cleanText = text.trim();
    if (!cleanText) return;

    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];

    const seq = ++bannerSeqRef.current;

    if (!serviceActive || !notifPermission) {
      setBanner({
        id: seq,
        sender,
        incoming: cleanText,
        status: 'skipped',
        ruleName: !notifPermission ? 'Sin permiso de notificaciones' : 'Bot en pausa',
      });
      const tHide = window.setTimeout(() => {
        setBanner((cur) => (cur?.id === seq ? null : cur));
      }, 3600);
      timersRef.current.push(tHide);
      return;
    }

    setBanner({
      id: seq,
      sender,
      incoming: cleanText,
      status: 'reading',
    });

    const t1 = window.setTimeout(() => {
      const result = evaluateAutoReplyPreview(cleanText, config, items, factor);
      const skipped = !result.reply;

      if (skipped) {
        setBanner({
          id: seq,
          sender,
          incoming: cleanText,
          status: 'skipped',
          ruleName: result.ruleName,
        });
        setActivity((prev) => [
          {
            id: `act_${Date.now()}`,
            sender,
            incoming: cleanText,
            reply: '',
            ruleName: result.ruleName,
            time: nowTimeLabel(),
            skipped: true,
          },
          ...prev.slice(0, 14),
        ]);
      } else {
        setBanner({
          id: seq,
          sender,
          incoming: cleanText,
          status: 'sending',
          reply: result.reply,
          ruleName: result.ruleName,
        });

        const t2 = window.setTimeout(() => {
          setBanner({
            id: seq,
            sender,
            incoming: cleanText,
            status: 'replied',
            reply: result.reply,
            ruleName: result.ruleName,
          });
          setActivity((prev) => [
            {
              id: `act_${Date.now()}`,
              sender,
              incoming: cleanText,
              reply: result.reply,
              ruleName: result.ruleName,
              time: nowTimeLabel(),
              skipped: false,
            },
            ...prev.slice(0, 14),
          ]);

          const tHide = window.setTimeout(() => {
            setBanner((cur) => (cur?.id === seq ? null : cur));
          }, 5200);
          timersRef.current.push(tHide);
        }, 700);
        timersRef.current.push(t2);
        return;
      }

      const tHide = window.setTimeout(() => {
        setBanner((cur) => (cur?.id === seq ? null : cur));
      }, 3800);
      timersRef.current.push(tHide);
    }, 650);

    timersRef.current.push(t1);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[360px_1fr] gap-6 items-start">
      {/* Interactive Android phone mockup */}
      <div className="mx-auto w-full max-w-[344px]">
        <div className="relative rounded-[40px] bg-[#0B0D11] border-[6px] border-[#262B35] shadow-[0_24px_70px_rgba(0,0,0,0.6)] overflow-hidden flex flex-col h-[680px]">
          {/* Android status bar */}
          <div className="relative z-20 flex items-center justify-between px-6 pt-3 pb-2 bg-[#0F1116] text-[11px] font-medium text-[#D2D7E0] select-none">
            <span>{nowTimeLabel()}</span>
            <div className="w-16 h-4 rounded-full bg-black border border-[#1E222A]" />
            <div className="flex items-center gap-1.5 text-[#9BA5B5]">
              <Wifi className="w-3.5 h-3.5" />
              <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />
            </div>
          </div>

          {/* Live incoming Messenger notification banner */}
          {banner && (
            <div className="absolute top-11 left-3 right-3 z-30 rounded-2xl bg-[#1D222B]/98 border border-[#33C6F4]/40 shadow-[0_12px_32px_rgba(0,0,0,0.65)] p-3 space-y-2 backdrop-blur-md">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#0084FF]/20 border border-[#0084FF]/40 flex items-center justify-center shrink-0">
                  <MessageCircle className="w-4 h-4 text-[#4DA3FF]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[#F4F6F9] truncate">
                      {banner.sender}
                    </span>
                    <span className="text-[10px] text-[#7D8798] shrink-0">Messenger</span>
                  </div>
                  <p className="text-[11.5px] text-[#C5CCD8] line-clamp-2 leading-snug">
                    {banner.incoming}
                  </p>
                </div>
              </div>

              <div className="pt-1.5 border-t border-[#2C313C] text-[10.5px]">
                {banner.status === 'reading' && (
                  <span className="text-[#33C6F4] flex items-center gap-1.5">
                    <Sparkles className="w-3 h-3 animate-pulse" />
                    Leyendo notificación en segundo plano...
                  </span>
                )}
                {banner.status === 'sending' && (
                  <span className="text-amber-300 flex items-center gap-1.5">
                    <Send className="w-3 h-3" />
                    Enviando vía botón &ldquo;Responder&rdquo; ({banner.ruleName})...
                  </span>
                )}
                {banner.status === 'replied' && (
                  <div className="space-y-1">
                    <span className="text-emerald-400 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Respondido en silencio sin abrir Messenger
                    </span>
                    <p className="text-[10.5px] text-[#DCE2EC] bg-[#13161C] rounded-lg px-2 py-1 line-clamp-2">
                      {banner.reply}
                    </p>
                  </div>
                )}
                {banner.status === 'skipped' && (
                  <span className="text-[#9BA5B5]">
                    Omitido: {banner.ruleName}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* App header inside phone */}
          <div className="px-4 py-3 bg-[#12151B] border-b border-[#232730] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg brand-gradient-bg flex items-center justify-center text-[#0B0D11] font-display font-bold text-[12px]">
                2S
              </div>
              <div>
                <div className="text-[13px] font-bold text-[#F4F6F9] leading-tight">
                  TwoStock Respuestas
                </div>
                <div className="text-[10px] text-[#7D8798]">
                  Android · Segundo plano
                </div>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                serviceActive && notifPermission
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              }`}
            >
              {serviceActive && notifPermission ? 'Activo' : 'Pausa'}
            </span>
          </div>

          {/* Phone content area */}
          <div className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-3 bg-[#0F1116]">
            {phoneTab === 'inicio' && (
              <>
                <div className="rounded-2xl bg-[#161920] border border-[#262B35] p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[13px] font-semibold text-[#F4F6F9]">
                      Auto-respuesta activa
                    </div>
                    <div className="text-[11px] text-[#8E97A6] leading-snug mt-0.5">
                      {serviceActive
                        ? 'Responde notificaciones de Messenger sin abrir la app.'
                        : 'En pausa: no responderá mensajes entrantes.'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setServiceActive((v) => !v)}
                    aria-label="Alternar servicio de auto-respuesta"
                    className={`w-12 h-7 rounded-full p-0.5 transition-colors shrink-0 ${
                      serviceActive ? 'bg-[#33C6F4]' : 'bg-[#2C313C]'
                    }`}
                  >
                    <div
                      className={`w-6 h-6 rounded-full bg-[#0B0D11] transition-transform ${
                        serviceActive ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-[#161920] border border-[#262B35] p-3">
                    <div className="text-[10.5px] text-[#8E97A6]">Respuestas hoy</div>
                    <div className="font-display text-[22px] font-bold text-[#F4F6F9] tabular-nums mt-0.5">
                      {repliedCount}
                    </div>
                    <div className="text-[10px] text-emerald-400">
                      Límite {config.maxPorHora}/hora
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#161920] border border-[#262B35] p-3">
                    <div className="text-[10.5px] text-[#8E97A6]">Reglas activas</div>
                    <div className="font-display text-[22px] font-bold text-[#F4F6F9] tabular-nums mt-0.5">
                      {activeRulesCount}
                    </div>
                    <div className="text-[10px] text-[#33C6F4]">
                      {config.incluirCatalogo ? `${items.length} repuestos` : 'Sin catálogo'}
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#161920] border border-[#262B35] p-3 space-y-2">
                  <div className="text-[11px] font-semibold text-[#9BA5B5] uppercase tracking-wider">
                    Permisos en Android
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifPermission((v) => !v)}
                    className="w-full flex items-center justify-between text-left py-1"
                  >
                    <span className="flex items-center gap-2 text-[12px] text-[#E4E8EF]">
                      <BellRing className="w-3.5 h-3.5 text-[#33C6F4]" />
                      Acceso a notificaciones
                    </span>
                    <span className={`text-[10.5px] font-semibold ${notifPermission ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {notifPermission ? 'Permitido' : 'Falta'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBatteryFree((v) => !v)}
                    className="w-full flex items-center justify-between text-left py-1 border-t border-[#232730]"
                  >
                    <span className="flex items-center gap-2 text-[12px] text-[#E4E8EF]">
                      <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />
                      Sin ahorro de batería
                    </span>
                    <span className={`text-[10.5px] font-semibold ${batteryFree ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {batteryFree ? 'Listo' : 'Revisar'}
                    </span>
                  </button>
                  <div className="pt-1.5 border-t border-[#232730] text-[10.5px] text-[#7D8798] flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#33C6F4] shrink-0" />
                    No pide Accesibilidad ni control de pantalla.
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#9BA5B5] flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5" />
                      Actividad reciente
                    </span>
                    <button
                      type="button"
                      onClick={() => setPhoneTab('probar')}
                      className="text-[10.5px] font-semibold text-[#33C6F4]"
                    >
                      Probar notificación
                    </button>
                  </div>
                  {activity.slice(0, 4).map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl bg-[#161920] border border-[#232730] p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[#F4F6F9] truncate">
                          {entry.sender}
                        </span>
                        <span className="text-[10px] text-[#697386] shrink-0">{entry.time}</span>
                      </div>
                      <p className="text-[11px] text-[#9BA5B5] truncate">
                        &ldquo;{entry.incoming}&rdquo;
                      </p>
                      <div className={`text-[10px] font-medium ${entry.skipped ? 'text-[#7D8798]' : 'text-emerald-400'}`}>
                        {entry.skipped ? entry.ruleName : `Respondido · ${entry.ruleName}`}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {phoneTab === 'probar' && (
              <div className="space-y-3">
                <div className="rounded-xl bg-[#161920] border border-[#262B35] p-3 space-y-1">
                  <div className="text-[12.5px] font-semibold text-[#F4F6F9]">
                    Simular notificación entrante
                  </div>
                  <p className="text-[11px] text-[#8E97A6] leading-snug">
                    Dispara una notificación falsa de Messenger arriba para ver cómo responde en segundo plano usando tus reglas reales.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10.5px] uppercase tracking-wider text-[#7D8798] font-semibold">
                    Pruebas rápidas
                  </div>
                  {SAMPLE_MESSAGES.map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      onClick={() => triggerNotification(sample.sender, sample.text)}
                      className="w-full text-left rounded-xl bg-[#161920] border border-[#262B35] hover:border-[#33C6F4]/60 px-3 py-2 transition-colors"
                    >
                      <div className="text-[11.5px] font-semibold text-[#F4F6F9]">
                        {sample.label}
                      </div>
                      <div className="text-[10.5px] text-[#8E97A6] truncate">
                        {sample.sender}: {sample.text}
                      </div>
                    </button>
                  ))}
                  {firstCatalogItem && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerNotification(
                          'Roberto Díaz',
                          `Hola, ¿precio del ${firstCatalogItem.codigo} ${firstCatalogItem.item.slice(0, 28)}?`
                        )
                      }
                      className="w-full text-left rounded-xl bg-[#161920] border border-[#33C6F4]/35 hover:border-[#33C6F4] px-3 py-2 transition-colors"
                    >
                      <div className="text-[11.5px] font-semibold text-[#33C6F4]">
                        Probar con repuesto de tu lista
                      </div>
                      <div className="text-[10.5px] text-[#8E97A6] truncate">
                        {firstCatalogItem.codigo} · {firstCatalogItem.item}
                      </div>
                    </button>
                  )}
                </div>

                <div className="rounded-xl bg-[#161920] border border-[#262B35] p-3 space-y-2">
                  <input
                    value={customSender}
                    onChange={(e) => setCustomSender(e.target.value)}
                    placeholder="Nombre del comprador"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F1116] border border-[#2C313C] text-[11.5px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
                  />
                  <textarea
                    rows={2}
                    value={customMsg}
                    onChange={(e) => setCustomMsg(e.target.value)}
                    placeholder="Escribe una pregunta personalizada..."
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F1116] border border-[#2C313C] text-[11.5px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!customMsg.trim()) return;
                      triggerNotification(customSender.trim() || 'Comprador', customMsg);
                      setCustomMsg('');
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-[12px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    <span>Simular mensaje entrante</span>
                  </button>
                </div>
              </div>
            )}

            {phoneTab === 'reglas' && (
              <div className="space-y-2">
                <div className="text-[11px] text-[#8E97A6] px-0.5">
                  Sincronizadas con tus reglas de TwoStock ({activeRulesCount}/{config.reglas.length} activas).
                </div>
                {config.reglas.map((rule) => (
                  <div
                    key={rule.id}
                    className={`rounded-xl bg-[#161920] border p-2.5 space-y-1 transition-opacity ${
                      rule.activa ? 'border-[#262B35]' : 'border-[#20242C] opacity-55'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-[#F4F6F9] truncate">
                        {rule.nombre}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateRule(rule.id, { activa: !rule.activa })}
                        className={`w-9 h-5 rounded-full p-0.5 shrink-0 transition-colors ${
                          rule.activa ? 'bg-[#33C6F4]' : 'bg-[#2C313C]'
                        }`}
                        aria-label={`Activar o desactivar ${rule.nombre}`}
                      >
                        <div
                          className={`w-4 h-4 rounded-full bg-[#0B0D11] transition-transform ${
                            rule.activa ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                    <p className="text-[10.5px] text-[#8E97A6] line-clamp-2 leading-snug">
                      {rule.respuesta}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {phoneTab === 'ajustes' && (
              <div className="space-y-2.5">
                <div className="rounded-xl bg-[#161920] border border-[#262B35] p-3 space-y-2.5 text-[11.5px]">
                  <div className="font-semibold text-[#F4F6F9]">Seguridad anti-spam</div>
                  <label className="flex items-center justify-between gap-2 text-[#C5CCD8]">
                    <span>Espera antes de responder</span>
                    <span className="font-mono text-[#33C6F4] tabular-nums">
                      {config.pausaMinSeg}-{config.pausaMaxSeg}s
                    </span>
                  </label>
                  <label className="flex items-center justify-between gap-2 text-[#C5CCD8]">
                    <span>Máximo por hora</span>
                    <input
                      type="number"
                      min={1}
                      value={config.maxPorHora}
                      onChange={(e) =>
                        onUpdateConfig({ maxPorHora: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="w-16 text-right px-2 py-1 rounded bg-[#0F1116] border border-[#2C313C] text-[11.5px] font-mono text-[#F4F6F9]"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-[#C5CCD8]">
                    <span>Pausa por chat (seg)</span>
                    <input
                      type="number"
                      min={15}
                      value={config.cooldownChatSeg}
                      onChange={(e) =>
                        onUpdateConfig({
                          cooldownChatSeg: Math.max(15, Number(e.target.value) || 15),
                        })
                      }
                      className="w-16 text-right px-2 py-1 rounded bg-[#0F1116] border border-[#2C313C] text-[11.5px] font-mono text-[#F4F6F9]"
                    />
                  </label>
                </div>

                <div className="rounded-xl bg-[#161920] border border-[#262B35] p-3 space-y-2 text-[11.5px]">
                  <div className="font-semibold text-[#F4F6F9]">Apps escuchadas</div>
                  <div className="flex items-center justify-between text-[#C5CCD8]">
                    <span>Facebook Messenger</span>
                    <span className="text-emerald-400 font-semibold text-[10.5px]">Sí</span>
                  </div>
                  <div className="flex items-center justify-between text-[#8E97A6]">
                    <span>WhatsApp / otras</span>
                    <span className="text-[10.5px]">Opcional</span>
                  </div>
                </div>

                <div className="rounded-xl bg-[#161920] border border-[#262B35] p-3 space-y-2 text-[11.5px]">
                  <div className="font-semibold text-[#F4F6F9]">Datos del negocio</div>
                  <div className="text-[10.5px] text-[#8E97A6] space-y-1">
                    <p><strong className="text-[#D2D7E0]">Ubicación:</strong> {config.ubicacion}</p>
                    <p><strong className="text-[#D2D7E0]">Contacto:</strong> {config.contacto}</p>
                    <p><strong className="text-[#D2D7E0]">Envíos:</strong> {config.envios}</p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Bottom navigation inside phone */}
          <div className="grid grid-cols-4 bg-[#12151B] border-t border-[#232730] px-2 pt-2 pb-3">
            {[
              { id: 'inicio', label: 'Inicio', icon: Home },
              { id: 'probar', label: 'Simular', icon: BellRing },
              { id: 'reglas', label: 'Reglas', icon: ListChecks },
              { id: 'ajustes', label: 'Ajustes', icon: Settings },
            ].map((item) => {
              const Icon = item.icon;
              const active = phoneTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPhoneTab(item.id as PhoneTab)}
                  className={`flex flex-col items-center gap-0.5 py-1 rounded-lg transition-colors ${
                    active ? 'text-[#33C6F4]' : 'text-[#7D8798] hover:text-[#D2D7E0]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] font-medium">{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Gesture bar */}
          <div className="flex justify-center pb-2 bg-[#12151B]">
            <div className="w-24 h-1 rounded-full bg-[#3A4150]" />
          </div>
        </div>
      </div>

      {/* Side explanation & real JSON export */}
      <div className="space-y-4">
        <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-[#33C6F4]" />
            <h2 className="text-[16px] font-semibold text-[#F4F6F9]">
              Vista previa de la app TwoStock para Android
            </h2>
          </div>
          <p className="text-[13px] text-[#9BA5B5] leading-relaxed">
            Así se vería la app móvil de auto-respuestas trabajando en segundo plano. Prueba la pestaña <strong className="text-[#F4F6F9]">Simular</strong> dentro del teléfono para ver cómo llega una notificación de Messenger y el bot responde en silencio sin abrir la app.
          </p>
          <p className="text-[12px] text-[#7D8798] leading-relaxed">
            Nota: esta pantalla es un <strong className="text-[#D2D7E0]">prototipo interactivo</strong> conectado a tus reglas y catálogo actuales. Desde un navegador web no es posible instalar ni leer notificaciones reales de Android; para usarlo de verdad se necesita el APK nativo.
          </p>
        </section>

        <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-3">
          <h3 className="text-[14.5px] font-semibold text-[#F4F6F9]">
            Qué hace y qué no hace en tu celular
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px]">
            <div className="rounded-lg bg-[#111215] border border-emerald-500/25 p-3.5 space-y-1.5">
              <div className="font-semibold text-emerald-300">Sí funciona muy bien</div>
              <ul className="space-y-1 text-[#C5CCD8]">
                <li>• Corre en segundo plano con pantalla apagada.</li>
                <li>• Responde desde la notificación sin abrir Messenger.</li>
                <li>• Usa tus reglas, datos de negocio y catálogo.</li>
                <li>• Omite agradecimientos cortos y respeta límites.</li>
              </ul>
            </div>
            <div className="rounded-lg bg-[#111215] border border-amber-500/25 p-3.5 space-y-1.5">
              <div className="font-semibold text-amber-300">Limitaciones reales</div>
              <ul className="space-y-1 text-[#C5CCD8]">
                <li>• Solo responde mensajes que generen notificación.</li>
                <li>• No revisa chats viejos ya leídos o silenciados.</li>
                <li>• Requiere desactivar el ahorro de batería.</li>
                <li>• No descarga fotos ni publica en Marketplace.</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-3">
          <h3 className="text-[14.5px] font-semibold text-[#F4F6F9]">
            Exportar configuración para Android
          </h3>
          <p className="text-[12.5px] text-[#9BA5B5]">
            Descarga tus {activeRulesCount} reglas activas, datos del negocio, límites anti-spam y {config.incluirCatalogo ? `${items.length} repuestos de la lista activa` : 'sin catálogo'} en un archivo JSON listo para importar en el APK.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={onExportAndroidJson}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
            >
              <Download className="w-4 h-4 stroke-[2.3]" />
              <span>Descargar twostock_reglas_android.json</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPhoneTab('probar');
                triggerNotification('Joel Martínez', 'Hola. ¿Está disponible?');
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]/60"
            >
              <BellRing className="w-4 h-4 text-[#33C6F4]" />
              <span>Lanzar notificación de prueba</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
