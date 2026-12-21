import React, { useState } from 'react';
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
} from 'lucide-react';
import type { NavSection } from '../types/catalog';
import { useCatalog } from '../context/CatalogContext';
import { downloadTextFile } from '../utils/catalogUtils';

interface GuiaViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenWizardStep: (step: number) => void;
}

const GUIDE_TEXT_EXPORT = `TWOSTOCK — GUÍA RÁPIDA (DE PDF A FACEBOOK MARKETPLACE)
======================================================

PREPARACIÓN DE TU COMPUTADORA (SOLO LA PRIMERA VEZ)
---------------------------------------------------
1. Instala Python 3 desde https://www.python.org/downloads/
   (En Windows, marca la casilla "Add Python to PATH" antes de dar clic en Install).
2. Abre la consola (Windows: tecla Windows + R, escribe cmd y Enter).
3. Copia y pega esta línea y pulsa Enter:
   pip install playwright pillow && playwright install chromium

LOS 5 PASOS CADA VEZ QUE TE LLEGUE UN PDF NUEVO
-----------------------------------------------
PASO 1 — CARGAR EL PDF
- En TwoStock, da clic en "Paso a paso" (arriba o en el menú izquierdo).
- Da clic en "Seleccionar PDF" y elige la lista del proveedor (o usa la lista ya guardada).

PASO 2 — ELEGIR MARCA Y GANANCIA
- Elige la marca que quieres publicar hoy (ejemplo: WABCO). Recomendación: empieza con una marca pequeña.
- Revisa el "Factor de venta" (ejemplo: 1.6 multiplica el costo por 1.6 = +60% de ganancia).
- Da clic en "Siguiente paso".

PASO 3 — SACAR LAS FOTOS DE MERCADO LIBRE
- En el cuadro "3A. Ejecutar script JS", da clic en "Copiar script JS".
- Abre mercadolibre.com.ve en Chrome/Edge.
- Pulsa F12, da clic en la pestaña "Console" (o "Consola").
- Si Chrome pide confirmación para pegar, escribe: allow pasting (y pulsa Enter).
- Pega el script (Ctrl + V) y pulsa Enter. Espera sin cerrar la pestaña.
- Al terminar se descargará automáticamente un archivo llamado paso3_catalogo_WABCO.json (o la marca elegida).
- Regresa a TwoStock y en "3B. Subir JSON descargado" da clic en "Subir paso3_catalogo_WABCO.json".
- Da clic en "Siguiente paso".

PASO 4 — CREAR LAS CARPETAS CON FOTOS, TÍTULO Y PRECIO 1
- Da clic en "Descargar paso4_organizar_wabco.py".
- Pon paso4_organizar_wabco.py y paso3_catalogo_WABCO.json en la MISMA carpeta (ejemplo: Escritorio/TwoStock/).
- Abre la consola dentro de esa carpeta (en Windows: escribe cmd en la barra de arriba de la carpeta y pulsa Enter).
- Ejecuta:
  python paso4_organizar_wabco.py paso3_catalogo_WABCO.json
- Listo: verás creada la carpeta "publicaciones por publicar/WABCO/" con una subcarpeta por repuesto, sus 3 fotos, info.txt y datos.json.
- Da clic en "Siguiente paso" en TwoStock.

PASO 5 — PUBLICAR EN FACEBOOK MARKETPLACE
- Elige Modo: "Revisar antes de publicar" (RECOMENDADO para evitar bloqueos de Facebook).
- Elige Precio en FB: "Precio 1 Venta ($)" (o Costo si prefieres).
- Deja "Límite por tanda" en 10 y la pausa entre 25 y 55 segundos.
- Da clic en "Descargar paso5_publicar_fb_wabco.py" y guárdalo DENTRO de la carpeta "publicaciones por publicar/".
- En la consola, prueba primero sin abrir el navegador:
  python paso5_publicar_fb_wabco.py --dry-run
- Cuando confirmes que la lista se ve bien, ejecuta:
  python paso5_publicar_fb_wabco.py
- La PRIMERA vez se abrirá Chrome pidiéndote iniciar sesión en Facebook: entra normal y vuelve a la consola para pulsar Enter.
- El programa subirá las fotos, título, precio, categoría, estado y descripción de cada repuesto.
- Revisa el anuncio en pantalla, pulsa "Publicar" en Facebook, vuelve a la consola y pulsa Enter para pasar al siguiente.
- El progreso se guarda en publicados_fb.json para no repetir anuncios. Si quieres parar, pulsa Ctrl + C.

SOLUCIÓN DE PROBLEMAS RÁPIDA
----------------------------
- "'python' no se reconoce": prueba escribiendo "py" en lugar de "python" (ejemplo: py paso4_organizar_wabco.py paso3_catalogo_WABCO.json).
- "No se encontró el JSON": asegúrate de que el .py y paso3_catalogo_*.json estén dentro de la misma carpeta.
- Facebook no carga los campos: selecciona el campo manualmente y continúa; el resto queda guardado en publicados_fb.json.
- Página en blanco en el navegador: pulsa Ctrl + Shift + R para recargar sin caché.
`;

