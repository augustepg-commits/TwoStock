import React, { useState } from 'react';
import { CatalogProvider } from './context/CatalogContext';
import { AppShell } from './components/AppShell';
import { ToastHost } from './components/ToastHost';
import type { ExportOutputTab, NavSection } from './types/catalog';
import { ResumenView } from './views/ResumenView';
import { CargarPdfView } from './views/CargarPdfView';
import { CatalogoView } from './views/CatalogoView';
import { ComparadorView } from './views/ComparadorView';
import { ExportarJsonView } from './views/ExportarJsonView';
import { PorPublicarView } from './views/PorPublicarView';
import { AjustesView } from './views/AjustesView';

const TwoStockApp: React.FC = () => {
  const [section, setSection] = useState<NavSection>('resumen');
  const [catalogBrandJump, setCatalogBrandJump] = useState<string | undefined>(undefined);
  const [exportTabJump, setExportTabJump] = useState<ExportOutputTab | undefined>(undefined);

  const handleSelectBrand = (marca: string) => {
    setCatalogBrandJump(marca);
    setSection('catalogo');
  };

  const handleOpenExportTab = (tab: ExportOutputTab) => {
    setExportTabJump(tab);
    setSection('exportar_json');
  };

  return (
    <AppShell activeSection={section} onNavigate={setSection}>
      {section === 'resumen' && (
        <ResumenView
          onNavigate={setSection}
          onSelectBrandInCatalog={handleSelectBrand}
          onOpenExportTab={handleOpenExportTab}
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
      {section === 'ajustes' && <AjustesView />}
      <ToastHost />
    </AppShell>
  );
};

export default function App() {
  return (
    <CatalogProvider>
      <TwoStockApp />
    </CatalogProvider>
  );
}
