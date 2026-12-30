import React from 'react';
import { Bot, X } from 'lucide-react';
import type { NavSection } from '../types/catalog';
import { AgentWorkspace } from './AgentWorkspace';
import type { AgentMode } from '../utils/agentContext';

interface AgentDrawerProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  onOpenWizardStep: (step: number) => void;
  onSelectBrandInCatalog: (marca: string) => void;
  externalPrompt?: { id: number; text: string; mode?: AgentMode } | null;
  onConsumeExternalPrompt?: () => void;
}

export const AgentDrawer: React.FC<AgentDrawerProps> = ({
  open,
  onOpen,
  onClose,
  activeSection,
  onNavigate,
  onOpenWizardStep,
  onSelectBrandInCatalog,
  externalPrompt,
  onConsumeExternalPrompt,
}) => {
  if (activeSection === 'agente_ia') return null;

  return (
    <>
      {/* Floating quick launcher */}
      {!open && (
        <button
          type="button"
          onClick={onOpen}
          className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 px-4 py-3 rounded-full text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg shadow-lg shadow-black/45 hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33C6F4]"
          aria-label="Abrir Agente IA de TwoStock"
        >
          <Bot className="w-4 h-4 stroke-[2.3]" />
          <span>Agente IA</span>
        </button>
      )}

      {/* Slide-over drawer */}
      {open && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-full max-w-[460px] h-full bg-[#111215] border-l border-[#282C35] flex flex-col p-3 sm:p-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2 pb-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate('agente_ia');
                }}
                className="text-[12px] font-medium text-[#33C6F4] hover:underline"
              >
                Abrir en pantalla completa →
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-[#9BA5B5] hover:text-[#F4F6F9] hover:bg-[#1B1E24]"
                aria-label="Cerrar Agente IA"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <AgentWorkspace
                compact
                activeSection={activeSection}
                onNavigate={(sec) => {
                  onClose();
                  onNavigate(sec);
                }}
                onOpenWizardStep={(step) => {
                  onClose();
                  onOpenWizardStep(step);
                }}
                onSelectBrandInCatalog={(brand) => {
                  onClose();
                  onSelectBrandInCatalog(brand);
                }}
                externalPrompt={externalPrompt}
                onConsumeExternalPrompt={onConsumeExternalPrompt}
              />
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
