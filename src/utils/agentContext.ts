import type { AppSettings, CatalogItem, CatalogSnapshot, NavSection } from '../types/catalog';
import { calcSalePrice, compareCatalogs } from './catalogUtils';
import { DEFAULT_AUTO_REPLY_CONFIG, type AutoReplyConfig, type AutoReplyRule } from './autoReplyScript';

export const AUTO_REPLY_STORAGE_KEY = 'twostock_auto_reply_cfg_v1';
export const AUTO_REPLY_UPDATED_EVENT = 'twostock-auto-reply-updated';

export type AgentMode = 'general' | 'cotizar' | 'guia' | 'regla' | 'anuncio';

export interface AgentAction {
  label: string;
  target: NavSection;
  wizardStep?: number;
  brand?: string;
}

export interface SuggestedRule {
  nombre: string;
  palabrasClave: string;
  respuesta: string;
}

export interface SuggestedCopy {
  title: string;
  text: string;
}

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  mode?: AgentMode;
  actions?: AgentAction[];
  suggestedRule?: SuggestedRule | null;
  suggestedCopy?: SuggestedCopy | null;
  ruleSaved?: boolean;
  timestamp: string;
  error?: boolean;
}

export function loadAutoReplyConfigSafe(): AutoReplyConfig {
  try {
    const raw =
      localStorage.getItem(AUTO_REPLY_STORAGE_KEY) ||
      localStorage.getItem('twostock_auto_replies_v1');
    if (!raw) return DEFAULT_AUTO_REPLY_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AutoReplyConfig>;
    return {
      ...DEFAULT_AUTO_REPLY_CONFIG,
      ...parsed,
      reglas:
        Array.isArray(parsed.reglas) && parsed.reglas.length > 0
          ? parsed.reglas
          : DEFAULT_AUTO_REPLY_CONFIG.reglas,
    };
  } catch {
    return DEFAULT_AUTO_REPLY_CONFIG;
  }
}

export function saveSuggestedRuleToAutoReplies(rule: SuggestedRule): AutoReplyRule {
  const current = loadAutoReplyConfigSafe();
  const newRule: AutoReplyRule = {
    id: `ia_${Date.now().toString(36)}`,
    nombre: rule.nombre.trim(),
    activa: true,
    palabrasClave: rule.palabrasClave.trim(),
    respuesta: rule.respuesta.trim(),
  };
  const updated: AutoReplyConfig = {
    ...current,
    reglas: [newRule, ...current.reglas],
  };
  localStorage.setItem(AUTO_REPLY_STORAGE_KEY, JSON.stringify(updated));
  window.dispatchEvent(new CustomEvent(AUTO_REPLY_UPDATED_EVENT));
  return newRule;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOPWORDS = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'al', 'en', 'con', 'por', 'para',
  'que', 'cual', 'cuanto', 'vale', 'sale', 'precio', 'costo', 'tienen', 'hay', 'como',
  'me', 'mi', 'te', 'tu', 'si', 'no', 'es', 'son', 'mas', 'sin', 'sobre', 'hola',
  'busco', 'quiero', 'necesito', 'dame', 'dime', 'sobre', 'anuncio', 'copy', 'regla',
  'mensaje', 'cliente', 'cotizar', 'cotizacion', 'venta', 'vender', 'publicar', 'marca',
]);

