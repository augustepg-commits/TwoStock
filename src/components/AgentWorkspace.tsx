import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  Copy,
  FileText,
  HelpCircle,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import type { NavSection } from '../types/catalog';
import { useCatalog } from '../context/CatalogContext';
import {
  buildAgentBusinessContext,
  loadAutoReplyConfigSafe,
  saveSuggestedRuleToAutoReplies,
  type AgentAction,
  type AgentMessage,
  type AgentMode,
} from '../utils/agentContext';

export const AGENT_CHAT_STORAGE_KEY = 'twostock_agent_chat_v1';

interface AgentWorkspaceProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  onOpenWizardStep: (step: number) => void;
  onSelectBrandInCatalog: (marca: string) => void;
  compact?: boolean;
  externalPrompt?: { id: number; text: string; mode?: AgentMode } | null;
  onConsumeExternalPrompt?: () => void;
}

const MODE_OPTIONS: Array<{
  id: AgentMode;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'general', label: 'Todo', hint: 'Negocio, precios y ayuda', icon: Sparkles },
  { id: 'cotizar', label: 'Cotizar', hint: 'Precio real + respuesta cliente', icon: Tag },
  { id: 'guia', label: 'Guía', hint: 'Pasos y solución de fallas', icon: HelpCircle },
  { id: 'regla', label: 'Regla FB', hint: 'Crear regla con 1 clic', icon: MessageSquarePlus },
  { id: 'anuncio', label: 'Anuncio', hint: 'Copy para Marketplace', icon: FileText },
];

function loadSavedMessages(): AgentMessage[] {
  try {
    const raw = localStorage.getItem(AGENT_CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (m): m is AgentMessage =>
        Boolean(m) &&
        typeof m.id === 'string' &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.text === 'string'
    );
  } catch {
    return [];
  }
}

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={idx} className="h-2" />;

    const renderInline = (content: string) => {
      const parts = content.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
      return parts.map((part, pIdx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <strong key={pIdx} className="font-semibold text-[#F4F6F9]">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return (
            <code
              key={pIdx}
              className="font-mono text-[11.5px] px-1.5 py-0.5 rounded bg-[#0B0D11] border border-[#282C35] text-[#33C6F4]"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        return <React.Fragment key={pIdx}>{part}</React.Fragment>;
      });
    };

    const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      return (
        <div key={idx} className="flex items-start gap-2 pl-1">
          <span className="text-[#33C6F4] mt-[3px] shrink-0">•</span>
          <span>{renderInline(bulletMatch[1])}</span>
        </div>
      );
    }

    const numMatch = trimmed.match(/^(\d+[.)])\s+(.*)$/);
    if (numMatch) {
      return (
        <div key={idx} className="flex items-start gap-2 pl-1">
          <span className="font-mono text-[12px] text-[#33C6F4] shrink-0 mt-[1px]">
            {numMatch[1]}
          </span>
          <span>{renderInline(numMatch[2])}</span>
        </div>
      );
    }

    return <p key={idx}>{renderInline(trimmed)}</p>;
  });
}