export const GuiaView: React.FC<GuiaViewProps> = ({ onNavigate, onOpenWizardStep }) => {
  const { settings, notify } = useCatalog();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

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

  const steps = [
    {
      num: 1,
      icon: FileUp,
      title: 'Cargar el PDF del proveedor',
      where: 'Menú izquierdo → «Paso a paso» → botón «Seleccionar PDF».',
      what: [
        'Arrastra o selecciona la lista de precios en formato .pdf que te envió el proveedor.',
        'Espera unos segundos mientras se leen todas las páginas automáticamente.',
        'Si ya habías cargado la lista antes, solo da clic en «Usar esta lista».',
      ],
      result: 'Todos los repuestos, marcas, precios y stock quedan guardados en TwoStock.',
      tip: 'Si llega una lista nueva la próxima semana, puedes usar «Comparador» para ver qué subió, bajó o es nuevo.',
    },
    {
      num: 2,
      icon: CheckCircle2,
      title: 'Elegir la marca y tu ganancia',
      where: 'Dentro de «Paso a paso», pantalla «Paso 2 · Elige la marca y confirma la fórmula».',
      what: [
        'En «Marca a procesar», elige la marca con la que vas a trabajar hoy (ejemplo: WABCO).',
        'En «Factor de venta», revisa el multiplicador (ejemplo: 1.60 significa costo × 1.60 = +60% de ganancia).',
        'Mira la tabla de abajo para verificar que el precio de venta se vea correcto.',
        'Da clic en «Siguiente paso».',
      ],
      result: 'La marca y el precio de venta quedan configurados automáticamente para los pasos 3, 4 y 5.',
      tip: 'Si es tu primera prueba, empieza con una marca corta como WABCO (13 repuestos) o DCN PARTS (2 repuestos).',
    },
    {
      num: 3,
      icon: FileCode2,
      title: 'Sacar las fotos de Mercado Libre',
      where: 'Pantalla «Paso 3 · Extrae las fotos de Mercado Libre».',
      what: [
        'En «3A. Ejecutar script JS», da clic en «Copiar script JS».',
        'Abre mercadolibre.com.ve en Chrome o Edge (con tu sesión normal).',
        'Pulsa la tecla F12 y da clic en la pestaña «Consola» (o «Console»).',
        'Si Chrome te bloquea al pegar, escribe: allow pasting y pulsa Enter.',
        'Pega el código (Ctrl + V) y pulsa Enter. Espera sin cerrar la pestaña.',
        'Cuando termine, se descargará un archivo llamado paso3_catalogo_MARCA.json.',
        'Vuelve a TwoStock, da clic en «Subir paso3_catalogo_MARCA.json» (cuadro 3B) y luego en «Siguiente paso».',
      ],
      result: 'Tienes un archivo JSON con las 3 fotos HD de cada repuesto y sus precios.',
      tip: 'Si no quieres ejecutar el script ahora, usa el botón «Probar WABCO» para ver el flujo funcionando con datos reales.',
    },
    {
      num: 4,
      icon: FolderOpen,
      title: 'Crear las carpetas ordenadas con Python',
      where: 'Pantalla «Paso 4 · Ordena las carpetas y fotos con Python».',
      what: [
        'Da clic en «Descargar paso4_organizar_marca.py».',
        'Crea una carpeta en tu PC (por ejemplo: Escritorio/TwoStock) y mete ahí DOS archivos juntos: paso4_organizar_marca.py y el paso3_catalogo_MARCA.json que se descargó en el Paso 3.',
        'Abre esa carpeta en el Explorador de Windows, da clic en la barra de dirección arriba, escribe cmd y pulsa Enter.',
        'Pega el comando verde que aparece en el Paso 4 (ejemplo: python paso4_organizar_wabco.py paso3_catalogo_WABCO.json) y pulsa Enter.',
        'Espera a que termine de bajar las fotos.',
      ],
      result: `Se crea la carpeta «${settings.carpetaDestinoNombre}/MARCA/» con una subcarpeta ordenada por repuesto, sus fotos, info.txt y datos.json.`,
      tip: 'No necesitas instalar ninguna librería para este paso: funciona solo con Python 3.',
    },
    {
      num: 5,
      icon: Store,
      title: 'Publicar en Facebook Marketplace',
      where: 'Pantalla «Paso 5 · Automatiza Facebook Marketplace».',
      what: [
        'Deja el modo en «Revisar antes de publicar» (recomendado para cuidar tu cuenta).',
        'Elige si quieres mostrar «Precio 1 Venta ($)» o «Precio 1 Costo ($)».',
        'Deja «Límite por tanda» en 10 y las pausas entre 25 y 55 segundos.',
        `Da clic en «Descargar paso5_publicar_fb_marca.py» y guárdalo DENTRO de la carpeta «${settings.carpetaDestinoNombre}/».`,
        'Abre la consola dentro de esa carpeta y corre primero el comando de simulación: python paso5_publicar_fb_marca.py --dry-run (no abre Chrome, solo revisa que todo esté en orden).',
        'Luego corre: python paso5_publicar_fb_marca.py. La primera vez se abrirá Chrome para que inicies sesión en Facebook: entra normal y vuelve a la consola para pulsar Enter.',
        'Por cada repuesto, el bot carga las fotos, título, precio, categoría, estado y descripción. Revisa, pulsa «Publicar» en Facebook, vuelve a la consola y pulsa Enter para el siguiente.',
      ],
      result: 'Tus anuncios quedan publicados y registrados en publicados_fb.json para no duplicar ninguno.',
      tip: 'Puedes parar cuando quieras con Ctrl + C. Mañana al volver a ejecutarlo continuará exactamente donde se quedó.',
    },
  ];

  const faqs = [
    {
      q: 'En Windows me dice «python no se reconoce como un comando»',
      a: 'Escribe py en vez de python. Ejemplo: py paso4_organizar_wabco.py paso3_catalogo_WABCO.json. Si tampoco funciona, instala Python 3 desde python.org marcando la casilla «Add Python to PATH».',
    },
    {
      q: 'Me dice que no encuentra el archivo paso3_catalogo_*.json o la carpeta',
      a: `Para el Paso 4, pon paso4_organizar_*.py y paso3_catalogo_*.json en la misma carpeta. Para el Paso 5, pon paso5_publicar_fb_*.py DENTRO de la carpeta «${settings.carpetaDestinoNombre}/» y abre la consola ahí mismo.`,
    },
    {
      q: '¿Tengo que poner mi contraseña de Facebook en el código?',
      a: 'No, nunca. La primera vez se abre una ventana normal de Chrome, tú inicias sesión una sola vez y esa sesión queda guardada en tu PC dentro de la carpeta perfil_fb_twostock.',
    },
    {
      q: '¿Cómo publico solo 5 productos hoy y sigo mañana?',
      a: 'En el Paso 5 pon «Límite por tanda» en 5. Cuando vuelvas a correrlo mañana, se saltará automáticamente los 5 que ya están en publicados_fb.json.',
    },
    {
      q: 'Veo la página en blanco o cambios viejos',
      a: 'Pulsa Ctrl + Shift + R en Windows (o Cmd + Shift + R en Mac) para recargar sin caché del navegador.',
    },
    {
      q: '¿Dónde cambio mi ganancia o el texto final de los anuncios?',
      a: 'En el menú izquierdo, entra a «Ajustes». Ahí cambias el Factor de venta, la carpeta destino y la nota final que sale en Facebook y Mercado Libre.',
    },
  ];

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-[12px] font-mono text-[#33C6F4] mb-1">
            <BookOpen className="w-4 h-4" />
            <span>MANUAL RÁPIDO</span>
          </div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F4F6F9] leading-tight">
            Guía fácil: qué hacer y dónde dar clic
          </h1>
          <p className="text-[13.5px] text-[#98A1B0] mt-1">
            Ten esta página abierta la primera vez. También puedes descargarla en texto para guardarla en tu escritorio.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void copy(GUIDE_TEXT_EXPORT, 'all-guide', 'Guía completa copiada')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
          >
            {copiedKey === 'all-guide' ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#33C6F4]" />
            )}
            <span>Copiar guía</span>
          </button>
          <button
            type="button"
            onClick={() => {
              downloadTextFile('00_GUIA_TWOSTOCK.txt', GUIDE_TEXT_EXPORT, 'text/plain;charset=utf-8');
              notify('Descargado 00_GUIA_TWOSTOCK.txt', 'success');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
          >
            <Download className="w-3.5 h-3.5 stroke-[2.3]" />
            <span>Descargar .txt</span>
          </button>
        </div>
      </div>

      {/* One-time PC Setup */}
      <section className="bg-[#16181D] border border-[#33C6F4]/35 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#111215] border border-[#282C35] flex items-center justify-center shrink-0">
            <Laptop className="w-5 h-5 text-[#33C6F4]" />
          </div>
          <div>
            <h2 className="font-display text-[17px] font-semibold text-[#F4F6F9]">
              Antes de empezar (solo se hace UNA vez en tu PC)
            </h2>
            <p className="text-[13px] text-[#98A1B0] mt-0.5">
              Los pasos 1, 2 y 3 funcionan aquí en el navegador. Para los pasos 4 y 5 necesitas Python 3 en tu computadora.
            </p>
          </div>
        </div>

        <ol className="text-[13px] text-[#D2D7E0] space-y-2 list-decimal list-inside">
          <li>
            Instala <strong className="text-[#F4F6F9]">Python 3</strong> desde{' '}
            <span className="font-mono text-[#33C6F4]">python.org/downloads</span> (en Windows marca{' '}
            <strong className="text-[#F4F6F9]">«Add Python to PATH»</strong>).
          </li>
          <li>
            Abre una consola: en Windows pulsa <span className="font-mono bg-[#111215] px-1.5 py-0.5 rounded border border-[#282C35]">Win + R</span>, escribe <span className="font-mono text-[#F4F6F9]">cmd</span> y pulsa Enter.
          </li>
          <li>
            Pega este comando para preparar el bot de Facebook (Paso 5) y pulsa Enter:
          </li>
        </ol>

        <div className="flex items-center justify-between gap-2 bg-[#111215] border border-[#2C313C] rounded-lg px-3.5 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Terminal className="w-4 h-4 text-[#33C6F4] shrink-0" />
            <code className="font-mono text-[12.5px] text-emerald-400 break-all">
              pip install playwright pillow &amp;&amp; playwright install chromium
            </code>
          </div>
          <button
            type="button"
            onClick={() =>
              void copy(
                'pip install playwright pillow && playwright install chromium',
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

      {/* Troubleshooting */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 text-amber-400" />
          <h2 className="font-display text-[17px] font-semibold text-[#F4F6F9]">
            Si algo falla mañana, revisa esto
          </h2>
        </div>

        <div className="divide-y divide-[#232730]">
          {faqs.map((item) => (
            <div key={item.q} className="py-3 first:pt-0 last:pb-0">
              <div className="text-[13.5px] font-semibold text-[#F4F6F9]">{item.q}</div>
              <p className="text-[13px] text-[#98A1B0] mt-1 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Bottom CTA */}
      <div className="bg-[#171C24] border border-[#33C6F4]/35 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="font-display text-[16px] font-semibold text-[#F4F6F9]">
            ¿Listo para hacer tu primera tanda?
          </div>
          <p className="text-[12.5px] text-[#98A1B0] mt-0.5">
            También puedes ir directo a «Ajustes» para editar tu ganancia o texto final.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('ajustes')}
            className="px-4 py-2 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E]"
          >
            Abrir Ajustes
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
