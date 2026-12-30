import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  ArrowRight,
  AlertCircle,
  Laptop,
  FolderOpen,
  FileUp,
  FileCode2,
  Terminal,
  Store,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
  Wrench,
  FileWarning,
  HardDriveDownload,
  PlayCircle,
  MessageSquareText,
  Bot,
  Search,
  Smartphone,
  CheckSquare,
  Square,
  RotateCcw,
} from 'lucide-react';
import type { NavSection } from '../types/catalog';
import { useCatalog } from '../context/CatalogContext';
import { buildWindowsLauncherBat, downloadTextFile } from '../utils/catalogUtils';
import type { AgentMode } from '../utils/agentContext';

interface GuiaViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenWizardStep: (step: number) => void;
  onAskAgent: (prompt: string, mode?: AgentMode) => void;
}

const DAILY_CHECKLIST_KEY = 'twostock_daily_checklist_v1';

const DAILY_CHECKLIST_ITEMS = [
  {
    id: 'pdf',
    title: 'Confirmar si llegó lista PDF nueva',
    desc: 'Si cambió la lista del proveedor, súbela en Paso 1 y revisa el Comparador.',
  },
  {
    id: 'fotos',
    title: 'Preparar lote y revisar revisar_fotos.html',
    desc: 'Verifica carpetas con 0 o 1 foto antes de publicar en Marketplace.',
  },
  {
    id: 'publicar',
    title: 'Publicar tanda sana (10 a 20 artículos)',
    desc: 'Ejecuta paso5_publicar_fb.py desde la carpeta de publicaciones y revisa pausas.',
  },
  {
    id: 'respuestas',
    title: 'Revisar Auto-Respuestas en Android / PC',
    desc: 'Mira "Respondidas hoy", ignora chats de vendedores y entrena alguna respuesta si hace falta.',
  },
  {
    id: 'respaldo',
    title: 'Respaldo semanal al día',
    desc: 'Descarga respaldo completo (.json) en Ajustes para proteger listas y reglas.',
  },
];

function getTodayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function loadDailyChecklist(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(DAILY_CHECKLIST_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { date?: string; done?: Record<string, boolean> };
    if (parsed.date !== getTodayKey()) return {};
    return parsed.done ?? {};
  } catch {
    return {};
  }
}

