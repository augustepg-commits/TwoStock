import React, { useState } from 'react';
import {
  LayoutGrid,
  ListChecks,
  FileUp,
  Package,
  GitCompareArrows,
  FileJson2,
  FolderKanban,
  Settings,
  BookOpen,
  RefreshCw,
  MessageSquareText,
  Menu,
  X,
  Bot,
} from 'lucide-react';
import type { NavSection } from '../types/catalog';
import { BrandLogo, TwoStockMark } from './BrandLogo';
import { useCatalog } from '../context/CatalogContext';

interface AppShellProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  children: React.ReactNode;
}

const SECTION_META: Record<NavSection, { label: string; title: string }> = {
  resumen: { label: 'Inicio', title: 'Resumen general' },
  agente_ia: { label: 'Agente IA', title: 'Copiloto TwoStock IA' },
  flujo: { label: 'Paso a paso', title: 'Asistente paso a paso' },
  cargar_pdf: { label: 'Cargar PDF', title: 'Importar lista PDF' },
  catalogo: { label: 'Catálogo', title: 'Repuestos y precios' },
  comparador: { label: 'Comparador', title: 'Comparar listas' },
  exportar_json: { label: 'Scripts y bots', title: 'Scripts para fotos, carpetas y Facebook' },
  por_publicar: { label: 'Por publicar', title: 'Cola de publicaciones' },
  script_renovar: { label: 'Script De Renovar', title: 'Script De Renovar' },
  auto_respuestas: { label: 'Auto-Respuestas FB', title: 'Auto-Respuestas FB' },
  ajustes: { label: 'Ajustes', title: 'Configuración y listas guardadas' },
  guia: { label: 'Guía', title: 'Guía rápida de uso' },
};

const NAV_GROUPS: {
  label: string;
  items: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    label: 'Operación diaria',
    items: [
      { id: 'resumen', label: 'Inicio', icon: LayoutGrid },
      { id: 'agente_ia', label: 'Agente IA', icon: Bot },
      { id: 'flujo', label: 'Paso a paso', icon: ListChecks },
      { id: 'por_publicar', label: 'Por publicar', icon: FolderKanban },
    ],
  },
  {
    label: 'Catálogo y cambios',
    items: [
      { id: 'cargar_pdf', label: 'Cargar PDF', icon: FileUp },
      { id: 'catalogo', label: 'Catálogo', icon: Package },
      { id: 'comparador', label: 'Comparador', icon: GitCompareArrows },
    ],
  },
  {
    label: 'Bots y utilidades',
    items: [
      { id: 'exportar_json', label: 'Scripts y bots', icon: FileJson2 },
      { id: 'auto_respuestas', label: 'Auto-Respuestas FB', icon: MessageSquareText },
      { id: 'script_renovar', label: 'Script De Renovar', icon: RefreshCw },
    ],
  },
  {
    label: 'Sistema y manual',
    items: [
      { id: 'ajustes', label: 'Ajustes y respaldo', icon: Settings },
      { id: 'guia', label: 'Manual paso a paso', icon: BookOpen },
    ],
  },
];