export const AgentWorkspace: React.FC<AgentWorkspaceProps> = ({
  activeSection,
  onNavigate,
  onOpenWizardStep,
  onSelectBrandInCatalog,
  compact = false,
  externalPrompt = null,
  onConsumeExternalPrompt,
}) => {
  const {
    activeSnapshot,
    previousSnapshot,
    publishedCodes,
    publishQueue,
    settings,
    notify,
  } = useCatalog();

  const [mode, setMode] = useState<AgentMode>('general');
  const [messages, setMessages] = useState<AgentMessage[]>(() => loadSavedMessages());
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastExternalIdRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(AGENT_CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading]);

  const publishQueuePendingCount = useMemo(
    () => publishQueue.filter((i) => i.estado === 'por_publicar').length,
    [publishQueue]
  );

  const nextPendingBrand = useMemo(() => {
    const counts = new Map<string, number>();
    for (const it of activeSnapshot.items) {
      if (!publishedCodes.has(it.codigo.trim().toUpperCase())) {
        counts.set(it.marca, (counts.get(it.marca) ?? 0) + 1);
      }
    }
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    return sorted[0]?.[0] ?? activeSnapshot.marcas[0] ?? 'WABCO';
  }, [activeSnapshot.items, activeSnapshot.marcas, publishedCodes]);

  const starterPrompts = useMemo<Array<{ label: string; prompt: string; mode: AgentMode }>>(
    () => [
      {
        label: '¿Qué publico hoy?',
        prompt: `Analiza mi catálogo actual y dime qué tanda de la marca ${nextPendingBrand} o de pendientes conviene publicar hoy, y los pasos exactos.`,
        mode: 'general',
      },
      {
        label: 'Cotizar un repuesto',
        prompt: `Busco un repuesto ${nextPendingBrand} del catálogo para cotizarle rápido a un cliente por WhatsApp.`,
        mode: 'cotizar',
      },
      {
        label: 'Desbloquear app Android',
        prompt: 'Android me muestra "Configuración restringida" o "conflicto con el paquete" al instalar/activar la app de TwoStock. ¿Cómo lo resuelvo paso a paso?',
        mode: 'guia',
      },
      {
        label: 'Regla anti-vendedores',
        prompt: 'Créame una regla de auto-respuesta para clientes que preguntan si hacen envíos nacionales y métodos de pago, sin que se active con vendedores.',
        mode: 'regla',
      },
    ],
    [nextPendingBrand]
  );

  const sendMessage = async (rawText: string, overrideMode?: AgentMode) => {
    const trimmed = rawText.trim();
    if (!trimmed || loading) return;

    const effectiveMode = overrideMode ?? mode;
    if (overrideMode && overrideMode !== mode) {
      setMode(overrideMode);
    }

    const userMsg: AgentMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
      mode: effectiveMode,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const businessContext = buildAgentBusinessContext({
        userQuery: trimmed,
        activeSection,
        activeSnapshot,
        previousSnapshot,
        publishedCodes,
        publishQueuePendingCount,
        settings,
      });

      const response = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: effectiveMode,
          businessContext,
          messages: nextHistory
            .filter((m) => !m.error)
            .slice(-10)
            .map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const data = (await response.json()) as {
        error?: string;
        reply?: string;
        actions?: AgentAction[];
        suggestedRule?: AgentMessage['suggestedRule'];
        suggestedCopy?: AgentMessage['suggestedCopy'];
      };

      if (!response.ok || data.error) {
        throw new Error(data.error || 'No se pudo obtener respuesta del Agente IA.');
      }

      const botMsg: AgentMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: data.reply || 'Listo.',
        actions: data.actions ?? [],
        suggestedRule: data.suggestedRule ?? null,
        suggestedCopy: data.suggestedCopy ?? null,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Error de conexión con el Agente IA. Intenta de nuevo.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: message,
          timestamp: new Date().toISOString(),
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!externalPrompt || externalPrompt.id === lastExternalIdRef.current) return;
    lastExternalIdRef.current = externalPrompt.id;
    onConsumeExternalPrompt?.();
    void sendMessage(externalPrompt.text, externalPrompt.mode ?? 'guia');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPrompt]);

  const handleAction = (action: AgentAction) => {
    if (action.target === 'flujo' && action.wizardStep) {
      onOpenWizardStep(action.wizardStep);
      return;
    }
    if (action.target === 'catalogo' && action.brand) {
      onSelectBrandInCatalog(action.brand);
      return;
    }
    onNavigate(action.target);
  };

  const handleCopy = async (text: string, id: string) => {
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
    notify('Texto copiado al portapapeles', 'success');
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleSaveRule = (msg: AgentMessage) => {
    if (!msg.suggestedRule || msg.ruleSaved) return;
    saveSuggestedRuleToAutoReplies(msg.suggestedRule);
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, ruleSaved: true } : m))
    );
    notify(`Regla «${msg.suggestedRule.nombre}» guardada en Auto-Respuestas FB`, 'success');
  };

  const handleClear = () => {
    setMessages([]);
    localStorage.removeItem(AGENT_CHAT_STORAGE_KEY);
    notify('Conversación reiniciada', 'info');
  };

  const activeRulesCount = useMemo(() => {
    try {
      return loadAutoReplyConfigSafe().reglas.filter((r) => r.activa).length;
    } catch {
      return 0;
    }
  }, [messages.length]);

  const activeModeObj = MODE_OPTIONS.find((m) => m.id === mode) ?? MODE_OPTIONS[0];

  return (
    <div
      className={`flex flex-col bg-[#16181D] border border-[#282C35] rounded-xl overflow-hidden ${
        compact ? 'h-full' : 'min-h-[600px] h-[calc(100vh-225px)] max-h-[820px]'
      }`}
    >
      {/* Top Bar */}
      <div className="px-4 py-3 border-b border-[#282C35] bg-[#14171D] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg brand-gradient-bg flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4 text-[#0B0D11] stroke-[2.4]" />
          </div>
          <div className="min-w-0">
            <div className="text-[13.5px] font-display font-semibold text-[#F4F6F9] truncate">
              Copiloto TwoStock
            </div>
            <div className="text-[11.5px] text-[#8E97A6] truncate">
              Conectado a tu catálogo ({activeSnapshot.totalItems} repuestos · {activeRulesCount} reglas)
            </div>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] text-[#9BA5B5] bg-[#1B1E24] border border-[#2C313C] hover:text-[#F4F6F9] hover:border-[#3A4150] shrink-0"
            title="Limpiar conversación"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Nueva</span>
          </button>
        )}
      </div>

      {/* Mode Selector */}
      <div className="px-3 py-2 border-b border-[#232730] bg-[#111215]/70 flex items-center gap-1.5 overflow-x-auto shrink-0">
        {MODE_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMode(opt.id)}
              title={opt.hint}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12px] font-medium whitespace-nowrap transition-colors shrink-0 ${
                active
                  ? 'bg-[#22262E] text-[#33C6F4] border border-[#33C6F4]/40'
                  : 'text-[#8E97A6] hover:text-[#F4F6F9] border border-transparent hover:bg-[#1B1E24]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col justify-center gap-5 py-4">
            <div className="text-center max-w-md mx-auto space-y-1.5">
              <div className="w-11 h-11 rounded-xl bg-[#1B1E24] border border-[#2C313C] flex items-center justify-center mx-auto mb-2">
                <Sparkles className="w-5 h-5 text-[#33C6F4]" />
              </div>
              <h3 className="font-display text-[16px] font-semibold text-[#F4F6F9]">
                Tu mano derecha para vender y operar TwoStock
              </h3>
              <p className="text-[12.5px] text-[#98A1B0] leading-relaxed">
                Pregúntame precios reales en {settings.simboloMoneda1} y {settings.simboloMoneda2}, cómo usar cualquier paso en PC o Android, pide reglas automáticas listas para guardar o textos para Marketplace.
              </p>
            </div>

            <div className={`grid gap-2.5 ${compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 max-w-2xl mx-auto w-full'}`}>
              {starterPrompts.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => void sendMessage(item.prompt, item.mode)}
                  className="text-left p-3 rounded-lg bg-[#111215] border border-[#282C35] hover:border-[#33C6F4]/60 hover:bg-[#171A21] transition-colors group"
                >
                  <div className="flex items-center justify-between gap-2 text-[12.5px] font-semibold text-[#F4F6F9]">
                    <span>{item.label}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#7F899B] group-hover:text-[#33C6F4] transition-colors" />
                  </div>
                  <p className="text-[11.5px] text-[#8E97A6] mt-1 line-clamp-2 leading-relaxed">
                    {item.prompt}
                  </p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} gap-2`}
              >
                <div
                  className={`max-w-[92%] sm:max-w-[85%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                    isUser
                      ? 'bg-[#22262E] border border-[#323846] text-[#F4F6F9]'
                      : msg.error
                      ? 'bg-amber-500/10 border border-amber-500/35 text-amber-200'
                      : 'bg-[#111215] border border-[#282C35] text-[#D8DEE8]'
                  }`}
                >
                  {msg.error && (
                    <div className="flex items-center gap-1.5 text-[12px] font-semibold text-amber-300 mb-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Aviso del Agente IA</span>
                    </div>
                  )}
                  <div className="space-y-1">{renderFormattedText(msg.text)}</div>
                </div>

                {/* Suggested Copy Block */}
                {!isUser && msg.suggestedCopy && (
                  <div className="w-full max-w-[92%] sm:max-w-[85%] bg-[#0F131A] border border-[#33C6F4]/35 rounded-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-[#33C6F4] flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5" />
                        <span>{msg.suggestedCopy.title}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg.suggestedCopy!.text, `copy_${msg.id}`)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-medium text-[#F4F6F9] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]"
                      >
                        {copiedId === `copy_${msg.id}` ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3 text-[#33C6F4]" />
                        )}
                        <span>{copiedId === `copy_${msg.id}` ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-[12.5px] text-[#E4E8F0] leading-relaxed bg-[#111215] border border-[#232730] rounded-lg p-2.5">
                      {msg.suggestedCopy.text}
                    </pre>
                  </div>
                )}

                {/* Suggested Auto-Reply Rule Card */}
                {!isUser && msg.suggestedRule && (
                  <div className="w-full max-w-[92%] sm:max-w-[85%] bg-emerald-500/[0.06] border border-emerald-500/35 rounded-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-emerald-300 flex items-center gap-1.5">
                        <MessageSquarePlus className="w-3.5 h-3.5" />
                        <span>Regla lista: {msg.suggestedRule.nombre}</span>
                      </span>
                      <button
                        type="button"
                        disabled={msg.ruleSaved}
                        onClick={() => handleSaveRule(msg)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-colors ${
                          msg.ruleSaved
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 cursor-default'
                            : 'brand-gradient-bg text-[#0B0D11] hover:opacity-90'
                        }`}
                      >
                        {msg.ruleSaved ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>Guardada</span>
                          </>
                        ) : (
                          <span>Guardar en Auto-Respuestas</span>
                        )}
                      </button>
                    </div>
                    <div className="text-[11.5px] text-[#9BA5B5]">
                      <strong className="text-[#D2D7E0]">Palabras clave:</strong>{' '}
                      <span className="font-mono text-[#D8DEE8]">{msg.suggestedRule.palabrasClave}</span>
                    </div>
                    <div className="text-[12.5px] text-[#E4E8F0] whitespace-pre-wrap bg-[#111215] border border-[#232730] rounded-lg p-2.5">
                      {msg.suggestedRule.respuesta}
                    </div>
                  </div>
                )}

                {/* Navigation Actions */}
                {!isUser && msg.actions && msg.actions.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {msg.actions.map((act, aIdx) => (
                      <button
                        key={`${msg.id}_act_${aIdx}`}
                        type="button"
                        onClick={() => handleAction(act)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium text-[#33C6F4] bg-[#161B24] border border-[#33C6F4]/35 hover:bg-[#1B2330] hover:border-[#33C6F4]"
                      >
                        <span>{act.label}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}

        {loading && (
          <div className="flex items-start gap-2">
            <div className="rounded-xl px-3.5 py-2.5 bg-[#111215] border border-[#282C35] text-[#9BA5B5] text-[12.5px] inline-flex items-center gap-2">
              <Loader2 className="w-4 h-4 text-[#33C6F4] animate-spin" />
              <span>Consultando tu catálogo y la guía TwoStock...</span>
            </div>
          </div>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="p-3 border-t border-[#282C35] bg-[#14171D] shrink-0"
      >
        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            rows={compact ? 2 : 2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage(input);
              }
            }}
            placeholder={`${activeModeObj.hint}... (Enter para enviar)`}
            className="flex-1 resize-none rounded-lg bg-[#0B0D11] border border-[#2C313C] px-3 py-2 text-[13px] text-[#F4F6F9] placeholder-[#6F7889] focus:outline-none focus:border-[#33C6F4]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="h-[42px] px-3.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-[12.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            aria-label="Enviar consulta al Agente IA"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4 stroke-[2.2]" />
            )}
            <span className="hidden sm:inline">Enviar</span>
          </button>
        </div>
      </form>
    </div>
  );
};
