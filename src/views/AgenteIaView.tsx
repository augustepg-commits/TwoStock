import React, { useMemo } from 'react';
import { BookOpen, Bot, MessageSquareText, Package, TrendingUp } from 'lucide-react';
import type { NavSection } from '../types/catalog';
import { useCatalog } from '../context/CatalogContext';
import { AgentWorkspace } from '../components/AgentWorkspace';
import { loadAutoReplyConfigSafe, type AgentMode } from '../utils/agentContext';

interface AgenteIaViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenWizardStep: (step: number) => void;
  onSelectBrandInCatalog: (marca: string) => void;
  externalPrompt?: { id: number; text: string; mode?: AgentMode } | null;
  onConsumeExternalPrompt?: () => void;
}

export const AgenteIaView: React.FC<AgenteIaViewProps> = ({
  onNavigate,
  onOpenWizardStep,
  onSelectBrandInCatalog,
  externalPrompt,
  onConsumeExternalPrompt,
}) => {
  const { activeSnapshot, publishedCodes, settings } = useCatalog();

  const stats = useMemo(() => {
    let pub = 0;
    for (const it of activeSnapshot.items) {
      if (publishedCodes.has(it.codigo.trim().toUpperCase())) pub += 1;
    }
    const rules = loadAutoReplyConfigSafe().reglas.filter((r) => r.activa).length;
    return {
      total: activeSnapshot.totalItems,
      pending: Math.max(0, activeSnapshot.totalItems - pub),
      rules,
    };
  }, [activeSnapshot.items, activeSnapshot.totalItems, publishedCodes]);

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-[12px] font-mono text-[#33C6F4] mb-1">
            <Bot className="w-4 h-4" />
            <span>COPILOTO DEL NEGOCIO · DATOS EN VIVO</span>
          </div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F4F6F9] leading-tight">
            Agente IA de TwoStock
          </h1>
          <p className="text-[13.5px] text-[#98A1B0] mt-1">
            Cotiza repuestos con tu precio real, guía cada paso en PC y Android, redacta anuncios y crea reglas de Auto-Respuestas con un clic.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('guia')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#33C6F4]" />
            <span>Manual completo</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('auto_respuestas')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4]"
          >
            <MessageSquareText className="w-3.5 h-3.5 text-emerald-400" />
            <span>Ver reglas guardadas</span>
          </button>
        </div>
      </div>

      {/* Live Context Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#16181D] border border-[#282C35] rounded-xl px-4 py-3">
          <div className="text-[11.5px] text-[#8E97A6] flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-[#33C6F4]" />
            <span>Catálogo activo</span>
          </div>
          <div className="font-mono text-[19px] font-semibold text-[#F4F6F9] mt-0.5 tabular-nums">
            {stats.total}
          </div>
        </div>
        <div className="bg-[#16181D] border border-[#282C35] rounded-xl px-4 py-3">
          <div className="text-[11.5px] text-[#8E97A6] flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
            <span>Por publicar</span>
          </div>
          <div className="font-mono text-[19px] font-semibold text-amber-300 mt-0.5 tabular-nums">
            {stats.pending}
          </div>
        </div>
        <div className="bg-[#16181D] border border-[#282C35] rounded-xl px-4 py-3">
          <div className="text-[11.5px] text-[#8E97A6] flex items-center gap-1.5">
            <MessageSquareText className="w-3.5 h-3.5 text-emerald-400" />
            <span>Reglas activas</span>
          </div>
          <div className="font-mono text-[19px] font-semibold text-emerald-400 mt-0.5 tabular-nums">
            {stats.rules}
          </div>
        </div>
        <div className="bg-[#16181D] border border-[#282C35] rounded-xl px-4 py-3">
          <div className="text-[11.5px] text-[#8E97A6]">Factor de venta</div>
          <div className="font-mono text-[19px] font-semibold text-[#33C6F4] mt-0.5 tabular-nums">
            ×{settings.factorVenta.toFixed(2)}
          </div>
        </div>
      </div>

      <AgentWorkspace
        activeSection="agente_ia"
        onNavigate={onNavigate}
        onOpenWizardStep={onOpenWizardStep}
        onSelectBrandInCatalog={onSelectBrandInCatalog}
        externalPrompt={externalPrompt}
        onConsumeExternalPrompt={onConsumeExternalPrompt}
      />
    </div>
  );
};
