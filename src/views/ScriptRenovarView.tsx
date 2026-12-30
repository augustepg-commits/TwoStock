import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, ExternalLink, RefreshCw, RotateCcw, Terminal } from 'lucide-react';
import { useCatalog } from '../context/CatalogContext';
import { downloadTextFile } from '../utils/catalogUtils';

const RENEW_SCRIPT_FILENAME = 'renovar_marketplace_chrome.js';
const STORAGE_KEY = 'twostock_renew_script_v1';
const FB_RENEW_URL = 'https://www.facebook.com/marketplace/selling/renew_listings/?is_routable_dialog=true';

export const RENEW_CHROME_SCRIPT = `(async () => {
  const TARGET_PATH = "/marketplace/selling/renew_listings/";
  const RENEWS_PER_CYCLE = 20;
  const MAX_EMPTY_CYCLES = 2;
  const MAX_TOTAL_CYCLES = 200;

  // Ritmo ágil: baja de aquí solo si empieza a saltarse botones o a decir que no hay
  const PRE_CLICK_MIN = 60;
  const PRE_CLICK_MAX = 130;
  const POST_RENEW_MIN = 160;
  const POST_RENEW_MAX = 310;
  const BETWEEN_CYCLES_MIN = 450;
  const BETWEEN_CYCLES_MAX = 850;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const jitter = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

  const isVisible = (el) => {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      style.visibility !== "hidden" &&
      style.display !== "none" &&
      parseFloat(style.opacity || "1") > 0
    );
  };

  const getActiveDialog = () => {
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(isVisible);
    return dialogs.length ? dialogs[dialogs.length - 1] : null;
  };

  const getScrollContainer = (scope) => {
    if (!scope || scope === document) {
      return document.scrollingElement || document.documentElement;
    }
    const candidates = [scope, ...scope.querySelectorAll("div")];
    return (
      candidates.find((el) => {
        const s = getComputedStyle(el);
        const canScrollY =
          (s.overflowY === "auto" || s.overflowY === "scroll") &&
          el.scrollHeight > el.clientHeight + 20;
        return canScrollY && isVisible(el);
      }) || scope
    );
  };

  const findRenewCandidate = (scope = document) => {
    const tagged = [...scope.querySelectorAll('button, [role="button"], a[href]')].filter(
      (el) => isVisible(el) && !el.disabled && el.getAttribute("aria-disabled") !== "true"
    );

    const exactTagged = tagged.find((el) => {
      const label = (el.innerText || el.textContent || "").trim().toLowerCase();
      return label === "renovar" || label === "renew";
    });
    if (exactTagged) return exactTagged;

    const loose = [...scope.querySelectorAll("div, span")].filter((el) => {
      if (!isVisible(el) || el.children.length > 2) return false;
      const label = (el.innerText || el.textContent || "").trim().toLowerCase();
      return label === "renovar" || label === "renew";
    });
    if (loose.length) {
      const target = loose[0];
      return target.closest('button, [role="button"]') || target;
    }

    return null;
  };

  const findActionButton = (texts, scope = document) => {
    const candidates = [...scope.querySelectorAll('button, [role="button"]')].filter(
      (el) => isVisible(el) && !el.disabled && el.getAttribute("aria-disabled") !== "true"
    );
    return candidates.find((el) => {
      const label = (el.innerText || el.textContent || "").trim().toLowerCase();
      return texts.includes(label);
    });
  };

  const findRenewWithScroll = async (scope, maxScrollSteps = 6) => {
    const scroller = getScrollContainer(scope);
    for (let step = 0; step <= maxScrollSteps; step++) {
      const btn = findRenewCandidate(scope);
      if (btn) return btn;

      if (scroller === document.scrollingElement || scroller === document.documentElement) {
        window.scrollBy({ top: 450, behavior: "instant" });
      } else {
        scroller.scrollTop += 450;
      }
      await sleep(130);
    }
    return null;
  };

  const openRenewModal = async () => {
    const link = [...document.querySelectorAll("a[href]")].find(
      (a) => a.href.includes(TARGET_PATH) && isVisible(a)
    );
    if (link) {
      link.click();
      return true;
    }

    if (!location.pathname.includes("renew_listings")) {
      location.href = \`https://www.facebook.com\${TARGET_PATH}?is_routable_dialog=true\`;
      return false;
    }
    return true;
  };

  let cycle = 0;
  let totalRenewed = 0;
  let emptyCycles = 0;

  while (cycle < MAX_TOTAL_CYCLES) {
    cycle++;
    console.log(\`\\n[Auto-Renew Fast+] === Ciclo \${cycle} (Acumulado: \${totalRenewed}) ===\`);

    const opened = await openRenewModal();
    if (!opened) {
      console.log("[Auto-Renew Fast+] Navegando a renew_listings; vuelve a correr el script al cargar.");
      return;
    }

    let dialog = null;
    for (let i = 0; i < 25; i++) {
      await sleep(110);
      dialog = getActiveDialog();
      if (dialog) break;
    }
    const scope = dialog || document;
    await sleep(jitter(120, 220));

    const firstRenew = await findRenewWithScroll(scope, 4);
    if (!firstRenew) {
      const doneBtn = findActionButton(["listo", "done", "aceptar"], scope);
      if (doneBtn) doneBtn.click();
      console.log("[Auto-Renew Fast+] No se detectaron botones 'Renovar' visibles en este pase.");
    } else {
      let renewedInCycle = 0;
      for (let i = 1; i <= RENEWS_PER_CYCLE; i++) {
        const renewBtn = await findRenewWithScroll(scope, 3);
        if (!renewBtn) {
          console.log(\`[Auto-Renew Fast+] No aparecieron más 'Renovar' en este lote (\${renewedInCycle}).\`);
          break;
        }

        renewBtn.scrollIntoView({ behavior: "instant", block: "center" });
        await sleep(jitter(PRE_CLICK_MIN, PRE_CLICK_MAX));
        renewBtn.click();
        renewedInCycle++;
        totalRenewed++;
        console.log(\`[Auto-Renew Fast+] Ciclo \${cycle} -> Renovar #\${renewedInCycle} (Total: \${totalRenewed})\`);

        await sleep(jitter(POST_RENEW_MIN, POST_RENEW_MAX));
      }

      const doneBtn = findActionButton(["listo", "done", "aceptar"], scope);
      if (doneBtn) {
        await sleep(jitter(90, 170));
        doneBtn.click();
        console.log("[Auto-Renew Fast+] Pulsado 'Listo'.");
      } else {
        console.warn("[Auto-Renew Fast+] No se encontró 'Listo'; deteniendo por seguridad.");
        break;
      }

      if (renewedInCycle === 0) {
        emptyCycles++;
      } else {
        emptyCycles = 0;
      }
    }

    if (!firstRenew) {
      emptyCycles++;
    }

    if (emptyCycles >= MAX_EMPTY_CYCLES) {
      console.log("[Auto-Renew Fast+] Terminado tras ciclos sin botones 'Renovar' detectados.");
      break;
    }

    await sleep(jitter(BETWEEN_CYCLES_MIN, BETWEEN_CYCLES_MAX));
  }

  console.log(\`[Auto-Renew Fast+] Fin. Ciclos: \${cycle} | Total renovadas: \${totalRenewed}\`);
})();`;