function findMatchingItems(query: string, items: CatalogItem[], maxResults = 15): CatalogItem[] {
  const qNorm = normalizeText(query);
  if (!qNorm) return [];
  const tokens = qNorm
    .split(' ')
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
  if (tokens.length === 0) return [];

  const scored: Array<{ item: CatalogItem; score: number }> = [];
  for (const it of items) {
    const codeNorm = normalizeText(it.codigo);
    const brandNorm = normalizeText(it.marca);
    const nameNorm = normalizeText(it.item);
    const subNorm = normalizeText(it.subcategoria);
    const full = `${codeNorm} ${brandNorm} ${subNorm} ${nameNorm}`;

    let score = 0;
    for (const tk of tokens) {
      if (codeNorm && (codeNorm === tk || codeNorm.includes(tk))) score += 8;
      else if (brandNorm === tk) score += 5;
      else if (nameNorm.includes(tk)) score += 3;
      else if (full.includes(tk)) score += 1;
    }
    if (score > 0) {
      scored.push({ item: it, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults)
    .map((s) => s.item);
}

const SECTION_LABELS: Record<NavSection, string> = {
  resumen: 'Inicio (Resumen general)',
  agente_ia: 'Agente IA (Copiloto TwoStock)',
  flujo: 'Paso a paso (Asistente 1 a 5)',
  cargar_pdf: 'Cargar PDF',
  catalogo: 'Catálogo',
  comparador: 'Comparador',
  exportar_json: 'Scripts y bots',
  por_publicar: 'Por publicar',
  script_renovar: 'Script De Renovar',
  auto_respuestas: 'Auto-Respuestas FB',
  ajustes: 'Ajustes y respaldo',
  guia: 'Manual paso a paso',
};

export function buildAgentBusinessContext(params: {
  userQuery: string;
  activeSection: NavSection;
  activeSnapshot: CatalogSnapshot;
  previousSnapshot: CatalogSnapshot | null;
  publishedCodes: Set<string>;
  publishQueuePendingCount: number;
  settings: AppSettings;
}): string {
  const {
    userQuery,
    activeSection,
    activeSnapshot,
    previousSnapshot,
    publishedCodes,
    publishQueuePendingCount,
    settings,
  } = params;

  const brandMap = new Map<string, { total: number; pub: number }>();
  let totalPublished = 0;
  for (const it of activeSnapshot.items) {
    const isPub = publishedCodes.has(it.codigo.trim().toUpperCase());
    if (isPub) totalPublished += 1;
    const prev = brandMap.get(it.marca) ?? { total: 0, pub: 0 };
    prev.total += 1;
    if (isPub) prev.pub += 1;
    brandMap.set(it.marca, prev);
  }

  const brandSummary = [...brandMap.entries()]
    .sort((a, b) => (b[1].total - b[1].pub) - (a[1].total - a[1].pub))
    .slice(0, 18)
    .map(([m, st]) => `${m}: ${st.pub}/${st.total} publicados (${st.total - st.pub} pendientes)`)
    .join('; ');

  const matched = findMatchingItems(userQuery, activeSnapshot.items, 15);
  const matchedBlock =
    matched.length > 0
      ? matched
          .map((it) => {
            const p1Sale = calcSalePrice(it.precio_1_dolares, settings.factorVenta).toFixed(2);
            const p2Sale = calcSalePrice(it.precio_2_bolivares, settings.factorVenta).toFixed(2);
            const pubTag = publishedCodes.has(it.codigo.trim().toUpperCase())
              ? 'PUBLICADO'
              : 'PENDIENTE';
            return `- [${it.codigo}] ${it.marca} | ${it.item} | Stock: ${it.existencia || 'N/D'} | Costo: ${settings.simboloMoneda1}${it.precio_1_dolares.toFixed(2)} / ${settings.simboloMoneda2}${it.precio_2_bolivares.toFixed(2)} | Venta (x${settings.factorVenta.toFixed(2)}): ${settings.simboloMoneda1}${p1Sale} / ${settings.simboloMoneda2}${p2Sale} | Estado: ${pubTag}`;
          })
          .join('\n')
      : 'Ningún repuesto específico coincidió automáticamente con las palabras de esta pregunta.';

  let diffBlock = 'Solo hay 1 lista cargada (sin comparación activa).';
  if (previousSnapshot) {
    const diff = compareCatalogs(previousSnapshot, activeSnapshot);
    diffBlock = `Comparando ${previousSnapshot.fecha_catalogo} -> ${activeSnapshot.fecha_catalogo}: ${diff.nuevos} nuevos, ${diff.reingresos} reingresos, ${diff.subieron} subieron precio, ${diff.bajaron} bajaron precio, ${diff.agotados} agotados, ${diff.eliminados} eliminados.`;
  }

  const autoReply = loadAutoReplyConfigSafe();
  const activeRules = autoReply.reglas.filter((r) => r.activa);
  const rulesSummary = activeRules
    .slice(0, 12)
    .map((r) => `"${r.nombre}" [${r.palabrasClave.split(',').slice(0, 4).map((s) => s.trim()).join(', ')}]`)
    .join('; ');

  return `PANTALLA ACTUAL DEL USUARIO: ${SECTION_LABELS[activeSection]}
CATÁLOGO ACTIVO:
- Fecha: ${activeSnapshot.fecha_catalogo} | Archivo: ${activeSnapshot.nombreArchivo}
- Total repuestos: ${activeSnapshot.totalItems} | Publicados: ${totalPublished} | Pendientes: ${Math.max(0, activeSnapshot.totalItems - totalPublished)} | En cola "Por publicar": ${publishQueuePendingCount}
- Factor de venta activo: x${settings.factorVenta.toFixed(2)} | Monedas: ${settings.simboloMoneda1} y ${settings.simboloMoneda2}
- Carpeta destino PC: "${settings.carpetaDestinoNombre}"
- Resumen por marcas (top pendientes): ${brandSummary}
- Comparador: ${diffBlock}

REPUESTOS COINCIDENTES CON LA CONSULTA (precios calculados reales):
${matchedBlock}

DATOS DEL NEGOCIO (AUTO-RESPUESTAS FB / ANDROID):
- Ubicación: ${autoReply.ubicacion}
- Contacto: ${autoReply.contacto}
- Horario: ${autoReply.horario}
- Envíos: ${autoReply.envios}
- Reglas activas (${activeRules.length}): ${rulesSummary}
- Variables disponibles para reglas: {precio_info}, {ubicacion}, {contacto}, {horario}, {envios}

CONOCIMIENTO OPERATIVO DE TWOSTOCK (GUÍA COMPLETA):
- Paso 1 (Cargar PDF): Sube la lista del proveedor para actualizar precios en $ y Bs.
- Paso 2 (Elegir marca/lote): Elige marca, "★ Solo nuevos", "★ Solo cambios" o "Recortar tanda" (Del # al # o Solo sin fotos, manteniendo IDs originales).
- Paso 3 (Fotos HD): Opción recomendada "paso3y4_fotos_y_carpetas_MARCA.py" (Todo-en-Uno sin login ni F12; reintentar faltantes con --solo-sin-fotos). Opción clásica: JS en consola F12 de mercadolibre.com.ve -> subir paso3_catalogo_MARCA.json en 3B.
- Paso 4 (Carpetas y revisión): Abre "${settings.carpetaDestinoNombre}/revisar_fotos.html" con doble clic antes de publicar para detectar carpetas de 0 o 1 foto. Si usaste método clásico, corre paso4_organizar_*.py (o --reemplazar-fotos para mejorar calidad).
- Paso 5 (Publicar en FB v2.19): Guarda "paso5_publicar_fb.py" DENTRO de "${settings.carpetaDestinoNombre}/". Usa perfil_fb_twostock/ (NO BORRAR). Primero prueba con --dry-run (opción [5] de 00_INICIAR_TWOSTOCK.bat). Convierte .webp a .jpg calidad 95 y registra conteo en publicados_fb.json (NO BORRAR). Control en vivo en barra de Chrome o consola: p (pausa), p 10 (pausa 10 min), r (reanudar), s (saltar), q (detener).
- Recuperar anuncios con 0 o 1 foto: Paso 2 -> Recortar tanda -> --solo-sin-fotos -> borrar malos en FB -> Paso 5 limpiador "Abrir publicados_fb.json" -> "Marcar incompletos" -> volver a correr paso5_publicar_fb.py.
- Bot PC (Auto-Respuestas FB v1.7): Corre en paralelo porque usa perfil_chrome_fb_mensajes/ separado.
- App Android TwoStock (v1.0.x): Menú hamburguesa con Inicio ("Respondidas hoy" con reinicio diario y toque para abrir el chat en Messenger), Reglas (selector de apps por regla: Messenger, Messenger Lite, WhatsApp, WhatsApp Business), Entrenamiento, Ajustes y apps, y Guía y ayuda. Protección anti-vendedores/chats personales (enviarRespaldoSinRegla desactivado por defecto, ignorar frases de vendedor, botón "Ignorar chat"). Sincronización bidireccional: Web exporta JSON v2 a Android, Android exporta twostock_backup_android.json y se importa de vuelta en Auto-Respuestas FB.
- Errores Android comunes:
  1. "Configuración restringida" al activar acceso a notificaciones: en Android 13/14/15 o Xiaomi/HyperOS ve a Ajustes -> Apps -> TwoStock -> menú 3 puntos (o Info de app abajo) -> "Permitir configuración restringida", luego vuelve a Acceso a notificaciones y activa TwoStock.
  2. "Conflicto con el paquete" al actualizar APK: ocurre si la compilación previa tenía firma temporal distinta. Desinstala la versión anterior una sola vez (respalda JSON primero) e instala la versión firmada con GitHub Secrets (ANDROID_KEYSTORE_*).
- Respaldo completo web: Ajustes y respaldo -> "Descargar respaldo completo (.json)" incluye snapshots, cola, configuraciones, códigos publicados, wizard y reglas/entrenamiento de auto-respuestas.`;
}
