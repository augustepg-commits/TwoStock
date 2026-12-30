import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageSquareText,
  Monitor,
  Plus,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCatalog } from '../context/CatalogContext';
import { calcSalePrice, downloadTextFile } from '../utils/catalogUtils';
import {
  DEFAULT_AUTO_REPLY_CONFIG,
  buildAutoReplyPythonScript,
  evaluateAutoReplyPreview,
  type AutoReplyConfig,
  type AutoReplyRule,
  type TrainingExample,
} from '../utils/autoReplyScript';
import { AndroidAppPreview } from '../components/AndroidAppPreview';
import { TrainingPanel } from '../components/TrainingPanel';

const STORAGE_KEY = 'twostock_auto_reply_cfg_v1';
const V15_MIGRATION_KEY = 'twostock_auto_reply_v15_migrated';

function loadSavedConfig(): AutoReplyConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_AUTO_REPLY_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AutoReplyConfig>;
    const merged: AutoReplyConfig = {
      ...DEFAULT_AUTO_REPLY_CONFIG,
      ...parsed,
      reglas: Array.isArray(parsed.reglas) && parsed.reglas.length > 0
        ? parsed.reglas
        : DEFAULT_AUTO_REPLY_CONFIG.reglas,
    };
    if (!localStorage.getItem(V15_MIGRATION_KEY)) {
      merged.revisarAtrasados = true;
      localStorage.setItem(V15_MIGRATION_KEY, '1');
    }
    return merged;
  } catch {
    return DEFAULT_AUTO_REPLY_CONFIG;
  }
}

const RULE_PRESETS: Array<{ label: string; nombre: string; palabrasClave: string; respuesta: string }> = [
  {
    label: 'Métodos de pago',
    nombre: '¿Qué métodos de pago aceptan?',
    palabrasClave: 'pago, pagos, pagomovil, pago movil, zelle, transferencia, efectivo, binance, divisa, divisas',
    respuesta: 'Aceptamos pago móvil, transferencia bancaria, efectivo y divisas. Para confirmar los datos de pago escríbenos al {contacto}.',
  },
  {
    label: 'Garantía',
    nombre: '¿Tienen garantía?',
    palabrasClave: 'garantia, garantía, cambio, defecto, devolucion, devolución',
    respuesta: 'Todos nuestros repuestos cuentan con garantía por defecto de fábrica. Consúltanos los detalles al {contacto}.',
  },
  {
    label: 'Mayorista',
    nombre: 'Precios al mayor / Talleres',
    palabrasClave: 'mayor, mayorista, cantidad, descuento, talleres, flota, distribuidor',
    respuesta: 'Sí manejamos atención para talleres y compras por cantidad. Envíanos tu lista al {contacto} para cotizarte.',
  },
  {
    label: 'Factura',
    nombre: '¿Entregan factura?',
    palabrasClave: 'factura, fiscal, seniat, recibo, nota de entrega',
    respuesta: 'Para información de facturación y nota de entrega, escríbenos directamente al {contacto}.',
  },
];

const PLACEHOLDER_CHIPS = ['{precio_info}', '{ubicacion}', '{contacto}', '{horario}', '{envios}'];