function buildManualText(carpetaDestino: string): string {
  return `TWOSTOCK — MANUAL DEL OPERADOR (GUÍA COMPLETA)
================================================
Guarda este archivo junto a tus scripts. Cualquier persona nueva puede seguir
estas instrucciones desde cero sin saber programación.

======================================================================
1. PRIMERA VEZ EN UNA COMPUTADORA NUEVA (SOLO SE HACE UNA VEZ)
======================================================================
1. Descarga e instala Python 3 desde https://www.python.org/downloads/
   IMPORTANTE EN WINDOWS: Marca la casilla "Add Python to PATH" antes de
   dar clic en "Install Now".
2. Crea una carpeta de trabajo (ejemplo: C:\\TwoStock) y coloca ahí el archivo
   00_INICIAR_TWOSTOCK.bat descargado desde TwoStock (Paso 5 o Manual).
3. Haz doble clic en 00_INICIAR_TWOSTOCK.bat y elige la opción [1]:
   (Instala/actualiza Playwright, Pillow y Chromium automáticamente).
   Si prefieres hacerlo a mano en consola (Win + R -> cmd -> Enter):
   pip install --upgrade playwright pillow && playwright install chromium
4. Inicia sesión UNA vez en Facebook cuando el bot maestro abra Chrome por primera
   vez (la sesión se guarda sola en la carpeta "perfil_fb_twostock").
5. Haz una prueba segura sin publicar nada (opción [5] del menú .bat o):
   python paso5_publicar_fb.py --dry-run

======================================================================
2. ¿QUÉ QUIERES HACER HOY? (RUTAS RÁPIDAS)
======================================================================

RUTA A — OPERACIÓN DIARIA NORMAL (SIN USAR CONSOLA F12)
------------------------------------------------------
1. Abre TwoStock -> "Paso a paso".
2. Paso 2: Elige la marca (o varias, o "Todas") y verifica el Factor de venta
   (ejemplo: 1.60 = costo x 1.60 = +60% de ganancia).
3. Paso 3 (Opción rápida Todo-en-Uno): Descarga "paso3y4_fotos_y_carpetas_MARCA.py"
   y ejecútalo (o usa la opción [2] de 00_INICIAR_TWOSTOCK.bat).
   -> Busca fotos directo en la web (sin login ni captcha de Mercado Libre),
      baja las imágenes HD, crea todas las carpetas dentro de "${carpetaDestino}/"
      y genera el revisor visual "revisar_fotos.html".
   -> (Si algún día prefieres solo Mercado Libre usando tu navegador ya logueado,
      puedes seguir usando el método clásico F12 en mercadolibre.com.ve + Paso 4).
4. ANTES DE PUBLICAR: Abre con doble clic "${carpetaDestino}\\revisar_fotos.html".
   -> Filtra por "Sin fotos (0)" o "Solo 1 foto" para verificar visualmente
      que todas las fotos descargadas se vean bien y correspondan al repuesto.
5. Paso 5: Guarda "paso5_publicar_fb.py" DENTRO de "${carpetaDestino}/"
   y ejecútalo (o usa la opción [6] de 00_INICIAR_TWOSTOCK.bat).
   -> Al arrancar te preguntará qué marca publicar (o ENTER para TODAS).
   -> Sube las fotos HD convirtiendo .webp a .jpg calidad 95, añade la foto de
      cierre al final y guarda en "publicados_fb.json" cuántas fotos confirmó FB.
6. Opcional: Si quieres responder mensajes automáticamente al mismo tiempo,
   ejecuta "bot_respuestas_fb.py" (opción [7] del menú .bat). Puede correr en
   paralelo porque usa un perfil de Chrome separado ("perfil_chrome_fb_mensajes").

RUTA B — LLEGÓ UN PDF NUEVO DEL PROVEEDOR
-----------------------------------------
1. Paso 1: Clic en "Seleccionar PDF" y sube la lista nueva.
2. Entra a "Comparador" en el menú izquierdo para ver qué subió de precio,
   qué bajó, qué es nuevo y qué salió de stock.
   -> Descarga el listado de "No disponibles" si necesitas desactivar/pausar
      esos anuncios viejos en Facebook Marketplace.
3. En el Paso 2 elige "★ Solo nuevos" (para publicar lo recién llegado) o
   "★ Solo cambios" (para actualizar precios/stock).

RUTA C — RECUPERAR ANUNCIOS SIN FOTOS O PUBLICADOS CON 1 SOLA FOTO
------------------------------------------------------------------
1. En el Paso 2 usa "Recortar tanda" ("Del # al #" ej. 297 al 327, o "Solo sin fotos").
   Se conservan los números originales de carpeta.
2. Corre el script todo-en-uno con --solo-sin-fotos:
   python paso3y4_fotos_y_carpetas_MARCA.py --solo-sin-fotos
   (O usa el método clásico: Paso 3 JS/JSON + Paso 4 con --reemplazar-fotos).
3. Abre "${carpetaDestino}\\revisar_fotos.html" para confirmar que ya tienen sus fotos HD.
4. En Facebook Marketplace, borra manualmente los anuncios que salieron sin fotos o
   con 1 sola foto.
5. En TwoStock -> Paso 5, abre el limpiador "Abrir publicados_fb.json":
   -> Pulsa "Marcar incompletos" (detecta automáticamente los anuncios de 0 o 1 foto
      o los códigos de versiones anteriores) y descarga el "publicados_fb.json" limpio.
   -> Reemplaza el archivo dentro de "${carpetaDestino}\\publicados_fb.json".
6. Ejecuta otra vez "paso5_publicar_fb.py": solo publicará los que faltaban.

======================================================================
3. MAPA DE ARCHIVOS Y QUÉ NO SE DEBE BORRAR
======================================================================
- ${carpetaDestino}/           -> Carpetas de productos listos para publicar.
- revisar_fotos.html          -> Catálogo visual offline para revisar fotos con doble clic.
- paso3_catalogo_*.json       -> Respaldo JSON con los enlaces HD de Mercado Libre.
- paso3y4_fotos_y_carpetas_*.py -> Script Python Todo-en-Uno (fotos HD + carpetas).
- paso4_organizar_*.py        -> Script Python clásico (solo crea carpetas desde JSON).
- paso5_publicar_fb.py        -> Script maestro unificado para publicar en Facebook (v2.19).
- publicados_fb.json          -> ¡NO BORRAR! Registro de anuncios ya subidos y conteo de fotos.
                                 Si se borra, el bot volverá a publicar anuncios repetidos.
- perfil_fb_twostock/         -> ¡NO BORRAR! Sesión guardada de Facebook para publicar.
- perfil_chrome_fb_mensajes/  -> ¡NO BORRAR! Sesión separada del Bot de Auto-Respuestas.
- bot_respuestas_fb.py        -> Bot que responde consultas de compradores en Messenger/FB.
- 00_INICIAR_TWOSTOCK.bat     -> Menú con botones numéricos para Windows (sin recordar comandos).
- errores_fb/                 -> Capturas automáticas si algún formulario de FB falla.
- twostock_respaldo_*.json    -> Copia completa de listas, configuraciones e historial (Ajustes).

======================================================================
4. CONTROL EN VIVO Y REGLAS DE ORO DE SEGURIDAD
======================================================================
- Mientras corre "paso5_publicar_fb.py", puedes usar la barra flotante arriba en
  Chrome (Pausar, Pausar X min, Saltar, Detener) o escribir en la consola:
    p       = Pausar ahora / Reanudar
    p 10    = Pausar 10 minutos y reanudar solo
    r       = Reanudar inmediatamente
    s       = Saltar el producto actual
    q       = Detener al terminar este producto (guarda todo en publicados_fb.json)
- Límite sano por sesión: 10 a 20 publicaciones seguidas, con pausas de 25 a 55 seg
  entre anuncios (y descanso de 10 min cada 10 anuncios si haces tandas grandes).
- Respaldo semanal: En "Ajustes y respaldo" -> "Descargar respaldo completo (.json)".
  Así nunca pierdes listas ni configuración si cambias de PC o limpias el navegador.

======================================================================
5. SOLUCIÓN RÁPIDA SI ALGO FALLA MAÑANA
======================================================================
- "'python' no se reconoce": El menú .bat detecta "python" o "py" automáticamente.
  Si escribes en consola a mano, usa "py" en vez de "python".
- "No se encontró el archivo": Pon "paso5_publicar_fb.py" DENTRO de "${carpetaDestino}/".
  Pon los scripts paso3y4 / paso4 en tu carpeta de trabajo principal junto al .bat.
- "Facebook subió 1 sola foto": Actualiza Pillow (opción [1] del .bat) y usa
  paso5_publicar_fb.py v2.19 (convierte .webp -> .jpg calidad 95 y valida conteo).
- "Mercado Libre no devuelve fotos": Asegúrate de tener Playwright/Chromium instalado
  (opción [1] del .bat) para que el Todo-en-Uno abra Chrome; si te pide verificación
  en pantalla, resuélvela una vez y luego reintenta con --solo-sin-fotos. También puedes
  usar el Paso 3 clásico pegando el JS en la consola F12 de mercadolibre.com.ve.
- "La web se ve desactualizada": Pulsa Ctrl + Shift + R para recargar sin caché.
`;
}

