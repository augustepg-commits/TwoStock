import React, { Component, Suspense, lazy, useEffect, useState } from 'react';
import { CatalogProvider } from './context/CatalogContext';
import { LiveSyncProvider } from './context/LiveSyncContext';
import { AppShell } from './components/AppShell';
import { ToastHost } from './components/ToastHost';
import type { ExportOutputTab, NavSection } from './types/catalog';
import { ResumenView } from './views/ResumenView';

import { AgentDrawer } from './components/AgentDrawer';
import type { AgentMode } from './utils/agentContext';

const FlujoView = lazy(() => import('./views/FlujoView').then((m) => ({ default: m.FlujoView })));
const CargarPdfView = lazy(() => import('./views/CargarPdfView').then((m) => ({ default: m.CargarPdfView })));
const CatalogoView = lazy(() => import('./views/CatalogoView').then((m) => ({ default: m.CatalogoView })));
const ComparadorView = lazy(() => import('./views/ComparadorView').then((m) => ({ default: m.ComparadorView })));
const ExportarJsonView = lazy(() => import('./views/ExportarJsonView').then((m) => ({ default: m.ExportarJsonView })));
const PorPublicarView = lazy(() => import('./views/PorPublicarView').then((m) => ({ default: m.PorPublicarView })));
const ScriptRenovarView = lazy(() => import('./views/ScriptRenovarView').then((m) => ({ default: m.ScriptRenovarView })));
const AutoRespuestasView = lazy(() => import('./views/AutoRespuestasView').then((m) => ({ default: m.AutoRespuestasView })));
const AgenteIaView = lazy(() => import('./views/AgenteIaView').then((m) => ({ default: m.AgenteIaView })));
const AjustesView = lazy(() => import('./views/AjustesView').then((m) => ({ default: m.AjustesView })));
const GuiaView = lazy(() => import('./views/GuiaView').then((m) => ({ default: m.GuiaView })));

const ViewFallback: React.FC = () => (
  <div className="py-16 flex flex-col items-center justify-center gap-3 text-[#8E97A6]">
    <div className="w-6 h-6 rounded-full border-2 border-[#282C35] border-t-[#33C6F4] animate-spin" />
    <span className="text-[13px]">Cargando sección...</span>
  </div>
);

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#111215] text-[#F4F6F9] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#16181D] border border-[#282C35] rounded-xl p-6 space-y-4 text-center">
            <h1 className="font-display text-[18px] font-bold">Algo salió mal al cargar TwoStock</h1>
            <p className="text-[13px] text-[#98A1B0] leading-relaxed">
              Tus listas y marcas publicadas siguen guardadas en este navegador. Recarga la página para continuar.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
            >
              Recargar TwoStock
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const TwoStockApp: React.FC = () => {
  const [section, setSection] = useState<NavSection>('resumen');
  const [catalogBrandJump, setCatalogBrandJump] = useState<string | undefined>(undefined);
  const [exportTabJump, setExportTabJump] = useState<ExportOutputTab | undefined>(undefined);
  const [wizardStepJump, setWizardStepJump] = useState<number | undefined>(undefined);
  const [agentDrawerOpen, setAgentDrawerOpen] = useState(false);
  const [agentPrompt, setAgentPrompt] = useState<{ id: number; text: string; mode?: AgentMode } | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [section]);

  const handleSelectBrand = (marca: string) => {
    setCatalogBrandJump(marca);
    setSection('catalogo');
  };

  const handleOpenExportTab = (tab: ExportOutputTab) => {
    setExportTabJump(tab);
    setSection('exportar_json');
  };

  const handleOpenWizardStep = (step: number) => {
    setWizardStepJump(step);
    setSection('flujo');
  };

  const handleAskAgent = (text: string, mode: AgentMode = 'guia') => {
    setAgentPrompt({ id: Date.now(), text, mode });
    if (section !== 'agente_ia') {
      setAgentDrawerOpen(true);
    }
  };

  return (
    <AppShell activeSection={section} onNavigate={setSection}>
      <Suspense fallback={<ViewFallback />}>
        {section === 'resumen' && (
          <ResumenView
            onNavigate={setSection}
            onSelectBrandInCatalog={handleSelectBrand}
            onOpenExportTab={handleOpenExportTab}
            onOpenWizardStep={handleOpenWizardStep}
          />
        )}
        {section === 'agente_ia' && (
          <AgenteIaView
            onNavigate={setSection}
            onOpenWizardStep={handleOpenWizardStep}
            onSelectBrandInCatalog={handleSelectBrand}
            externalPrompt={agentPrompt}
            onConsumeExternalPrompt={() => setAgentPrompt(null)}
          />
        )}
        {section === 'flujo' && (
          <FlujoView
            onNavigate={setSection}
            initialStep={wizardStepJump}
            onClearInitialStep={() => setWizardStepJump(undefined)}
          />
        )}
        {section === 'cargar_pdf' && <CargarPdfView onNavigate={setSection} />}
        {section === 'catalogo' && (
          <CatalogoView
            initialBrand={catalogBrandJump}
            onClearInitialBrand={() => setCatalogBrandJump(undefined)}
          />
        )}
        {section === 'comparador' && <ComparadorView onNavigate={setSection} />}
        {section === 'exportar_json' && (
          <ExportarJsonView
            onNavigate={setSection}
            initialTab={exportTabJump}
            onClearInitialTab={() => setExportTabJump(undefined)}
          />
        )}
        {section === 'por_publicar' && <PorPublicarView />}
        {section === 'script_renovar' && <ScriptRenovarView />}
        {section === 'auto_respuestas' && <AutoRespuestasView />}
        {section === 'ajustes' && <AjustesView />}
        {section === 'guia' && (
          <GuiaView
            onNavigate={setSection}
            onOpenWizardStep={handleOpenWizardStep}
            onAskAgent={handleAskAgent}
          />
        )}
      </Suspense>
      <AgentDrawer
        open={agentDrawerOpen}
        onOpen={() => setAgentDrawerOpen(true)}
        onClose={() => setAgentDrawerOpen(false)}
        activeSection={section}
        onNavigate={setSection}
        onOpenWizardStep={handleOpenWizardStep}
        onSelectBrandInCatalog={handleSelectBrand}
        externalPrompt={agentPrompt}
        onConsumeExternalPrompt={() => setAgentPrompt(null)}
      />
      <ToastHost />
    </AppShell>
  );
};

export default function App() {
  return (
    <AppErrorBoundary>
      <CatalogProvider>
        <LiveSyncProvider>
          <TwoStockApp />
        </LiveSyncProvider>
      </CatalogProvider>
    </AppErrorBoundary>
  );
}