export const AutoRespuestasView: React.FC = () => {
  const { activeSnapshot, settings, notify } = useCatalog();
  const [config, setConfig] = useState<AutoReplyConfig>(() => loadSavedConfig());
  const [mode, setMode] = useState<'pc' | 'entrenar' | 'android'>('pc');
  const [confirmReset, setConfirmReset] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [testMessage, setTestMessage] = useState('Hola, ¿dónde están ubicados y cuál es el precio del turbo?');
  const [showNewRuleForm, setShowNewRuleForm] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftKeywords, setDraftKeywords] = useState('');
  const [draftReply, setDraftReply] = useState('');
  const newRuleBoxRef = useRef<HTMLDivElement>(null);
  const draftNameInputRef = useRef<HTMLInputElement>(null);
  const importAndroidRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore quota errors
    }
  }, [config]);

  useEffect(() => {
    const onExternalUpdate = () => {
      setConfig(loadSavedConfig());
    };
    window.addEventListener('twostock-auto-reply-updated', onExternalUpdate);
    return () => window.removeEventListener('twostock-auto-reply-updated', onExternalUpdate);
  }, []);

  const scriptPayload = useMemo(
    () => buildAutoReplyPythonScript(config, activeSnapshot.items, settings.factorVenta),
    [config, activeSnapshot.items, settings.factorVenta]
  );

  const preview = useMemo(
    () => evaluateAutoReplyPreview(testMessage, config, activeSnapshot.items, settings.factorVenta),
    [testMessage, config, activeSnapshot.items, settings.factorVenta]
  );

  const copyText = async (text: string, id: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(id);
    notify(msg, 'success');
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
  };

  const updateRule = (id: string, patch: Partial<AutoReplyRule>) => {
    setConfig((prev) => ({
      ...prev,
      reglas: prev.reglas.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const openNewRuleForm = () => {
    setShowNewRuleForm(true);
    window.setTimeout(() => {
      newRuleBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      draftNameInputRef.current?.focus();
    }, 60);
  };

  const applyPreset = (preset: (typeof RULE_PRESETS)[number]) => {
    setDraftName(preset.nombre);
    setDraftKeywords(preset.palabrasClave);
    setDraftReply(preset.respuesta);
    setShowNewRuleForm(true);
  };

  const saveNewRule = () => {
    const nombre = draftName.trim();
    const palabrasClave = draftKeywords.trim();
    const respuesta = draftReply.trim();
    if (!nombre || !palabrasClave || !respuesta) {
      notify('Completa nombre, palabras clave y respuesta para añadir la regla.', 'warning');
      return;
    }
    const newRule: AutoReplyRule = {
      id: `regla_${Date.now()}`,
      nombre,
      activa: true,
      palabrasClave,
      respuesta,
    };
    setConfig((prev) => ({
      ...prev,
      reglas: [...prev.reglas, newRule],
    }));
    setDraftName('');
    setDraftKeywords('');
    setDraftReply('');
    setShowNewRuleForm(false);
    notify(`Regla "${nombre}" añadida (${config.reglas.length + 1} en total)`, 'success');
  };

  const removeRule = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      reglas: prev.reglas.filter((r) => r.id !== id),
    }));
  };

  const exportAndroidJson = () => {
    const compactCatalog = config.incluirCatalogo
      ? activeSnapshot.items.map((it) => {
          const usd = calcSalePrice(it.precio_1_dolares, settings.factorVenta);
          const bs = calcSalePrice(it.precio_2_bolivares, settings.factorVenta);
          return {
            codigo: it.codigo.trim(),
            marca: it.marca.trim(),
            item: it.item.trim(),
            precioUsd: config.redondearPrecio ? Math.round(usd) : Number(usd.toFixed(2)),
            precioBs: config.redondearPrecio ? Math.round(bs) : Number(bs.toFixed(2)),
            existencia: it.existenciaNum,
          };
        })
      : [];
    const payload = {
      app: 'TwoStock Respuestas Android',
      version: 2,
      exportadoEn: new Date().toISOString(),
      negocio: {
        ubicacion: config.ubicacion.trim(),
        contacto: config.contacto.trim(),
        horario: config.horario.trim(),
        envios: config.envios.trim(),
        mensajeRespaldo: config.mensajeRespaldo.trim(),
      },
      seguridad: {
        pausaMinSeg: config.pausaMinSeg,
        pausaMaxSeg: config.pausaMaxSeg,
        maxPorHora: config.maxPorHora,
        cooldownChatSeg: config.cooldownChatSeg,
        omitirAgradecimientosCortos: true,
        enviarRespaldoSinRegla: false,
        ignorarFrasesVendedor: true,
        chatsIgnorados: [],
        appsEscuchadas: ['com.facebook.orca'],
      },
      reglas: config.reglas.map((r) => ({
        id: r.id,
        nombre: r.nombre.trim(),
        activa: r.activa,
        claves: r.palabrasClave
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean),
        respuesta: r.respuesta.trim(),
      })),
      entrenamiento: {
        correcciones: (config.entrenamiento || [])
          .filter((e) => e.calificacion === 'negativa' && !e.omitirPregunta && Boolean(e.respuestaIdeal?.trim()))
          .map((e) => ({
            pregunta: e.pregunta.trim(),
            respuesta: (e.respuestaIdeal || '').trim(),
            nota: (e.nota || '').trim(),
          })),
        omitir: (config.entrenamiento || [])
          .filter((e) => e.calificacion === 'negativa' && Boolean(e.omitirPregunta))
          .map((e) => ({
            pregunta: e.pregunta.trim(),
            nota: (e.nota || '').trim(),
          })),
      },
      catalogo: compactCatalog,
    };
    downloadTextFile(
      'twostock_reglas_android.json',
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    notify('Descargado twostock_reglas_android.json', 'success');
  };

  const handleImportAndroidJson = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        notify('El archivo seleccionado no es un JSON válido.', 'error');
        return;
      }
      const neg = (parsed.negocio && typeof parsed.negocio === 'object' ? parsed.negocio : {}) as Record<string, unknown>;
      const seg = (parsed.seguridad && typeof parsed.seguridad === 'object' ? parsed.seguridad : {}) as Record<string, unknown>;
      const rawRules = Array.isArray(parsed.reglas) ? parsed.reglas : [];
      const importedRules: AutoReplyRule[] = rawRules
        .map((r, i) => {
          const obj = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
          const respuesta = String(obj.respuesta ?? '').trim();
          if (!respuesta) return null;
          const claves = Array.isArray(obj.claves)
            ? obj.claves.map((k) => String(k).trim()).filter(Boolean).join(', ')
            : String(obj.palabrasClave ?? '').trim();
          return {
            id: String(obj.id || `regla_imp_${i}`),
            nombre: String(obj.nombre || `Regla ${i + 1}`).trim(),
            activa: obj.activa !== false,
            palabrasClave: claves,
            respuesta,
          };
        })
        .filter((r): r is AutoReplyRule => r !== null);

      const ent = (parsed.entrenamiento && typeof parsed.entrenamiento === 'object' ? parsed.entrenamiento : {}) as Record<string, unknown>;
      const corrArr = Array.isArray(ent.correcciones) ? ent.correcciones : [];
      const omitArr = Array.isArray(ent.omitir) ? ent.omitir : [];
      const existingQs = new Set(
        (config.entrenamiento || []).map((e) => e.pregunta.trim().toLowerCase())
      );
      const todayIso = new Date().toISOString();
      const addedExamples: TrainingExample[] = [];
      for (const raw of corrArr) {
        const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
        const q = String(o.pregunta ?? '').trim();
        const r = String(o.respuesta ?? '').trim();
        if (!q || !r || existingQs.has(q.toLowerCase())) continue;
        existingQs.add(q.toLowerCase());
        addedExamples.push({
          id: `imp_c_${Date.now()}_${addedExamples.length}`,
          pregunta: q,
          respuestaDada: '',
          reglaNombre: 'Importado desde Android',
          calificacion: 'negativa',
          respuestaIdeal: r,
          omitirPregunta: false,
          nota: String(o.nota ?? '').trim(),
          fecha: todayIso,
        });
      }
      for (const raw of omitArr) {
        const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
        const q = String(o.pregunta ?? '').trim();
        if (!q || existingQs.has(q.toLowerCase())) continue;
        existingQs.add(q.toLowerCase());
        addedExamples.push({
          id: `imp_o_${Date.now()}_${addedExamples.length}`,
          pregunta: q,
          respuestaDada: '',
          reglaNombre: 'Importado desde Android',
          calificacion: 'negativa',
          omitirPregunta: true,
          nota: String(o.nota ?? '').trim(),
          fecha: todayIso,
        });
      }

      setConfig((prev) => ({
        ...prev,
        ubicacion: typeof neg.ubicacion === 'string' && neg.ubicacion.trim() ? neg.ubicacion.trim() : prev.ubicacion,
        contacto: typeof neg.contacto === 'string' && neg.contacto.trim() ? neg.contacto.trim() : prev.contacto,
        horario: typeof neg.horario === 'string' && neg.horario.trim() ? neg.horario.trim() : prev.horario,
        envios: typeof neg.envios === 'string' && neg.envios.trim() ? neg.envios.trim() : prev.envios,
        mensajeRespaldo:
          typeof neg.mensajeRespaldo === 'string' && neg.mensajeRespaldo.trim()
            ? neg.mensajeRespaldo.trim()
            : prev.mensajeRespaldo,
        pausaMinSeg:
          typeof seg.pausaMinSeg === 'number' && seg.pausaMinSeg >= 1 ? seg.pausaMinSeg : prev.pausaMinSeg,
        pausaMaxSeg:
          typeof seg.pausaMaxSeg === 'number' && seg.pausaMaxSeg >= 1 ? seg.pausaMaxSeg : prev.pausaMaxSeg,
        maxPorHora:
          typeof seg.maxPorHora === 'number' && seg.maxPorHora >= 1 ? seg.maxPorHora : prev.maxPorHora,
        cooldownChatSeg:
          typeof seg.cooldownChatSeg === 'number' && seg.cooldownChatSeg >= 15
            ? seg.cooldownChatSeg
            : prev.cooldownChatSeg,
        reglas: importedRules.length > 0 ? importedRules : prev.reglas,
        entrenamiento: [...addedExamples, ...(prev.entrenamiento || [])],
      }));
      notify(
        `Sincronizado desde Android: ${importedRules.length} reglas y ${addedExamples.length} aprendizajes nuevos.`,
        'success'
      );
    } catch {
      notify('No se pudo leer el respaldo JSON de Android.', 'error');
    }
  };

  const handleUpdateExamples = (next: TrainingExample[]) => {
    setConfig((prev) => ({ ...prev, entrenamiento: next }));
  };

  const trainedCount = (config.entrenamiento || []).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F4F6F9] leading-tight">
            Auto-Respuestas FB
          </h1>
          <p className="text-[13.5px] text-[#9BA5B5]">
            {mode === 'pc'
              ? 'Genera tu bot de Python para responder preguntas frecuentes de Marketplace (ubicación, precio, contacto, envíos y horario) con los precios de tu catálogo.'
              : mode === 'entrenar'
                ? 'Califica las respuestas reales como positivas o negativas para entrenar al bot de PC y Android con tu propio criterio.'
                : 'Explora cómo se vería la app móvil en Android respondiendo notificaciones de Messenger en segundo plano.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {mode === 'pc' ? (
            <>
              <a
                href="https://www.facebook.com/messages/t/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]/60"
              >
                <ExternalLink className="w-4 h-4 text-[#33C6F4]" />
                <span>Abrir Messenger</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  downloadTextFile(scriptPayload.filename, scriptPayload.pythonCode, 'text/x-python;charset=utf-8');
                  notify(`Descargado ${scriptPayload.filename}`, 'success');
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
              >
                <Download className="w-4 h-4 stroke-[2.3]" />
                <span>Descargar {scriptPayload.filename}</span>
              </button>
            </>
          ) : (
            <>
              <input
                ref={importAndroidRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  void handleImportAndroidJson(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => importAndroidRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]/60"
              >
                <Upload className="w-4 h-4 text-[#33C6F4]" />
                <span>Importar respaldo Android</span>
              </button>
              <button
                type="button"
                onClick={exportAndroidJson}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
              >
                <Download className="w-4 h-4 stroke-[2.3]" />
                <span>Exportar JSON Android</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mode switcher */}
      <div className="inline-flex flex-wrap p-1 rounded-xl bg-[#16181D] border border-[#282C35] gap-1">
        <button
          type="button"
          onClick={() => setMode('pc')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-medium transition-colors ${
            mode === 'pc'
              ? 'bg-[#232730] text-[#F4F6F9] border border-[#33C6F4]/40'
              : 'text-[#8E97A6] hover:text-[#D2D7E0] border border-transparent'
          }`}
        >
          <Monitor className="w-4 h-4 text-[#33C6F4]" />
          <span>Bot para PC (Python)</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('entrenar')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-medium transition-colors ${
            mode === 'entrenar'
              ? 'bg-[#232730] text-[#F4F6F9] border border-[#33C6F4]/40'
              : 'text-[#8E97A6] hover:text-[#D2D7E0] border border-transparent'
          }`}
        >
          <Brain className="w-4 h-4 text-[#33C6F4]" />
          <span>Entrenamiento{trainedCount > 0 ? ` (${trainedCount})` : ''}</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('android')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-medium transition-colors ${
            mode === 'android'
              ? 'bg-[#232730] text-[#F4F6F9] border border-[#33C6F4]/40'
              : 'text-[#8E97A6] hover:text-[#D2D7E0] border border-transparent'
          }`}
        >
          <Smartphone className="w-4 h-4 text-[#33C6F4]" />
          <span>Vista App Android</span>
        </button>
      </div>

      {mode === 'entrenar' ? (
        <TrainingPanel
          config={config}
          items={activeSnapshot.items}
          factor={settings.factorVenta}
          onUpdateExamples={handleUpdateExamples}
          onNotify={notify}
        />
      ) : mode === 'android' ? (
        <AndroidAppPreview
          config={config}
          items={activeSnapshot.items}
          factor={settings.factorVenta}
          onUpdateRule={updateRule}
          onUpdateConfig={(patch) => setConfig((prev) => ({ ...prev, ...patch }))}
          onExportAndroidJson={exportAndroidJson}
        />
      ) : (
        <>
      {/* Warning notice */}
      <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <p className="text-[12.5px] text-amber-100/90 leading-relaxed">
          Facebook no ofrece una API oficial para chats personales de Marketplace. Por seguridad, el script usa pausas humanas aleatorias, límite por hora, enfriamiento por conversación y registro anti-duplicados (<span className="font-mono">respuestas_fb_log.json</span>). Pruébalo primero con <span className="font-mono">--dry-run</span>.
        </p>
      </div>

      {/* 1. Business details */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold text-[#F4F6F9]">
            1. Datos de tu negocio
          </h2>
          <span className="text-[11.5px] text-[#7D8798]">
            Se guardan automáticamente en este navegador
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-[12px] text-[#9BA5B5]">
            <span>Ubicación (<code className="font-mono text-[#33C6F4]">{'{ubicacion}'}</code>)</span>
            <input
              value={config.ubicacion}
              onChange={(e) => setConfig((p) => ({ ...p, ubicacion: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#2C313C] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
            />
          </label>
          <label className="space-y-1.5 text-[12px] text-[#9BA5B5]">
            <span>Contacto / WhatsApp (<code className="font-mono text-[#33C6F4]">{'{contacto}'}</code>)</span>
            <input
              value={config.contacto}
              onChange={(e) => setConfig((p) => ({ ...p, contacto: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#2C313C] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
            />
          </label>
          <label className="space-y-1.5 text-[12px] text-[#9BA5B5]">
            <span>Horario (<code className="font-mono text-[#33C6F4]">{'{horario}'}</code>)</span>
            <input
              value={config.horario}
              onChange={(e) => setConfig((p) => ({ ...p, horario: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#2C313C] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
            />
          </label>
          <label className="space-y-1.5 text-[12px] text-[#9BA5B5]">
            <span>Envíos y entregas (<code className="font-mono text-[#33C6F4]">{'{envios}'}</code>)</span>
            <input
              value={config.envios}
              onChange={(e) => setConfig((p) => ({ ...p, envios: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#2C313C] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
            />
          </label>
          <label className="md:col-span-2 space-y-1.5 text-[12px] text-[#9BA5B5]">
            <span>Mensaje de respaldo (cuando la pregunta no coincide con ninguna regla)</span>
            <textarea
              rows={2}
              value={config.mensajeRespaldo}
              onChange={(e) => setConfig((p) => ({ ...p, mensajeRespaldo: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#2C313C] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
            />
          </label>
        </div>
      </section>

      {/* 2. Safety & rhythm */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-4">
        <h2 className="text-[15px] font-semibold text-[#F4F6F9]">
          2. Ritmo, seguridad y catálogo
        </h2>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <label className="space-y-1 text-[12px] text-[#9BA5B5]">
            <span>Espera mín (seg)</span>
            <input
              type="number"
              min={1}
              value={config.pausaMinSeg}
              onChange={(e) => setConfig((p) => ({ ...p, pausaMinSeg: Math.max(1, Number(e.target.value) || 1) }))}
              className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#2C313C] text-[13px] text-[#F4F6F9] font-mono tabular-nums focus:outline-none focus:border-[#33C6F4]"
            />
          </label>
          <label className="space-y-1 text-[12px] text-[#9BA5B5]">
            <span>Espera máx (seg)</span>
            <input
              type="number"
              min={1}
              value={config.pausaMaxSeg}
              onChange={(e) => setConfig((p) => ({ ...p, pausaMaxSeg: Math.max(1, Number(e.target.value) || 1) }))}
              className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#2C313C] text-[13px] text-[#F4F6F9] font-mono tabular-nums focus:outline-none focus:border-[#33C6F4]"
            />
          </label>
          <label className="space-y-1 text-[12px] text-[#9BA5B5]">
            <span>Revisar cada (seg)</span>
            <input
              type="number"
              min={3}
              value={config.intervaloSeg}
              onChange={(e) => setConfig((p) => ({ ...p, intervaloSeg: Math.max(3, Number(e.target.value) || 3) }))}
              className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#2C313C] text-[13px] text-[#F4F6F9] font-mono tabular-nums focus:outline-none focus:border-[#33C6F4]"
            />
          </label>
          <label className="space-y-1 text-[12px] text-[#9BA5B5]">
            <span>Máx. por hora</span>
            <input
              type="number"
              min={1}
              value={config.maxPorHora}
              onChange={(e) => setConfig((p) => ({ ...p, maxPorHora: Math.max(1, Number(e.target.value) || 1) }))}
              className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#2C313C] text-[13px] text-[#F4F6F9] font-mono tabular-nums focus:outline-none focus:border-[#33C6F4]"
            />
          </label>
          <label className="space-y-1 text-[12px] text-[#9BA5B5]">
            <span>Pausa por chat (seg)</span>
            <input
              type="number"
              min={15}
              value={config.cooldownChatSeg}
              onChange={(e) => setConfig((p) => ({ ...p, cooldownChatSeg: Math.max(15, Number(e.target.value) || 15) }))}
              className="w-full px-3 py-2 rounded-lg bg-[#111215] border border-[#2C313C] text-[13px] text-[#F4F6F9] font-mono tabular-nums focus:outline-none focus:border-[#33C6F4]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-1 text-[13px] text-[#D2D7E0]">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.incluirCatalogo}
              onChange={(e) => setConfig((p) => ({ ...p, incluirCatalogo: e.target.checked }))}
              className="rounded accent-[#33C6F4]"
            />
            <span>
              Incluir precios de la lista activa ({activeSnapshot.totalItems} repuestos · factor {settings.factorVenta})
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.redondearPrecio}
              onChange={(e) => setConfig((p) => ({ ...p, redondearPrecio: e.target.checked }))}
              className="rounded accent-[#33C6F4]"
            />
            <span>Redondear precios a entero</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.revisarAtrasados}
              onChange={(e) => setConfig((p) => ({ ...p, revisarAtrasados: e.target.checked }))}
              className="rounded accent-[#33C6F4]"
            />
            <span>Responder también chats ya leídos (p. ej. abiertos en el celular) donde falta tu respuesta</span>
          </label>
          {config.revisarAtrasados && (
            <label className="inline-flex items-center gap-2 text-[12px] text-[#9BA5B5]">
              <span>Antigüedad máx.:</span>
              <select
                value={config.maxDiasAtrasados}
                onChange={(e) => setConfig((p) => ({ ...p, maxDiasAtrasados: Number(e.target.value) }))}
                className="px-2.5 py-1 rounded-lg bg-[#111215] border border-[#2C313C] text-[12px] text-[#F4F6F9]"
              >
                <option value={1}>Últimas 24h (1 día)</option>
                <option value={3}>Últimos 3 días</option>
                <option value={7}>Últimos 7 días</option>
                <option value={30}>Últimos 30 días</option>
                <option value={0}>Sin límite de días</option>
              </select>
            </label>
          )}
        </div>
      </section>

      {/* 3. Rules */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="text-[15px] font-semibold text-[#F4F6F9]">
              3. Reglas de respuesta automática
            </h2>
            <p className="text-[12px] text-[#9BA5B5]">
              El bot evalúa las reglas de arriba hacia abajo y responde con la primera que coincida.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {confirmReset ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setConfig(DEFAULT_AUTO_REPLY_CONFIG);
                    setConfirmReset(false);
                    notify('Reglas restauradas a valores originales', 'info');
                  }}
                  className="px-3 py-1.5 rounded-lg text-[12px] font-semibold text-[#0B0D11] bg-amber-400 hover:bg-amber-300"
                >
                  Confirmar restaurar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1.5 rounded-lg text-[12px] text-[#9BA5B5] bg-[#1B1E24] border border-[#2C313C]"
                >
                  Cancelar
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium text-[#9BA5B5] bg-[#1B1E24] border border-[#2C313C] hover:text-[#F4F6F9]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar</span>
              </button>
            )}
            <button
              type="button"
              onClick={openNewRuleForm}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[12.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Añadir nueva regla</span>
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {config.reglas.map((rule) => (
            <div
              key={rule.id}
              className={`bg-[#111215] border rounded-xl p-4 space-y-3 transition-opacity ${
                rule.activa ? 'border-[#282C35]' : 'border-[#232730] opacity-60'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                  <input
                    type="checkbox"
                    checked={rule.activa}
                    onChange={(e) => updateRule(rule.id, { activa: e.target.checked })}
                    className="rounded accent-[#33C6F4]"
                    aria-label={`Activar ${rule.nombre}`}
                  />
                  <input
                    value={rule.nombre}
                    onChange={(e) => updateRule(rule.id, { nombre: e.target.value })}
                    className="flex-1 bg-transparent text-[13.5px] font-semibold text-[#F4F6F9] focus:outline-none border-b border-transparent focus:border-[#33C6F4]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeRule(rule.id)}
                  className="text-[#697386] hover:text-red-400 p-1"
                  aria-label={`Eliminar ${rule.nombre}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <label className="block space-y-1 text-[11.5px] text-[#9BA5B5]">
                <span>Palabras clave (separadas por coma)</span>
                <input
                  value={rule.palabrasClave}
                  onChange={(e) => updateRule(rule.id, { palabrasClave: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#D2D7E0] focus:outline-none focus:border-[#33C6F4]"
                />
              </label>
              <label className="block space-y-1 text-[11.5px] text-[#9BA5B5]">
                <span>Respuesta automática</span>
                <textarea
                  rows={2}
                  value={rule.respuesta}
                  onChange={(e) => updateRule(rule.id, { respuesta: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
                />
              </label>
            </div>
          ))}

          {/* Formulario para añadir nueva regla */}
          <div ref={newRuleBoxRef}>
            {showNewRuleForm ? (
              <div className="bg-[#111215] border border-[#33C6F4]/50 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-semibold text-[#F4F6F9]">
                    Añadir nueva regla
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-[#7D8798]">Plantillas:</span>
                    {RULE_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => applyPreset(preset)}
                        className="px-2 py-1 rounded-md text-[11px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]/60"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block space-y-1 text-[11.5px] text-[#9BA5B5]">
                  <span>Nombre de la regla</span>
                  <input
                    ref={draftNameInputRef}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="Ej. ¿Qué métodos de pago aceptan?"
                    className="w-full px-3 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
                  />
                </label>

                <label className="block space-y-1 text-[11.5px] text-[#9BA5B5]">
                  <span>Palabras clave (separadas por coma)</span>
                  <input
                    value={draftKeywords}
                    onChange={(e) => setDraftKeywords(e.target.value)}
                    placeholder="Ej. pago, zelle, pagomovil, transferencia, efectivo"
                    className="w-full px-3 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#D2D7E0] focus:outline-none focus:border-[#33C6F4]"
                  />
                </label>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#9BA5B5]">
                    <span>Respuesta automática</span>
                    <div className="flex flex-wrap items-center gap-1">
                      {PLACEHOLDER_CHIPS.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => setDraftReply((prev) => (prev ? `${prev} ${chip}` : chip))}
                          className="px-1.5 py-0.5 rounded bg-[#1B1E24] border border-[#2C313C] font-mono text-[10.5px] text-[#33C6F4] hover:border-[#33C6F4]/60"
                        >
                          +{chip}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    value={draftReply}
                    onChange={(e) => setDraftReply(e.target.value)}
                    placeholder="Escribe lo que responderá el bot cuando detecte esas palabras clave..."
                    className="w-full px-3 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={saveNewRule}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
                  >
                    <Check className="w-4 h-4 stroke-[2.4]" />
                    <span>Guardar regla</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewRuleForm(false)}
                    className="px-3.5 py-2 rounded-lg text-[13px] font-medium text-[#9BA5B5] bg-[#1B1E24] border border-[#2C313C] hover:text-[#F4F6F9]"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={openNewRuleForm}
                className="w-full py-3 rounded-xl border border-dashed border-[#33C6F4]/40 bg-[#111215]/70 hover:bg-[#1B1E24] hover:border-[#33C6F4] text-[13px] font-semibold text-[#33C6F4] inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Plus className="w-4 h-4 stroke-[2.4]" />
                <span>Añadir nueva regla</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 4. Quick simulator */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#33C6F4]" />
          <h2 className="text-[15px] font-semibold text-[#F4F6F9]">
            4. Probador rápido
          </h2>
        </div>

        <input
          value={testMessage}
          onChange={(e) => setTestMessage(e.target.value)}
          placeholder="Escribe una pregunta de prueba (ej. ¿precio del inyector?)"
          className="w-full px-3.5 py-2.5 rounded-lg bg-[#111215] border border-[#2C313C] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
        />

        {preview.reply && (
          <div className="bg-[#111215] border border-[#282C35] rounded-lg p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
              <span className="text-[#33C6F4] font-semibold">
                Regla detectada: {preview.ruleName}
              </span>
              {preview.matchedItem && (
                <span className="text-emerald-400">
                  Catálogo: {preview.matchedItem}
                </span>
              )}
            </div>
            <p className="text-[13px] text-[#F4F6F9] whitespace-pre-line leading-relaxed">
              {preview.reply}
            </p>
          </div>
        )}
      </section>

      {/* 5. Run instructions */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <MessageSquareText className="w-4 h-4 text-[#33C6F4]" />
          <h2 className="text-[15px] font-semibold text-[#F4F6F9]">
            5. Cómo ejecutar el bot en tu PC
          </h2>
        </div>
        <p className="text-[12.5px] text-[#9BA5B5]">
          Versión <strong className="text-[#F4F6F9]">v1.7</strong>: entra automáticamente a la carpeta <strong className="text-[#F4F6F9]">Marketplace</strong>, aplica correcciones del entrenamiento, evita bucles con nombres en negrita, detecta mensajes propios por etiqueta/color/posición, ignora agradecimientos cortos y verifica que cada respuesta salga.
        </p>

        <div className="space-y-2">
          {[
            { id: 'r1', label: '1. Instalar (una vez)', cmd: 'pip install playwright && playwright install chromium', color: 'text-[#33C6F4]' },
            { id: 'r2', label: '2. Simular primero', cmd: `python ${scriptPayload.filename} --dry-run`, color: 'text-amber-300' },
            {
              id: 'r3',
              label: config.revisarAtrasados ? '3. Activar (nuevos + ya leídos sin respuesta)' : '3. Activar bot en vivo',
              cmd: `python ${scriptPayload.filename}`,
              color: 'text-emerald-400',
            },
            config.revisarAtrasados
              ? { id: 'r4', label: '4. Solo mensajes nuevos (sin leer)', cmd: `python ${scriptPayload.filename} --solo-nuevos`, color: 'text-violet-300' }
              : { id: 'r4', label: '4. Incluir ya leídos sin respuesta', cmd: `python ${scriptPayload.filename} --atrasados --dias ${config.maxDiasAtrasados}`, color: 'text-violet-300' },
            { id: 'r5', label: '5. Ver diagnóstico detallado', cmd: `python ${scriptPayload.filename} --dry-run --diag`, color: 'text-[#9BA5B5]' },
          ].map((row) => (
            <div
              key={row.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#111215] border border-[#282C35] rounded-lg px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <span className="text-[11.5px] text-[#7D8798] mr-2">{row.label}:</span>
                <code className={`font-mono text-[12px] ${row.color} break-all`}>{row.cmd}</code>
              </div>
              <button
                type="button"
                onClick={() => void copyText(row.cmd, row.id, 'Comando copiado')}
                className="text-[#8E97A6] hover:text-[#33C6F4] shrink-0 self-end sm:self-center"
                aria-label={`Copiar ${row.label}`}
              >
                {copiedId === row.id ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              downloadTextFile(scriptPayload.filename, scriptPayload.pythonCode, 'text/x-python;charset=utf-8');
              notify(`Descargado ${scriptPayload.filename}`, 'success');
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-[13.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
          >
            <Download className="w-4 h-4 stroke-[2.3]" />
            <span>Descargar {scriptPayload.filename}</span>
          </button>
          <button
            type="button"
            onClick={() => void copyText(scriptPayload.pythonCode, 'py_reply', 'Código del bot copiado')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
          >
            {copiedId === 'py_reply' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            <span>Copiar código</span>
          </button>
        </div>
      </section>
        </>
      )}
    </div>
  );
};