export const GuiaView: React.FC<GuiaViewProps> = ({
  onNavigate,
  onOpenWizardStep,
  onAskAgent,
}) => {
  const { settings, notify } = useCatalog();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [checklist, setChecklist] = useState<Record<string, boolean>>(() => loadDailyChecklist());

  const toggleChecklist = (id: string) => {
    setChecklist((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(
          DAILY_CHECKLIST_KEY,
          JSON.stringify({ date: getTodayKey(), done: next })
        );
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  };

  const resetChecklist = () => {
    setChecklist({});
    try {
      localStorage.removeItem(DAILY_CHECKLIST_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const completedChecklist = DAILY_CHECKLIST_ITEMS.filter((it) => checklist[it.id]).length;

  const manualText = useMemo(
    () => buildManualText(settings.carpetaDestinoNombre),
    [settings.carpetaDestinoNombre]
  );

  const launcherBat = useMemo(
    () =>
      buildWindowsLauncherBat({
        step5Script: 'paso5_publicar_fb.py',
        carpetaDestino: settings.carpetaDestinoNombre,
      }),
    [settings.carpetaDestinoNombre]
  );

  const copy = async (text: string, key: string, msg = 'Copiado') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      notify(msg, 'success');
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      notify('No se pudo copiar automáticamente', 'warning');
    }
  };

  const quickRoutes = [
    {
      id: 'nueva-pc',
      badge: 'RUTA 1 · PRIMERA VEZ',
      title: 'PC nueva o persona nueva',
      icon: Laptop,
      accent: 'border-[#33C6F4]/35 bg-[#33C6F4]/[0.06]',
      badgeColor: 'text-[#33C6F4]',
      steps: [
        'Instala Python 3 (python.org) marcando «Add Python to PATH».',
        'Descarga el menú 00_INICIAR_TWOSTOCK.bat y elige la opción [1] para instalar todo.',
        'Corre la opción [5] (--dry-run) e inicia sesión una vez en Chrome cuando se abra.',
      ],
      actionLabel: 'Descargar menú .bat',
      onAction: () => {
        downloadTextFile(launcherBat.filename, launcherBat.batCode, 'text/plain;charset=utf-8');
        notify(`Descargado ${launcherBat.filename}`, 'success');
      },
    },
    {
      id: 'diaria',
      badge: 'RUTA 2 · DÍA A DÍA',
      title: 'Publicar tanda diaria (fácil)',
      icon: PlayCircle,
      accent: 'border-emerald-500/35 bg-emerald-500/[0.06]',
      badgeColor: 'text-emerald-300',
      steps: [
        'Paso 2: Elige marca y confirma Factor de venta.',
        'Paso 3: Descarga el Script Python Todo-en-Uno (sin F12) o usa opción [2] del .bat.',
        `Abre ${settings.carpetaDestinoNombre}/revisar_fotos.html y luego publica con paso5_publicar_fb.py.`,
      ],
      actionLabel: 'Ir al Paso 2',
      onAction: () => onOpenWizardStep(2),
    },
    {
      id: 'pdf-nuevo',
      badge: 'RUTA 3 · LISTA NUEVA',
      title: 'Llegó un PDF nuevo',
      icon: FileUp,
      accent: 'border-sky-500/35 bg-sky-500/[0.06]',
      badgeColor: 'text-sky-300',
      steps: [
        'Paso 1: Sube el nuevo PDF del proveedor.',
        'Entra a Comparador para ver subidas, bajadas y descargar la lista de agotados.',
        'Paso 2: Filtra «★ Solo nuevos» o «★ Solo cambios» para trabajar solo lo distinto.',
      ],
      actionLabel: 'Subir PDF (Paso 1)',
      onAction: () => onOpenWizardStep(1),
    },
    {
      id: 'recuperar',
      badge: 'RUTA 4 · ARREGLAR FOTOS',
      title: 'Recuperar sin fotos o 1 foto',
      icon: Wrench,
      accent: 'border-amber-500/35 bg-amber-500/[0.06]',
      badgeColor: 'text-amber-300',
      steps: [
        'Paso 2: Usa «Recortar tanda» (Del # al # o Solo sin fotos) y baja fotos con --solo-sin-fotos.',
        'Borra en Facebook los anuncios que quedaron malos con 1 foto.',
        'Paso 5: Usa «Abrir publicados_fb.json» → «Marcar incompletos» y vuelve a correr paso5_publicar_fb.py.',
      ],
      actionLabel: 'Ir al limpiador (Paso 5)',
      onAction: () => onOpenWizardStep(5),
    },
  ];

  const steps = [
    {
      num: 1,
      icon: FileUp,
      title: 'Cargar el PDF del proveedor',
      where: 'Menú izquierdo → «Paso a paso» → botón «Seleccionar PDF».',
      what: [
        'Arrastra o selecciona la lista de precios .pdf que envió el proveedor.',
        'Espera unos segundos mientras se leen todas las páginas y precios automáticamente.',
        'Si ya trabajas sobre la última lista guardada, haz clic en «Usar esta lista».',
      ],
      result: 'Todo el catálogo con precios en $ y Bs queda guardado en TwoStock.',
      tip: 'Cuando llegue otra lista después, usa «Comparador» para saber qué subió, bajó o se agotó.',
    },
    {
      num: 2,
      icon: CheckCircle2,
      title: 'Elegir marca, ganancia y rango (si hace falta)',
      where: 'Pantalla «Paso 2 · Elige la marca y confirma la fórmula».',
      what: [
        'Elige una marca (ej. CUMMINS, WABCO), varias, Todas, «★ Solo nuevos» o «★ Solo cambios».',
        'En «Factor de venta», revisa el multiplicador (ej. 1.60 = costo × 1.60 = +60% ganancia).',
        'Si solo quieres repetir un rango (ej. del 297 al 327) o «Solo sin fotos», activa «Recortar tanda»: conserva los IDs originales.',
      ],
      result: 'El lote exacto y sus precios quedan listos para los pasos 3, 4 y 5.',
      tip: 'No necesitas repetir todo el catálogo cuando solo faltaron unas carpetas al final.',
    },
    {
      num: 3,
      icon: FileCode2,
      title: 'Sacar las fotos HD (Todo-en-Uno o clásico F12)',
      where: 'Pantalla «Paso 3 · Extrae las fotos HD de Mercado Libre».',
      what: [
        'OPCIÓN RÁPIDA (recomendada): Descarga «paso3y4_fotos_y_carpetas_MARCA.py» y ejecútalo en tu PC. Busca fotos directo en la web sin pedir inicio de sesión ni captchas, crea todas las carpetas y genera revisar_fotos.html.',
        'Si alguna carpeta queda vacía, vuelve a correrlo con --solo-sin-fotos.',
        'OPCIÓN CLÁSICA (F12 en ML): Copia el script JS, abre mercadolibre.com.ve -> F12 -> Consola (allow pasting si lo pide), pega y sube el paso3_catalogo_MARCA.json descargado en «3B».',
      ],
      result: 'Fotos en resolución HD original (D_NQ_NP_ / -O) con limpieza automática de títulos con paréntesis.',
      tip: 'Si usaste la opción rápida Todo-en-Uno, también te deja listo paso3_catalogo_MARCA.json para subirlo en 3B si quieres ver las miniaturas dentro de TwoStock.',
    },
    {
      num: 4,
      icon: FolderOpen,
      title: 'Crear carpetas y revisar fotos visualmente',
      where: 'Pantalla «Paso 4 · Ordena las carpetas y fotos con Python».',
      what: [
        'Si usaste el script clásico, descarga paso4_organizar_marca.py junto a paso3_catalogo_MARCA.json y ejecútalo (o agrega --reemplazar-fotos para mejorar fotos borrosas viejas a HD).',
        'Si ya corriste el script Todo-en-Uno en el Paso 3, ¡este paso ya quedó hecho!',
        `Abre con doble clic «${settings.carpetaDestinoNombre}/revisar_fotos.html» para ver todas las carpetas en cuadrícula y filtrar las que tengan 0 o 1 foto antes de publicar.`,
      ],
      result: `Carpetas «${settings.carpetaDestinoNombre}/MARCA/ID - Producto» listas con fotos HD, info.txt, datos.json y revisor HTML offline.`,
      tip: 'En revisar_fotos.html cada tarjeta sin foto tiene un botón directo «Buscar en ML ↗» por si quieres guardar una foto manual.',
    },
    {
      num: 5,
      icon: Store,
      title: 'Publicar en Facebook Marketplace (v2.19)',
      where: 'Pantalla «Paso 5 · Automatiza Facebook Marketplace».',
      what: [
        `Deja activado «Script maestro único» y guarda «paso5_publicar_fb.py» DENTRO de «${settings.carpetaDestinoNombre}/».`,
        'La primera vez prueba sin publicar real usando --dry-run (u opción [5] del menú .bat).',
        'Ejecuta «python paso5_publicar_fb.py»: si hay varias marcas pendientes te preguntará cuál publicar hoy (o ENTER para todas).',
        'El bot convierte .webp a .jpg calidad 95, añade la foto de cierre, verifica cuántas fotos confirmó Facebook y guarda ese conteo en publicados_fb.json.',
      ],
      result: 'Anuncios publicados con máxima nitidez, pausas humanas de seguridad y conteo real verificado.',
      tip: 'Puedes controlar o pausar el bot en vivo desde la barra flotante superior dentro de Chrome o escribiendo p, p 10, r, s, q en la consola.',
    },
  ];

  const fileMap = [
    {
      name: `${settings.carpetaDestinoNombre}/`,
      protect: 'Mantener',
      desc: 'Carpeta madre donde viven todas las subcarpetas de repuestos organizadas por marca.',
    },
    {
      name: 'revisar_fotos.html',
      protect: 'Visual',
      desc: 'Archivo que abres con doble clic antes de publicar para detectar rápido carpetas sin fotos o con 1 foto.',
    },
    {
      name: 'paso3y4_fotos_y_carpetas_*.py',
      protect: 'Script',
      desc: 'Bot Todo-en-Uno: busca fotos HD en Mercado Libre, baja imágenes, arma carpetas y crea revisar_fotos.html.',
    },
    {
      name: 'paso5_publicar_fb.py',
      protect: 'Script maestro',
      desc: 'Un solo script para todas las marcas (v2.19). Debe vivir DENTRO de la carpeta de publicaciones.',
    },
    {
      name: 'publicados_fb.json',
      protect: 'NO BORRAR',
      desc: 'Memoria de todo lo publicado y cuántas fotos subió. Si se borra, el bot volvería a publicar anuncios repetidos.',
    },
    {
      name: 'perfil_fb_twostock/',
      protect: 'NO BORRAR',
      desc: 'Guarda tu sesión abierta de Facebook para el publicador (Paso 5).',
    },
    {
      name: 'perfil_chrome_fb_mensajes/',
      protect: 'NO BORRAR',
      desc: 'Sesión separada para bot_respuestas_fb.py. Gracias a que es distinta, ambos bots corren a la vez sin cerrarse.',
    },
    {
      name: '00_INICIAR_TWOSTOCK.bat',
      protect: 'Atajo Windows',
      desc: 'Menú con opciones [1] a [7] con doble clic para no tener que escribir comandos a mano.',
    },
    {
      name: 'twostock_respaldo_*.json',
      protect: 'Copia semanal',
      desc: 'Respaldo descargable desde «Ajustes y respaldo» para pasar toda tu web TwoStock a otra PC en 10 segundos.',
    },
  ];

  const faqs = [
    {
      q: 'En Windows dice «python no se reconoce como un comando»',
      a: 'Usa el menú 00_INICIAR_TWOSTOCK.bat (detecta python o py solo). Si escribes a mano, cambia python por py. Si tampoco existe, instala Python 3 desde python.org marcando la casilla «Add Python to PATH».',
    },
    {
      q: 'Dice que no encuentra paso3_catalogo_*.json o la carpeta de publicaciones',
      a: `Guarda «paso5_publicar_fb.py» DENTRO de «${settings.carpetaDestinoNombre}/». El script Todo-en-Uno o paso4_organizar_*.py van en tu carpeta de trabajo principal (afuera, junto al .bat).`,
    },
    {
      q: '¿Tengo que escribir mi contraseña de Facebook en algún script?',
      a: 'No, nunca. La primera vez se abre Chrome normal, tú inicias sesión una sola vez y esa sesión queda guardada en perfil_fb_twostock.',
    },
    {
      q: '¿Por qué Facebook subió solo 1 foto en un anuncio?',
      a: 'Ocurre si falta la librería Pillow (sin Pillow los .webp no pasan a .jpg) o por corte de red al subir. Instala/actualiza Pillow con la opción [1] del .bat y usa paso5_publicar_fb.py v2.19: convierte a JPG calidad 95, reintenta foto por foto y registra fotos_subidas en publicados_fb.json.',
    },
    {
      q: '¿Puedo responder mensajes mientras publico anuncios?',
      a: 'Sí. El Paso 5 usa perfil_fb_twostock y «Auto-Respuestas FB» usa perfil_chrome_fb_mensajes, así que pueden ejecutarse al mismo tiempo sin bloquearse.',
    },
    {
      q: 'Necesito pasar TwoStock a otra computadora o no perder mis listas guardadas',
      a: 'Entra en «Ajustes y respaldo» → «Descargar respaldo completo (.json)». En la computadora nueva abres TwoStock, entras a Ajustes y cargas ese archivo.',
    },
    {
      q: 'Android muestra «Configuración restringida» al activar permisos',
      a: 'En Android 13/14/15 o Xiaomi/HyperOS ve a Ajustes del teléfono → Apps → TwoStock → menú de 3 puntos (o parte inferior de Info. de la app) → «Permitir configuración restringida». Luego vuelve a Acceso a notificaciones y activa TwoStock.',
    },
    {
      q: 'Al actualizar el APK sale «conflicto con el paquete»',
      a: 'Ocurre si la versión instalada tenía una firma temporal distinta. Exporta tu respaldo JSON desde la app Android, desinstala esa versión una sola vez e instala la nueva compilada con tus secretos de firma fijos en GitHub.',
    },
    {
      q: 'El bot de Android respondió a un vendedor al que yo le escribí',
      a: 'Mantén desactivado «Enviar respaldo sin regla», activa «Ignorar frases de vendedor» y toca «Ignorar chat» en esa conversación desde Inicio. Así el bot protege tus compras y chats personales.',
    },
    {
      q: 'Veo la página en blanco o no aparecen botones nuevos',
      a: 'Pulsa Ctrl + Shift + R en Windows (o Cmd + Shift + R en Mac) para recargar saltando la caché del navegador.',
    },
  ];

  const qNorm = searchQuery.trim().toLowerCase();
  const filteredFaqs = useMemo(() => {
    if (!qNorm) return faqs;
    return faqs.filter(
      (f) => f.q.toLowerCase().includes(qNorm) || f.a.toLowerCase().includes(qNorm)
    );
  }, [qNorm, faqs]);

  const filteredFileMap = useMemo(() => {
    if (!qNorm) return fileMap;
    return fileMap.filter(
      (f) =>
        f.name.toLowerCase().includes(qNorm) ||
        f.desc.toLowerCase().includes(qNorm) ||
        f.protect.toLowerCase().includes(qNorm)
    );
  }, [qNorm, fileMap]);

  const androidGuideCards = [
    {
      title: 'Menú hamburguesa (5 áreas claras)',
      body: 'Todo está organizado sin saturar la pantalla: Inicio (Respondidas hoy + toque para abrir el chat en Messenger), Reglas, Entrenamiento, Ajustes y apps, y Guía y ayuda.',
    },
    {
      title: 'Reglas distintas por cada app',
      body: 'Puedes decidir qué reglas responden en Facebook Messenger, Messenger Lite, WhatsApp o WhatsApp Business para ser más específico en cada canal.',
    },
    {
      title: 'Protección de chats personales y vendedores',
      body: 'Con el respaldo genérico desactivado y el filtro de frases de vendedor activo, el bot evita responder cuando tú iniciaste la consulta. Usa «Ignorar chat» con un toque para excluirlo para siempre.',
    },
    {
      title: 'Sincronización Android ↔ Web',
      body: 'Exporta JSON desde la web para cargar reglas y catálogo en tu teléfono. Cuando entrenes correcciones en el celular, exporta twostock_backup_android.json e impórtalo de vuelta en Auto-Respuestas FB.',
    },
  ];

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-[12px] font-mono text-[#33C6F4] mb-1">
            <BookOpen className="w-4 h-4" />
            <span>MANUAL DEL OPERADOR · GUÍA SIN TECNICISMOS</span>
          </div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F4F6F9] leading-tight">
            Qué hacer paso a paso (para ti o cualquier persona mañana)
          </h1>
          <p className="text-[13.5px] text-[#98A1B0] mt-1">
            Diseñado para operar sin adivinar comandos. Descarga el manual de texto o el menú de Windows para tener todo a un doble clic.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('agente_ia')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-semibold text-[#33C6F4] bg-[#161B24] border border-[#33C6F4]/40 hover:bg-[#1B2330]"
          >
            <Bot className="w-3.5 h-3.5" />
            <span>Preguntar al Agente IA</span>
          </button>
          <button
            type="button"
            onClick={() => void copy(manualText, 'all-guide', 'Manual completo copiado')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
          >
            {copiedKey === 'all-guide' ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#33C6F4]" />
            )}
            <span>Copiar manual</span>
          </button>
          <button
            type="button"
            onClick={() => {
              downloadTextFile(
                '00_MANUAL_OPERADOR_TWOSTOCK.txt',
                manualText,
                'text/plain;charset=utf-8'
              );
              notify('Descargado 00_MANUAL_OPERADOR_TWOSTOCK.txt', 'success');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
          >
            <Download className="w-3.5 h-3.5 text-[#33C6F4]" />
            <span>Manual .txt</span>
          </button>
          <button
            type="button"
            onClick={() => {
              downloadTextFile(launcherBat.filename, launcherBat.batCode, 'text/plain;charset=utf-8');
              notify(`Descargado ${launcherBat.filename}`, 'success');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
          >
            <Terminal className="w-3.5 h-3.5 stroke-[2.3]" />
            <span>Descargar menú Windows (.bat)</span>
          </button>
        </div>
      </div>

      {/* Search + Ask AI Quick Bar */}
      <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-3.5 flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#7F899B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar en la guía: ej. restringida, python, 1 foto, respaldo, android..."
            className="w-full rounded-lg bg-[#111215] border border-[#2C313C] pl-9 pr-3 py-2 text-[13px] text-[#F4F6F9] placeholder-[#6F7889] focus:outline-none focus:border-[#33C6F4]"
          />
        </div>
        <button
          type="button"
          onClick={() =>
            onAskAgent(
              searchQuery.trim()
                ? `Ayúdame con esta duda en TwoStock: ${searchQuery.trim()}`
                : 'Explícame de forma sencilla la rutina diaria ideal en TwoStock (web, PC y Android).',
              'guia'
            )
          }
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-[12.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90 shrink-0"
        >
          <Bot className="w-4 h-4 stroke-[2.2]" />
          <span>{searchQuery.trim() ? 'Resolver con IA' : 'Preguntar al Agente IA'}</span>
        </button>
      </div>

      {/* Daily Operator Checklist */}
      <section className="bg-[#16181D] border border-emerald-500/30 rounded-xl p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[16.5px] font-semibold text-[#F4F6F9]">
              Checklist diario del operador ({completedChecklist}/{DAILY_CHECKLIST_ITEMS.length})
            </h2>
            <p className="text-[12.5px] text-[#98A1B0] mt-0.5">
              Se reinicia automáticamente cada día para que no se te escape ningún paso clave.
            </p>
          </div>
          {completedChecklist > 0 && (
            <button
              type="button"
              onClick={resetChecklist}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11.5px] text-[#9BA5B5] bg-[#111215] border border-[#2C313C] hover:text-[#F4F6F9] self-start sm:self-center"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reiniciar hoy</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {DAILY_CHECKLIST_ITEMS.map((item) => {
            const done = Boolean(checklist[item.id]);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleChecklist(item.id)}
                className={`text-left rounded-lg border p-3 flex items-start gap-2.5 transition-colors ${
                  done
                    ? 'bg-emerald-500/[0.08] border-emerald-500/35'
                    : 'bg-[#111215] border-[#282C35] hover:border-[#3A4150]'
                }`}
              >
                {done ? (
                  <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-4 h-4 text-[#7F899B] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div
                    className={`text-[12.5px] font-semibold leading-snug ${
                      done ? 'text-emerald-200 line-through' : 'text-[#F4F6F9]'
                    }`}
                  >
                    {item.title}
                  </div>
                  <p className="text-[11.5px] text-[#98A1B0] mt-0.5 leading-relaxed">{item.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* What do you want to do today? (4 Quick Routes) */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-[14px] font-semibold text-[#F4F6F9]">
          <Sparkles className="w-4 h-4 text-[#33C6F4]" />
          <h2>¿Qué quieres hacer hoy? Elige tu situación:</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {quickRoutes.map((route) => {
            const Icon = route.icon;
            return (
              <div
                key={route.id}
                className={`rounded-xl border p-4 sm:p-5 flex flex-col justify-between gap-4 ${route.accent}`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-mono text-[11px] font-semibold ${route.badgeColor}`}>
                      {route.badge}
                    </span>
                    <Icon className={`w-4 h-4 ${route.badgeColor}`} />
                  </div>
                  <h3 className="font-display text-[16px] font-semibold text-[#F4F6F9]">
                    {route.title}
                  </h3>
                  <ol className="text-[12.5px] text-[#D2D7E0] space-y-1.5 list-decimal list-inside leading-relaxed">
                    {route.steps.map((st, idx) => (
                      <li key={idx}>{st}</li>
                    ))}
                  </ol>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={route.onAction}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium text-[#F4F6F9] bg-[#111215]/90 border border-[#2C313C] hover:border-[#33C6F4]"
                  >
                    <span>{route.actionLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#33C6F4]" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* One-time PC Setup */}
      <section className="bg-[#16181D] border border-[#33C6F4]/35 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#111215] border border-[#282C35] flex items-center justify-center shrink-0">
            <Laptop className="w-5 h-5 text-[#33C6F4]" />
          </div>
          <div>
            <h2 className="font-display text-[17px] font-semibold text-[#F4F6F9]">
              Preparación inicial (solo UNA vez en una PC nueva)
            </h2>
            <p className="text-[13px] text-[#98A1B0] mt-0.5">
              Los pasos 1 y 2 funcionan aquí en la web. Para descargar fotos en lote, armar carpetas y publicar en Facebook se usa Python 3 en tu PC.
            </p>
          </div>
        </div>

        <ol className="text-[13px] text-[#D2D7E0] space-y-2 list-decimal list-inside">
          <li>
            Instala <strong className="text-[#F4F6F9]">Python 3</strong> desde{' '}
            <span className="font-mono text-[#33C6F4]">python.org/downloads</span> (en Windows marca{' '}
            <strong className="text-[#F4F6F9]">«Add Python to PATH»</strong> antes de darle a Install).
          </li>
          <li>
            Descarga{' '}
            <span className="font-mono text-[#F4F6F9]">00_INICIAR_TWOSTOCK.bat</span> con el botón de arriba, ponlo en tu carpeta de trabajo, haz doble clic y elige la opción{' '}
            <strong className="text-[#F4F6F9]">[1]</strong>.
          </li>
          <li>
            O si prefieres abrir consola a mano (<span className="font-mono bg-[#111215] px-1.5 py-0.5 rounded border border-[#282C35]">Win + R</span> → <span className="font-mono text-[#F4F6F9]">cmd</span>), ejecuta:
          </li>
        </ol>

        <div className="flex items-center justify-between gap-2 bg-[#111215] border border-[#2C313C] rounded-lg px-3.5 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Terminal className="w-4 h-4 text-[#33C6F4] shrink-0" />
            <code className="font-mono text-[12.5px] text-emerald-400 break-all">
              pip install --upgrade playwright pillow &amp;&amp; playwright install chromium
            </code>
          </div>
          <button
            type="button"
            onClick={() =>
              void copy(
                'pip install --upgrade playwright pillow && playwright install chromium',
                'setup-cmd',
                'Comando de instalación copiado'
              )
            }
            className="text-[#8E97A6] hover:text-[#33C6F4] shrink-0"
            aria-label="Copiar comando de instalación"
          >
            {copiedKey === 'setup-cmd' ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
          </button>
        </div>
      </section>

      {/* The 5 Steps Detailed */}
      <div className="space-y-4">
        {steps.map((s) => {
          const Icon = s.icon;
          return (
            <section
              key={s.num}
              className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono text-[13px] font-bold shrink-0 ${
                      s.num === 5
                        ? 'brand-gradient-bg text-[#0B0D11]'
                        : 'bg-[#111215] border border-[#282C35] text-[#33C6F4]'
                    }`}
                  >
                    {s.num}
                  </span>
                  <div>
                    <h2 className="font-display text-[17px] font-semibold text-[#F4F6F9] flex items-center gap-2">
                      <Icon className="w-4 h-4 text-[#33C6F4]" />
                      <span>{s.title}</span>
                    </h2>
                    <div className="text-[12.5px] text-[#98A1B0] mt-0.5">
                      <strong className="text-[#D2D7E0]">Dónde dar clic:</strong> {s.where}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenWizardStep(s.num)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium text-[#33C6F4] bg-[#111215] border border-[#2C313C] hover:border-[#33C6F4] shrink-0 self-start sm:self-center"
                >
                  <span>Ir al Paso {s.num}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <ol className="text-[13.5px] text-[#D2D7E0] space-y-2 list-decimal list-inside pl-1 leading-relaxed">
                {s.what.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ol>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#232730] text-[12.5px]">
                <div className="bg-[#111215] border border-emerald-500/25 rounded-lg p-3 text-[#C8D0DC]">
                  <span className="font-semibold text-emerald-400">Qué logras: </span>
                  {s.result}
                </div>
                <div className="bg-[#111215] border border-[#282C35] rounded-lg p-3 text-[#98A1B0]">
                  <span className="font-semibold text-[#F4F6F9]">Consejo: </span>
                  {s.tip}
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {/* File & Folder Map */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#111215] border border-[#282C35] flex items-center justify-center shrink-0">
            <FileWarning className="w-5 h-5 text-[#33C6F4]" />
          </div>
          <div>
            <h2 className="font-display text-[17px] font-semibold text-[#F4F6F9]">
              Qué es cada archivo y qué NO debes borrar
            </h2>
            <p className="text-[13px] text-[#98A1B0] mt-0.5">
              Referencia rápida para cualquier persona nueva que abra la carpeta mañana.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredFileMap.map((item) => {
            const isCritical = item.protect === 'NO BORRAR';
            return (
              <div
                key={item.name}
                className={`rounded-lg border p-3.5 space-y-1.5 ${
                  isCritical
                    ? 'bg-rose-500/[0.06] border-rose-500/35'
                    : 'bg-[#111215] border-[#282C35]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[12px] font-semibold text-[#F4F6F9] break-all">
                    {item.name}
                  </span>
                  <span
                    className={`text-[10.5px] font-mono px-2 py-0.5 rounded border shrink-0 ${
                      isCritical
                        ? 'text-rose-300 border-rose-500/40 bg-rose-500/15'
                        : 'text-[#8E97A6] border-[#2C313C] bg-[#16181D]'
                    }`}
                  >
                    {item.protect}
                  </span>
                </div>
                <p className="text-[12px] text-[#98A1B0] leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Safety & Live Controls */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#111215] border border-[#282C35] flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h2 className="font-display text-[17px] font-semibold text-[#F4F6F9]">
              Reglas de oro de seguridad y control en vivo
            </h2>
            <p className="text-[13px] text-[#98A1B0] mt-0.5">
              Cómo cuidar tu cuenta de Facebook y pausar o detener el bot cuando necesites.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[12.5px]">
          <div className="bg-[#111215] border border-[#282C35] rounded-lg p-4 space-y-2">
            <div className="font-semibold text-[#F4F6F9]">Controles mientras publica el bot</div>
            <ul className="space-y-1.5 text-[#C8D0DC]">
              <li>
                <span className="font-mono text-[#33C6F4]">Barra en Chrome:</span> Botones{' '}
                <strong>Pausar</strong>, <strong>5m / 15m</strong>, <strong>Saltar</strong> y{' '}
                <strong>Detener</strong> en la parte superior.
              </li>
              <li>
                <span className="font-mono text-emerald-400">p</span> + Enter en consola: Pausa o reanuda.
              </li>
              <li>
                <span className="font-mono text-emerald-400">p 10</span> + Enter: Pausa 10 minutos y vuelve solo.
              </li>
              <li>
                <span className="font-mono text-emerald-400">s</span> /{' '}
                <span className="font-mono text-emerald-400">q</span> + Enter: Salta el actual o detiene al terminar el anuncio.
              </li>
            </ul>
          </div>

          <div className="bg-[#111215] border border-[#282C35] rounded-lg p-4 space-y-2">
            <div className="font-semibold text-[#F4F6F9]">Buenas prácticas diarias</div>
            <ul className="space-y-1.5 text-[#C8D0DC]">
              <li>
                Publica tandas de <strong>10 a 20 artículos</strong> por sesión con pausas de 25 a 55 seg.
              </li>
              <li>
                Revisa siempre <span className="font-mono text-[#33C6F4]">revisar_fotos.html</span> antes de lanzar una tanda grande.
              </li>
              <li>
                Haz clic en <strong>Descargar respaldo completo (.json)</strong> en Ajustes una vez por semana para guardar todas tus listas y cambios.
              </li>
            </ul>
            <div className="pt-1 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('auto_respuestas')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] font-medium text-[#D2D7E0] bg-[#16181D] border border-[#2C313C] hover:border-[#33C6F4]"
              >
                <MessageSquareText className="w-3.5 h-3.5 text-[#33C6F4]" />
                <span>Ver Auto-Respuestas FB</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ajustes')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] font-medium text-[#D2D7E0] bg-[#16181D] border border-[#2C313C] hover:border-[#33C6F4]"
              >
                <HardDriveDownload className="w-3.5 h-3.5 text-emerald-400" />
                <span>Ir a Respaldo completo</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Recovery Checklist */}
      <section className="bg-[#16181D] border border-amber-500/35 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[17px] font-semibold text-[#F4F6F9]">
              Recuperar publicaciones sin fotos, en baja calidad o con 1 sola foto
            </h2>
            <p className="text-[12.5px] text-[#98A1B0] mt-0.5">
              Orden exacto para corregir cualquier tanda incompleta sin duplicar lo que ya salió bien.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenWizardStep(2)}
              className="px-3 py-1.5 rounded-lg text-[12px] font-medium text-amber-200 bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20"
            >
              Ir al Paso 2
            </button>
            <button
              type="button"
              onClick={() => onOpenWizardStep(5)}
              className="px-3 py-1.5 rounded-lg text-[12px] font-medium text-[#33C6F4] bg-[#111215] border border-[#2C313C] hover:border-[#33C6F4]"
            >
              Limpiar publicados_fb.json
            </button>
          </div>
        </div>

        <ol className="text-[13px] text-[#D2D7E0] space-y-2 list-decimal list-inside leading-relaxed">
          <li>
            Actualiza Playwright y Pillow (opción <span className="font-mono text-[#F4F6F9]">[1]</span> del menú <span className="font-mono text-[#D2D7E0]">.bat</span> o{' '}
            <code className="font-mono text-[12px] text-emerald-400">
              pip install --upgrade playwright pillow
            </code>
            ).
          </li>
          <li>
            En el <strong className="text-[#F4F6F9]">Paso 2</strong>, usa <strong className="text-[#F4F6F9]">Recortar tanda</strong> (<span className="font-mono text-[#D2D7E0]">Del # al #</span> o <strong className="text-[#F4F6F9]">Solo sin fotos</strong>) para conservar sus números originales.
          </li>
          <li>
            Ejecuta el script Todo-en-Uno con{' '}
            <code className="font-mono text-[12px] text-[#33C6F4]">--solo-sin-fotos</code> (o usa el método clásico Paso 3 + Paso 4 con <code className="font-mono text-[12px] text-[#33C6F4]">--reemplazar-fotos</code>).
          </li>
          <li>
            Abre <span className="font-mono text-[#F4F6F9]">revisar_fotos.html</span> y confirma visualmente que las carpetas recuperadas ya tienen fotos HD.
          </li>
          <li>
            Borra manualmente en Facebook Marketplace los anuncios que salieron con 1 sola foto. Luego abre <span className="font-mono text-[#D2D7E0]">publicados_fb.json</span> en el limpiador del <strong className="text-[#F4F6F9]">Paso 5</strong>, pulsa <strong className="text-[#F4F6F9]">Marcar incompletos</strong> y guarda el JSON limpio.
          </li>
          <li>
            Vuelve a correr <strong className="text-[#F4F6F9]">paso5_publicar_fb.py (v2.19)</strong>: saltará carpetas sin fotos, convertirá en calidad 95 y verificará cuántas fotos quedaron cargadas.
          </li>
        </ol>
      </section>

      {/* Android App TwoStock Guide */}
      <section className="bg-[#16181D] border border-[#33C6F4]/35 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#111215] border border-[#282C35] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5 text-[#33C6F4]" />
            </div>
            <div>
              <h2 className="font-display text-[17px] font-semibold text-[#F4F6F9]">
                Guía de la app Android TwoStock (Auto-Respuestas)
              </h2>
              <p className="text-[13px] text-[#98A1B0] mt-0.5">
                Cómo sacarle el máximo provecho desde tu teléfono en Messenger y WhatsApp sin responder chats personales.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('auto_respuestas')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium text-[#33C6F4] bg-[#111215] border border-[#2C313C] hover:border-[#33C6F4] shrink-0 self-start sm:self-center"
          >
            <span>Abrir Auto-Respuestas</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {androidGuideCards.map((card) => (
            <div
              key={card.title}
              className="bg-[#111215] border border-[#282C35] rounded-lg p-3.5 space-y-1"
            >
              <div className="text-[13px] font-semibold text-[#F4F6F9]">{card.title}</div>
              <p className="text-[12.5px] text-[#98A1B0] leading-relaxed">{card.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Troubleshooting */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 text-amber-400" />
            <h2 className="font-display text-[17px] font-semibold text-[#F4F6F9]">
              Si algo falla mañana, revisa esto
            </h2>
          </div>
          {qNorm && (
            <span className="font-mono text-[11.5px] text-[#8E97A6]">
              {filteredFaqs.length} resultados
            </span>
          )}
        </div>

        <div className="divide-y divide-[#232730]">
          {filteredFaqs.length === 0 ? (
            <div className="py-4 text-[13px] text-[#98A1B0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span>No encontramos «{searchQuery}» en las preguntas frecuentes.</span>
              <button
                type="button"
                onClick={() => onAskAgent(`Necesito ayuda con esto en TwoStock: ${searchQuery}`, 'guia')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold text-[#0B0D11] brand-gradient-bg self-start sm:self-center"
              >
                <Bot className="w-3.5 h-3.5" />
                <span>Preguntar al Agente IA</span>
              </button>
            </div>
          ) : (
            filteredFaqs.map((item) => (
              <div key={item.q} className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold text-[#F4F6F9]">{item.q}</div>
                  <p className="text-[13px] text-[#98A1B0] mt-1 leading-relaxed">{item.a}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onAskAgent(`Tengo este problema: ${item.q}. Guíame paso a paso para resolverlo rápido.`, 'guia')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-medium text-[#33C6F4] bg-[#111215] border border-[#2C313C] hover:border-[#33C6F4] shrink-0 self-start"
                >
                  <Bot className="w-3 h-3" />
                  <span>Guíame</span>
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Bottom CTA */}
      <div className="bg-[#171C24] border border-[#33C6F4]/35 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="font-display text-[16px] font-semibold text-[#F4F6F9]">
            ¿Listo para trabajar una tanda hoy?
          </div>
          <p className="text-[12.5px] text-[#98A1B0] mt-0.5">
            Entra al Paso 1 para subir un PDF o ve a Ajustes si quieres guardar un respaldo completo.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('ajustes')}
            className="px-4 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
          >
            Ajustes y respaldo
          </button>
          <button
            type="button"
            onClick={() => onOpenWizardStep(1)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
          >
            <span>Empezar Paso 1</span>
            <ArrowRight className="w-4 h-4 stroke-[2.3]" />
          </button>
        </div>
      </div>
    </div>
  );
};