const STEPS = [
  {
    n: '1',
    title: 'Abre Renovar publicaciones',
    desc: 'Entra a Facebook Marketplace en la sección de publicaciones para renovar.',
  },
  {
    n: '2',
    title: 'Abre la consola de Chrome',
    desc: 'Pulsa F12 (o Ctrl + Shift + J) y haz clic en la pestaña Console.',
  },
  {
    n: '3',
    title: 'Pega y pulsa Enter',
    desc: 'Si Chrome bloquea el pegado, escribe allow pasting y vuelve a pegarlo.',
  },
];

function loadSavedScript(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved !== null ? saved : RENEW_CHROME_SCRIPT;
  } catch {
    return RENEW_CHROME_SCRIPT;
  }
}

export const ScriptRenovarView: React.FC = () => {
  const { notify } = useCatalog();
  const [scriptText, setScriptText] = useState<string>(() => loadSavedScript());
  const [copied, setCopied] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const isModified = scriptText !== RENEW_CHROME_SCRIPT;

  useEffect(() => {
    try {
      if (scriptText === RENEW_CHROME_SCRIPT) {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, scriptText);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [scriptText]);

  const handleCopy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(scriptText);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = scriptText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }

    if (ok) {
      setCopied(true);
      notify('Script De Renovar copiado al portapapeles', 'success');
      setTimeout(() => setCopied(false), 2000);
    } else {
      notify('No se pudo copiar automáticamente; selecciona el código y pulsa Ctrl + C', 'warning');
    }
  };

  const handleDownload = () => {
    downloadTextFile(RENEW_SCRIPT_FILENAME, scriptText, 'text/javascript;charset=utf-8');
    notify(`Descargado ${RENEW_SCRIPT_FILENAME}`, 'success');
  };

  const handleRestoreOriginal = () => {
    setScriptText(RENEW_CHROME_SCRIPT);
    setConfirmReset(false);
    notify('Script original restaurado', 'info');
  };

  const lineCount = scriptText.split('\n').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-[12px] font-medium text-[#33C6F4]">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Consola de Chrome · Facebook Marketplace</span>
          </div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F4F6F9]">
            Script De Renovar
          </h1>
          <p className="text-[13.5px] text-[#9BA5B5] max-w-2xl">
            Renueva tus publicaciones de Marketplace en ciclos de 20. Puedes editar el código directamente y tus cambios se guardan en este navegador.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-[13.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            {copied ? <Check className="w-4 h-4 stroke-[2.5]" /> : <Copy className="w-4 h-4 stroke-[2.3]" />}
            <span>{copied ? '¡Copiado!' : 'Copiar script'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:bg-[#22262E] transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#33C6F4]" />
            <span>Descargar .js</span>
          </button>
          <a
            href={FB_RENEW_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4] transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-4 h-4 text-[#9BA5B5]" />
            <span>Abrir renovar en FB</span>
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 border border-[#282C35] rounded-xl bg-[#16181D] divide-y md:divide-y-0 md:divide-x divide-[#282C35]">
        {STEPS.map((s) => (
          <div key={s.n} className="p-4 flex items-start gap-3">
            <span className="font-mono text-[12px] font-semibold text-[#33C6F4] tabular-nums w-6 h-6 rounded-md bg-[#111215] border border-[#282C35] flex items-center justify-center shrink-0 mt-0.5">
              {s.n}
            </span>
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold text-[#F4F6F9]">{s.title}</div>
              <p className="text-[12.5px] text-[#9BA5B5] mt-0.5 leading-relaxed">{s.desc}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-[#16181D] border border-[#282C35] rounded-xl overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-[#282C35] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Terminal className="w-4 h-4 text-[#33C6F4] shrink-0" />
            <span className="font-mono text-[12.5px] text-[#E2E8F0] truncate">
              {RENEW_SCRIPT_FILENAME}
            </span>
            <span className="text-[11.5px] text-[#7F899B] whitespace-nowrap hidden sm:inline tabular-nums">
              · {lineCount} líneas
            </span>
            <span
              className={`text-[11.5px] whitespace-nowrap ${
                isModified ? 'text-amber-300' : 'text-emerald-400'
              }`}
            >
              · {isModified ? 'Editado (guardado)' : 'Original'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isModified && !confirmReset && (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium text-[#D2D7E0] bg-[#1B1E24] border border-[#2C313C] hover:border-amber-400/60 hover:text-amber-300 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar original</span>
              </button>
            )}
            {isModified && confirmReset && (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRestoreOriginal}
                  className="px-2.5 py-1.5 rounded-lg text-[12px] font-semibold bg-amber-500 text-[#0B0D11] hover:opacity-90 transition-opacity whitespace-nowrap"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-[#9BA5B5] bg-[#1B1E24] border border-[#2C313C] hover:text-[#F4F6F9] whitespace-nowrap"
                >
                  Cancelar
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium text-[#E2E8F0] bg-[#1B1E24] border border-[#2C313C] hover:border-[#33C6F4] transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#33C6F4]" />
              )}
              <span>{copied ? 'Copiado' : 'Copiar'}</span>
            </button>
          </div>
        </div>

        <textarea
          value={scriptText}
          onChange={(e) => {
            setScriptText(e.target.value);
            if (confirmReset) setConfirmReset(false);
          }}
          spellCheck={false}
          aria-label="Código editable del Script De Renovar"
          className="w-full min-h-[540px] max-h-[70vh] p-4 text-[12px] font-mono text-[#C8D0DC] leading-relaxed bg-[#111215] resize-y focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#33C6F4]/70"
        />
      </div>
    </div>
  );
};