export const AppShell: React.FC<AppShellProps> = ({ activeSection, onNavigate, children }) => {
  const { activeSnapshot, publishQueue, settings, snapshots, publishedCodes } = useCatalog();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const pendingPublishCount = publishQueue.filter((i) => i.estado === 'por_publicar').length;
  const publishedInActive = activeSnapshot.items.filter((it) =>
    publishedCodes.has(it.codigo.trim().toUpperCase())
  ).length;
  const publishedPct =
    activeSnapshot.totalItems > 0
      ? Math.round((publishedInActive / activeSnapshot.totalItems) * 100)
      : 0;

  const handleSelect = (id: NavSection) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#16181D] border-r border-[#282C35]">
      <div className="h-[76px] px-4 flex items-center justify-between border-b border-[#282C35] shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('resumen')}
          className="focus:outline-none focus-visible:ring-2 focus-visible:ring-[#33C6F4] rounded-md"
          aria-label="Ir al inicio de TwoStock"
        >
          <BrandLogo />
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-2 text-[#98A1B0] hover:text-[#F4F6F9] rounded-md"
          aria-label="Cerrar menú"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto" aria-label="Navegación principal">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1">
            <div className="px-3 pb-1 text-[11.5px] font-medium text-[#7F899B]">
              {group.label}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              const count =
                item.id === 'catalogo'
                  ? activeSnapshot.totalItems
                  : item.id === 'por_publicar' && pendingPublishCount > 0
                  ? pendingPublishCount
                  : item.id === 'comparador' && snapshots.length > 1
                  ? snapshots.length
                  : null;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-[13.5px] font-medium transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#33C6F4] ${
                    active
                      ? 'bg-[#22262E] text-[#F4F6F9]'
                      : 'text-[#9BA5B5] hover:bg-[#1D2027] hover:text-[#F4F6F9]'
                  }`}
                  aria-current={active ? 'page' : undefined}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-[17px] h-[17px] shrink-0 ${
                        active ? 'text-[#33C6F4]' : 'text-[#7F899B]'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {count !== null && (
                    <span
                      className={`font-mono text-[11.5px] tabular-nums shrink-0 ${
                        active ? 'text-[#33C6F4]' : 'text-[#8E97A6]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="px-4 py-4 border-t border-[#282C35] space-y-3 shrink-0">
        <div className="space-y-1.5 text-[12px]">
          <div className="flex items-center justify-between text-[#98A1B0]">
            <span>Publicados</span>
            <span className="font-mono text-emerald-400 tabular-nums">
              {publishedInActive}/{activeSnapshot.totalItems} ({publishedPct}%)
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-[#111215] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#33C6F4] to-emerald-400 transition-transform duration-300 origin-left"
              style={{ transform: `scaleX(${Math.min(1, Math.max(0, publishedPct / 100))})` }}
            />
          </div>
        </div>

        <div className="space-y-1.5 text-[11.5px] pt-2.5 border-t border-[#232730]">
          <div className="flex items-center justify-between text-[#98A1B0]">
            <span>Lista activa</span>
            <span className="font-mono text-[#F4F6F9] tabular-nums">
              {activeSnapshot.fecha_catalogo}
            </span>
          </div>
          <div className="flex items-center justify-between text-[#98A1B0]">
            <span>Factor de venta</span>
            <span className="font-mono text-[#33C6F4] tabular-nums">
              ×{settings.factorVenta.toFixed(2)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 pt-2.5 border-t border-[#232730]">
          <div className="w-8 h-8 rounded-full bg-[#22262E] border border-[#2F3542] flex items-center justify-center shrink-0">
            <TwoStockMark className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-[#F4F6F9] truncate leading-tight">
              Repuestos Diésel
            </div>
            <div className="text-[11px] text-[#8E97A6] truncate leading-tight mt-0.5">
              ML · FB Marketplace
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#111215] text-[#F4F6F9] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-[260px] max-w-[82vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-[#111215]/95 backdrop-blur-sm border-b border-[#282C35] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#98A1B0] hover:text-[#F4F6F9] rounded-md"
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="lg:hidden">
              <BrandLogo compact />
            </div>
            <div className="hidden lg:flex items-center gap-2.5 text-[13px] min-w-0">
              <span className="text-[#6C7585] whitespace-nowrap">TwoStock</span>
              <span className="text-[#3C424F]" aria-hidden="true">/</span>
              <span className="font-display font-semibold text-[#F4F6F9] text-[15px] tracking-tight truncate">
                {SECTION_META[activeSection].title}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleSelect('flujo')}
              className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] hover:text-[#F4F6F9] transition-colors whitespace-nowrap shrink-0"
            >
              <ListChecks className="w-3.5 h-3.5 text-[#33C6F4]" />
              <span>Paso a paso</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelect('cargar_pdf')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              <FileUp className="w-4 h-4 stroke-[2.2]" />
              <span>Cargar PDF</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
};
