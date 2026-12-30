import type {
  AppSettings,
  CatalogItem,
  CatalogSnapshot,
  DiffEntry,
  DiffStatus,
  DiffSummary,
  EnrichedCatalogItem,
  EnrichedCatalogJson,
  ExportPhotoEntry,
  PublishQueueEntry,
} from '../types/catalog';
import { CLOSING_PHOTO_BASE64, CLOSING_PHOTO_FILENAME } from '../data/closingPhotoData';

export function round2(n: number): number {
  return Number((n + Number.EPSILON).toFixed(2));
}

export function calcSalePrice(cost: number, factor: number): number {
  if (!Number.isFinite(cost) || !Number.isFinite(factor)) return 0;
  return Number((cost * factor).toFixed(2));
}

export function padId(index1Based: number): string {
  return String(index1Based).padStart(3, '0');
}

function normalizeToken(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Generates the exact folder name format expected by the user's JS script:
 * e.g. "001 - WABCO_SERVO_EMBRAGUE_DE_70MM"
 */
export function buildCarpetaUnificada(id: string, marca: string, item: string): string {
  const m = normalizeToken(marca || 'SIN_MARCA');
  const t = normalizeToken(item || 'SIN_TITULO');
  return `${id} - ${m}_${t}`;
}

export function formatMoney(value: number, symbol = '$'): string {
  const formatted = Number.isFinite(value)
    ? value.toLocaleString('es-VE', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    : '0,00';
  return symbol === '$' ? `$${formatted}` : `${formatted} ${symbol}`;
}

export function formatMoneyDot(value: number, prefix = '$'): string {
  const formatted = Number.isFinite(value) ? value.toFixed(2) : '0.00';
  return prefix ? `${prefix}${formatted}` : formatted;
}

export function formatDateTimeEs(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatSignedDelta(diff: number, symbol = '$'): string {
  if (Math.abs(diff) < 0.005) return symbol === '$' ? '$0,00' : `0,00 ${symbol}`;
  const sign = diff > 0 ? '+' : '-';
  const abs = Math.abs(diff).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return symbol === '$' ? `${sign}$${abs}` : `${sign}${abs} ${symbol}`;
}

export function formatPct(pct: number): string {
  if (!Number.isFinite(pct) || Math.abs(pct) < 0.05) return '0%';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

function itemMatchKey(item: CatalogItem): string {
  const code = item.codigo.trim().toUpperCase();
  if (code) return code;
  return `${normalizeToken(item.marca)}::${normalizeToken(item.item)}`;
}

function hasKnownStock(item: CatalogItem): boolean {
  const raw = (item.existencia ?? '').trim();
  return raw !== '';
}

function isOutOfStock(item: CatalogItem): boolean {
  const raw = (item.existencia ?? '').trim().toUpperCase();
  if (!raw) return false;
  if (raw === '0' || raw === '0.0' || raw === '0,0' || raw === 'AGOTADO' || raw === 'SIN STOCK' || raw === 'NO') {
    return true;
  }
  return item.existenciaNum <= 0;
}

export function compareCatalogs(base: CatalogSnapshot, next: CatalogSnapshot): DiffSummary {
  const baseMap = new Map<string, CatalogItem>();
  for (const item of base.items) {
    baseMap.set(itemMatchKey(item), item);
  }

  const nextMap = new Map<string, CatalogItem>();
  for (const item of next.items) {
    nextMap.set(itemMatchKey(item), item);
  }

  const entries: DiffEntry[] = [];
  let nuevos = 0;
  let reingresos = 0;
  let subieron = 0;
  let bajaron = 0;
  let cambioMixto = 0;
  let cambioStock = 0;
  let agotados = 0;
  let eliminados = 0;
  let sinCambios = 0;

  for (const [key, nItem] of nextMap.entries()) {
    const bItem = baseMap.get(key);
    if (!bItem) {
      nuevos++;
      entries.push({
        key,
        codigo: nItem.codigo,
        marca: nItem.marca,
        subcategoria: nItem.subcategoria,
        item: nItem.item,
        status: 'nuevo',
        next: nItem,
        diffP1: 0,
        pctP1: 0,
        diffP2: 0,
        pctP2: 0,
        stockChanged: false,
      });
      continue;
    }

    const diffP1 = round2(nItem.precio_1_dolares - bItem.precio_1_dolares);
    const diffP2 = round2(nItem.precio_2_bolivares - bItem.precio_2_bolivares);
    const pctP1 = bItem.precio_1_dolares > 0 ? (diffP1 / bItem.precio_1_dolares) * 100 : 0;
    const pctP2 = bItem.precio_2_bolivares > 0 ? (diffP2 / bItem.precio_2_bolivares) * 100 : 0;
    const p1Changed = Math.abs(diffP1) >= 0.005;
    const p2Changed = Math.abs(diffP2) >= 0.005;
    const stockChanged = nItem.existencia.trim() !== bItem.existencia.trim();

    const prevKnown = hasKnownStock(bItem);
    const nextKnown = hasKnownStock(nItem);
    const prevOut = prevKnown && isOutOfStock(bItem);
    const nextOut = nextKnown && isOutOfStock(nItem);

    let status: DiffStatus = 'sin_cambios';
    if (prevKnown && nextKnown && !prevOut && nextOut) {
      status = 'agotado';
      agotados++;
    } else if (prevKnown && nextKnown && prevOut && !nextOut) {
      status = 'reingreso';
      reingresos++;
    } else if (p1Changed || p2Changed) {
      if ((diffP1 > 0 && diffP2 < 0) || (diffP1 < 0 && diffP2 > 0)) {
        status = 'cambio_mixto';
        cambioMixto++;
      } else if (diffP1 > 0 || diffP2 > 0) {
        status = 'subio';
        subieron++;
      } else {
        status = 'bajo';
        bajaron++;
      }
    } else if (stockChanged) {
      status = 'cambio_stock';
      cambioStock++;
    } else {
      sinCambios++;
    }

    entries.push({
      key,
      codigo: nItem.codigo,
      marca: nItem.marca,
      subcategoria: nItem.subcategoria,
      item: nItem.item,
      status,
      prev: bItem,
      next: nItem,
      diffP1,
      pctP1,
      diffP2,
      pctP2,
      stockChanged,
    });
  }

  for (const [key, bItem] of baseMap.entries()) {
    if (!nextMap.has(key)) {
      eliminados++;
      entries.push({
        key,
        codigo: bItem.codigo,
        marca: bItem.marca,
        subcategoria: bItem.subcategoria,
        item: bItem.item,
        status: 'eliminado',
        prev: bItem,
        diffP1: 0,
        pctP1: 0,
        diffP2: 0,
        pctP2: 0,
        stockChanged: false,
      });
    }
  }

  const order: Record<DiffStatus, number> = {
    nuevo: 0,
    reingreso: 1,
    subio: 2,
    bajo: 3,
    cambio_mixto: 4,
    cambio_stock: 5,
    agotado: 6,
    eliminado: 7,
    sin_cambios: 8,
  };

  entries.sort((a, b) => {
    const diff = order[a.status] - order[b.status];
    if (diff !== 0) return diff;
    return a.codigo.localeCompare(b.codigo);
  });

  return {
    totalBase: base.items.length,
    totalNew: next.items.length,
    nuevos,
    reingresos,
    subieron,
    bajaron,
    cambioMixto,
    cambioStock,
    agotados,
    eliminados,
    sinCambios,
    entries,
  };
}

export function buildUnavailableReportText(
  entries: DiffEntry[],
  baseFecha: string,
  nextFecha: string
): string {
  const unavailable = entries.filter((e) => e.status === 'eliminado' || e.status === 'agotado');
  const lines: string[] = [
    'TWOSTOCK — PRODUCTOS NO DISPONIBLES (QUITAR DISPONIBILIDAD)',
    `Comparación: ${baseFecha}  →  ${nextFecha}`,
    `Total a desactivar / pausar: ${unavailable.length}`,
    '============================================================',
    '',
  ];
  if (unavailable.length === 0) {
    lines.push('No hay productos eliminados ni agotados entre estas dos listas.');
    return lines.join('\n');
  }
  unavailable.forEach((e, idx) => {
    const motivo = e.status === 'agotado' ? 'Stock pasó a 0' : 'Salió de la lista nueva';
    const stockInfo =
      e.status === 'agotado' && e.prev && e.next
        ? `Stock: ${e.prev.existencia} → ${e.next.existencia}`
        : `Stock anterior: ${e.prev?.existencia ?? '—'}`;
    lines.push(
      `${String(idx + 1).padStart(3, '0')}. [${e.marca}] ${e.codigo} — ${e.item}`,
      `     Motivo: ${motivo} | ${stockInfo}`,
      ''
    );
  });
  return lines.join('\n');
}

export function buildExportJson(
  items: CatalogItem[],
  options: {
    fecha_catalogo: string;
    factor_venta: number;
    marca: string;
    photosByCodigo?: Map<string, ExportPhotoEntry[]>;
    errorsByCodigo?: Map<string, string | null>;
    ids?: string[];
  }
): EnrichedCatalogJson {
  const { fecha_catalogo, factor_venta, marca, photosByCodigo, errorsByCodigo, ids } = options;

  const catalogo: EnrichedCatalogItem[] = items.map((row, idx) => {
    const id = ids?.[idx] ? String(ids[idx]).padStart(3, '0') : padId(idx + 1);
    const codeKey = row.codigo.trim().toUpperCase();
    return {
      id,
      codigo: row.codigo,
      marca: row.marca,
      item: row.item,
      precio_1_dolares: row.precio_1_dolares,
      precio_2_bolivares: row.precio_2_bolivares,
      precio_usd_venta: calcSalePrice(row.precio_1_dolares, factor_venta),
      precio_bs_venta: calcSalePrice(row.precio_2_bolivares, factor_venta),
      carpeta_unificada: buildCarpetaUnificada(id, row.marca, row.item),
      fotos: photosByCodigo?.get(codeKey) ?? [],
      error: errorsByCodigo?.get(codeKey) ?? null,
    };
  });

  return {
    fecha_catalogo,
    generado: new Date().toISOString(),
    factor_venta,
    marca,
    catalogo,
  };
}

export function buildExportFilename(marca: string, suffix = ''): string {
  const cleanMarca = normalizeToken(marca || 'TODAS') || 'TODAS';
  const cleanSuffix = suffix ? `_${normalizeToken(suffix)}` : '';
  return `paso3_catalogo_${cleanMarca}${cleanSuffix}.json`;
}

export function downloadTextFile(filename: string, content: string, mime = 'application/json;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportItemsToCsv(items: CatalogItem[], factor: number, fechaCatalogo: string, filename: string): void {
  const header = [
    'FECHA',
    'ITEM',
    'CODIGO',
    'MARCA',
    'SUBCATEGORIA',
    'DESCRIPCION',
    'COSTO_P1_USD',
    'COSTO_P2_BS',
    'FACTOR',
    'VENTA_USD',
    'VENTA_BS',
    'EXISTENCIA',
    'CARPETA_UNIFICADA',
  ];
  const escape = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    header.join(','),
    ...items.map((row, idx) => {
      const id = padId(idx + 1);
      return [
        escape(fechaCatalogo),
        row.itemNumber,
        escape(row.codigo),
        escape(row.marca),
        escape(row.subcategoria),
        escape(row.item),
        row.precio_1_dolares.toFixed(2),
        row.precio_2_bolivares.toFixed(2),
        factor,
        calcSalePrice(row.precio_1_dolares, factor).toFixed(2),
        calcSalePrice(row.precio_2_bolivares, factor).toFixed(2),
        escape(row.existencia),
        escape(buildCarpetaUnificada(id, row.marca, row.item)),
      ].join(',');
    }),
  ];
  downloadTextFile(filename, lines.join('\n'), 'text/csv;charset=utf-8');
}

export function buildMarketplaceCopy(entry: Pick<PublishQueueEntry, 'item' | 'marca' | 'codigo' | 'precio_usd_venta' | 'precio_bs_venta' | 'carpeta_unificada'>, settings: AppSettings): string {
  const cleanMarca = (entry.marca || '').trim();
  const rawItem = (entry.item || '').trim();
  const itemNoParens = cleanMarca
    ? rawItem.replace(new RegExp(`\\s*[\\(\\[]\\s*${cleanMarca.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[\\)\\]]`, 'gi'), '').trim()
    : rawItem;
  const hasBrand = cleanMarca && itemNoParens.toUpperCase().includes(cleanMarca.toUpperCase());
  const tituloLimpio = hasBrand || !cleanMarca ? itemNoParens : `${itemNoParens} ${cleanMarca}`;
  const lines = [
    tituloLimpio,
    ...(cleanMarca ? [`Marca: ${cleanMarca}`] : []),
    `Código: ${entry.codigo}`,
  ];
  if (settings.notaPublicacion.trim()) {
    lines.push('', settings.notaPublicacion.trim());
  }
  return lines.join('\n');
}

export function buildScraperFilename(marca: string, suffix = ''): string {
  const cleanMarca = normalizeToken(marca || 'TODAS') || 'TODAS';
  const cleanSuffix = suffix ? `_${normalizeToken(suffix)}` : '';
  return `paso3_scraper_${cleanMarca}${cleanSuffix}.js`;
}

/**
 * Generates the user's exact Mercado Libre DevTools scraper script populated
 * dynamically with the selected PDF catalog items, brand, prices, formula, and date.
 */
export function buildScraperScript(
  items: CatalogItem[],
  options: {
    fecha_catalogo: string;
    factor_venta: number;
    marca: string;
    fotos_por_item?: number;
    ids?: string[];
  }
): string {
  const { fecha_catalogo, factor_venta, marca, fotos_por_item = 3, ids } = options;
  const isMultiBrand = marca === 'TODAS' || new Set(items.map((i) => i.marca)).size > 1;

  const formattedItems = items.map((row, idx) => {
    const customId = ids?.[idx];
    const base = {
      ...(customId ? { id: String(customId).padStart(3, '0') } : {}),
      ...(isMultiBrand ? { marca: row.marca } : {}),
      codigo: row.codigo,
      item: row.item,
      precio_1_dolares: row.precio_1_dolares,
      precio_2_bolivares: row.precio_2_bolivares,
      venta_dolares: calcSalePrice(row.precio_1_dolares, factor_venta),
      venta_bolivares: calcSalePrice(row.precio_2_bolivares, factor_venta),
    };
    return base;
  });

  const safeFotos = Math.max(1, Math.min(10, Math.round(fotos_por_item)));
  const itemsJson = JSON.stringify(formattedItems, null, 2);

  return `(async () => {
  const MARCA = ${JSON.stringify(marca)};
  const ITEMS = ${itemsJson};
  await runScraper(MARCA, ITEMS);

  async function runScraper(marca, lista) {
    const FOTOS_POR_ITEM = ${safeFotos};
    const FACTOR_VENTA = ${factor_venta};
    const r2 = n => Math.round(n * 100) / 100;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const slug = s => s.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "").toUpperCase();

    const ABREV = {
      EMPAC: "EMPACADURA",
      EMPAQ: "EMPACADURA",
      VALV: "VALVULA",
      MANG: "MANGUERA",
      RODAM: "RODAMIENTO",
      REPAR: "REPARACION",
      RETEN: "ESTOPERS RETENER",
      BOM: "BOMBA",
      CAM: "CAMARA",
      INYECT: "INYECTOR",
      ALTERN: "ALTERNADOR",
      FILT: "FILTRO"
    };

    const limpiarConsulta = s => {
      const base = String(s || "")
        .replace(/C\\/ESQUINA/gi, " ")
        .replace(/S\\/P/gi, " ")
        .replace(/[()\\[\\]{}]/g, " ")
        .replace(/(\\d),(\\d)/g, "$1.$2")
        .replace(/[-_/|,;:]+/g, " ")
        .replace(/\\s+/g, " ")
        .trim();
      return base
        .split(" ")
        .map(tok => {
          const clean = tok.replace(/^\\.+|\\.+$/g, "");
          return ABREV[clean.toUpperCase()] || clean;
        })
        .filter(Boolean)
        .join(" ");
    };

    function extraerCodigoOem(rawItem) {
      const tokens = String(rawItem || "").toUpperCase().replace(/[^A-Z0-9-]+/g, " ").split(/\\s+/);
      return tokens.find(t => t.length >= 5 && /[A-Z]/.test(t) && /\\d/.test(t)) || "";
    }

    function armarConsultas(itemMarca, rawItem) {
      const sinParen = String(rawItem || "").split("(")[0].trim();
      const baseLimpia = limpiarConsulta(\`\${itemMarca} \${rawItem}\`);
      const cortaLimpia = limpiarConsulta(\`\${itemMarca} \${sinParen}\`);
      const oem = extraerCodigoOem(rawItem);
      const palabras = cortaLimpia.split(" ").filter(Boolean);
      const palabrasSoloItem = limpiarConsulta(sinParen).split(" ").filter(Boolean);
      const candidatas = [
        cortaLimpia,
        oem ? \`\${limpiarConsulta(itemMarca)} \${oem}\`.trim() : "",
        baseLimpia,
        palabras.slice(0, 5).join(" "),
        palabras.slice(0, 4).join(" "),
        palabras.slice(0, 3).join(" "),
        palabrasSoloItem.slice(0, 4).join(" "),
      ];
      return [...new Set(candidatas.map(q => q.trim()).filter(q => q.length >= 4))];
    }

    async function fetchHtmlConReintento(url) {
      const esperas = [0, 2800, 6000];
      let ultimoErr = null;
      for (let k = 0; k < esperas.length; k++) {
        if (esperas[k] > 0) await sleep(esperas[k]);
        try {
          const res = await fetch(url, { credentials: "include" });
          if (res.status === 429 || res.status >= 500) {
            ultimoErr = new Error(\`HTTP \${res.status}\`);
            continue;
          }
          if (!res.ok) throw new Error(\`HTTP \${res.status}\`);
          return await res.text();
        } catch (err) {
          ultimoErr = err;
        }
      }
      throw ultimoErr || new Error("Error de red");
    }

    function elegirMejorSrcImg(img) {
      if (!img) return "";
      const srcset = img.getAttribute("data-srcset") || img.getAttribute("srcset") || "";
      if (srcset) {
        let mejorUrl = "";
        let mejorPuntaje = -1;
        for (const entrada of srcset.split(",")) {
          const partes = entrada.trim().split(/\\s+/);
          const url = partes[0] || "";
          if (!url || url.startsWith("data:")) continue;
          const desc = (partes[1] || "").toLowerCase();
          let puntaje = 1;
          if (desc.endsWith("w")) {
            puntaje = parseFloat(desc) || 1;
          } else if (desc.endsWith("x")) {
            puntaje = (parseFloat(desc) || 1) * 1000;
          }
          if (puntaje > mejorPuntaje) {
            mejorPuntaje = puntaje;
            mejorUrl = url;
          }
        }
        if (mejorUrl) return mejorUrl;
      }
      const raw = img.getAttribute("data-src") || img.getAttribute("src") || "";
      return raw && !raw.startsWith("data:") ? raw : "";
    }

    function mejorarUrlML(raw) {
      if (!raw || raw.startsWith("data:")) return "";
      if (!/mlstatic\\.com/i.test(raw)) return raw;
      return raw
        .replace(/\\/D_Q_NP_(?:2X_)?/i, "/D_NQ_NP_")
        .replace(/-[A-Z]{1,2}\\.(jpg|jpeg|webp|png)(\\?.*)?$/i, "-O.$1$2");
    }

    async function buscar(q) {
      const html = await fetchHtmlConReintento(\`https://listado.mercadolibre.com.ve/\${encodeURIComponent(q)}\`);
      const doc = new DOMParser().parseFromString(html, "text/html");
      const cards = [...doc.querySelectorAll('.ui-search-layout__item, [class*="poly-card"]')];
      const vistas = new Set(), fotos = [];
      for (const el of cards) {
        const a = el.querySelector("a.ui-search-link, a[href*='mercadolibre.com.ve']");
        const h = el.querySelector("h2, .poly-component__title");
        const img = el.querySelector("img");
        const link = a?.href || "", titulo = (h?.innerText || a?.innerText || "").trim().split("\\n")[0];
        const rawSrc = elegirMejorSrcImg(img);
        const url_hd = mejorarUrlML(rawSrc);
        if (!link || !titulo || !url_hd) continue;
        const clave = url_hd.split("?")[0];
        if (vistas.has(clave)) continue;
        vistas.add(clave);
        const itemFoto = {
          archivo: \`foto_\${String(fotos.length + 1).padStart(2, "0")}.webp\`,
          url_hd,
          url_publicacion: link,
          titulo_origen: titulo
        };
        if (rawSrc && rawSrc !== url_hd) itemFoto.url_fallback = rawSrc;
        fotos.push(itemFoto);
        if (fotos.length >= FOTOS_POR_ITEM) break;
      }
      return fotos;
    }

    async function buscarConRespaldo(itemMarca, rawItem) {
      const consultas = armarConsultas(itemMarca, rawItem);
      let mejor = [];
      let consultaUsada = consultas[0] || "";
      for (const q of consultas) {
        const encontradas = await buscar(q);
        if (encontradas.length > mejor.length) {
          mejor = encontradas;
          consultaUsada = q;
        }
        if (mejor.length >= FOTOS_POR_ITEM) break;
        await sleep(320);
      }
      return { fotos: mejor, consultaUsada };
    }

    const catalogo = [];
    const sinFotos = [];
    console.log(\`▶ Procesando \${lista.length} ítems de \${marca}...\`);
    for (let i = 0; i < lista.length; i++) {
      const it = lista[i];
      const itemMarca = it.marca || marca;
      const id = it.id ? String(it.id).padStart(3, "0") : String(i + 1).padStart(3, "0");
      const precio_usd_venta = it.venta_dolares ?? r2(it.precio_1_dolares * FACTOR_VENTA);
      const precio_bs_venta = it.venta_bolivares ?? r2(it.precio_2_bolivares * FACTOR_VENTA);
      let fotos = [], error = null;
      try {
        const res = await buscarConRespaldo(itemMarca, it.item);
        fotos = res.fotos;
        if (fotos.length === 0) {
          sinFotos.push(\`[\${id}] \${it.item}\`);
          console.warn(\`⚠ [\${id}] \${it.item} -> 0 fotos (prueba manual: "\${res.consultaUsada}")\`);
        } else {
          console.log(\`✅ [\${id}] \${it.item} -> \${fotos.length} fotos | Venta: \${precio_usd_venta} dólares / \${precio_bs_venta} bolívares\`);
        }
      } catch (e) {
        error = e.message;
        sinFotos.push(\`[\${id}] \${it.item}\`);
        console.warn(\`❌ [\${id}] \${it.item}: \${e.message}\`);
      }
      catalogo.push({
        id,
        codigo: it.codigo,
        marca: itemMarca,
        item: it.item,
        precio_1_dolares: it.precio_1_dolares,
        precio_2_bolivares: it.precio_2_bolivares,
        precio_usd_venta,
        precio_bs_venta,
        carpeta_unificada: \`\${id} - \${slug(itemMarca)}_\${slug(it.item)}\`,
        fotos,
        error
      });
      await sleep(750 + Math.floor(Math.random() * 300));
    }

    const blob = new Blob([JSON.stringify({
      fecha_catalogo: ${JSON.stringify(fecha_catalogo)},
      generado: new Date().toISOString(),
      factor_venta: FACTOR_VENTA,
      marca,
      catalogo
    }, null, 2)], { type: "application/json" });
    const outFile = \`paso3_catalogo_\${slug(marca) || "TODAS"}.json\`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = outFile;
    a.click();
    console.log(\`🏁 Listo -> \${outFile} | Con fotos: \${catalogo.length - sinFotos.length}/\${catalogo.length}\`);
    if (sinFotos.length) {
      console.warn(\`⚠ \${sinFotos.length} ítems quedaron sin fotos:\`, sinFotos);
    }
  }
})();
`;
}

export function buildPythonFilename(marca: string, suffix = ''): string {
  const cleanMarca = normalizeToken(marca || 'PUBLICATIONS') || 'PUBLICATIONS';
  const cleanSuffix = suffix ? `_${normalizeToken(suffix)}` : '';
  return `paso4_organizar_${cleanMarca.toLowerCase()}${cleanSuffix.toLowerCase()}.py`;
}

/**
 * Normalizes any object key to a safe ASCII snake_case identifier
 * (removes accents/tildes/ñ, replaces spaces/punctuation, avoids leading digits).
 */
export function normalizeAsciiKey(rawKey: string): string {
  const cleaned = String(rawKey ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  if (!cleaned) return 'campo';
  return /^[0-9]/.test(cleaned) ? `k_${cleaned}` : cleaned;
}

function normalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeJsonValue);
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[normalizeAsciiKey(k)] = normalizeJsonValue(v);
    }
    return out;
  }
  return value;
}

function escapePythonString(value: string): string {
  let out = '"';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    const code = value.charCodeAt(i);
    if (ch === '\\') out += '\\\\';
    else if (ch === '"') out += '\\"';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (code === 0x2028) out += '\\u2028';
    else if (code === 0x2029) out += '\\u2029';
    else if (code < 0x20) out += `\\x${code.toString(16).padStart(2, '0')}`;
    else out += ch;
  }
  out += '"';
  return out;
}

function toPythonLiteral(value: unknown, indent = 0): string {
  const pad = '  '.repeat(indent);
  const nextPad = '  '.repeat(indent + 1);

  if (value === null || value === undefined) return 'None';
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'None';
  if (typeof value === 'string') return escapePythonString(value);

  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const items = value.map((item) => `${nextPad}${toPythonLiteral(item, indent + 1)}`);
    return `[\n${items.join(',\n')},\n${pad}]`;
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return '{}';
    const lines = entries.map(
      ([k, v]) => `${nextPad}${escapePythonString(k)}: ${toPythonLiteral(v, indent + 1)}`
    );
    return `{\n${lines.join(',\n')},\n${pad}}`;
  }

  return escapePythonString(String(value));
}

function extractPublicationsArray(jsonData: unknown): {
  items: unknown[];
  meta: Record<string, unknown>;
} {
  if (Array.isArray(jsonData)) {
    return { items: jsonData, meta: {} };
  }
  if (jsonData !== null && typeof jsonData === 'object') {
    const normalizedRoot = normalizeJsonValue(jsonData) as Record<string, unknown>;
    const listCandidate =
      Array.isArray(normalizedRoot.items)
        ? normalizedRoot.items
        : Array.isArray(normalizedRoot.catalogo)
        ? normalizedRoot.catalogo
        : Array.isArray(normalizedRoot.publicaciones)
        ? normalizedRoot.publicaciones
        : null;

    if (!listCandidate) {
      throw new Error('El JSON debe ser un arreglo [...] o un objeto con la clave "items", "ítems" o "catalogo".');
    }

    const meta: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(normalizedRoot)) {
      if (k === 'items' || k === 'catalogo' || k === 'publicaciones') continue;
      meta[k] = v;
    }
    return { items: listCandidate, meta };
  }
  throw new Error('El JSON de entrada no tiene un formato válido.');
}

export const LEGACY_DEFAULT_NOTA_PUBLICACION =
  'Repuesto nuevo para línea pesada diésel. Envíos a nivel nacional.';

export const LEGACY_DEFAULT_NOTA_PUBLICACION_V2 = [
  '****************************************************',
  'INFORMACION IMPORTANTE:',
  'Todos nuestros precios son a tasa BCV',
  'DESCUENTOS ESPECIALES para pagos en divisas',
  '-Somos tienda virtual',
  '-Todas las entregas se hacen PREVIO ACUERDO',
  '-Contamos con una oficina donde puede retirar en persona',
  '-Solo oferte cuando tenga la seguridad de que va a concretar su compra',
  '****************************************************',
  'UBICACIÓN',
  '****************************************************',
  'Oficina San Diego - Sector Campo Solo - Carabobo',
  '****************************************************',
  'HORARIO DE TRABAJO',
  '****************************************************',
  'De Lunes A Viernes',
  'De 7:00am A 9:00pm',
  'Fines de Semana Y Feriados',
  'Entregas Previo Acuerdo',
  '****************************************************',
  'MÉTODOS DE PAGO',
  '****************************************************',
  '* Depósitos y/o Transferencias',
  '* Efectivo',
  '- Banesco',
  '- Provincial',
  '- Banco de Venezuela',
  '- Pago Móvil',
  '* Tarjetas de Débito (NOTA: Actualmente NO Tenemos Punto)',
  '****************************************************',
  'MÉTODOS DE DESPACHO',
  '****************************************************',
  '* Retiro Personalmente en Nuestra Oficina',
  '* Servicio Delivery',
  '* Envíos Cobro en Destino a Nivel Nacional',
  '- MRW',
  '- Zoom',
  '- Domesa',
  '- Tealca',
].join('\n');

export const DEFAULT_NOTA_PUBLICACION = [
  LEGACY_DEFAULT_NOTA_PUBLICACION_V2,
  '****************************************************',
  'CONTACTO / WHATSAPP',
  '****************************************************',
  '* Cinco Ocho · Cuatro Uno Dos · Cuatro Cuatro Tres · Uno Nueve · Nueve Ocho',
  '* Más datos y redes en la última foto del anuncio',
].join('\n');

/**
 * Builds a standalone Python (.py) script (stdlib only, no pip installs needed)
 * that reads the Mercado Libre JSON (passed via CLI or embedded), creates ordered
 * folders inside "publicaciones por publicar", downloads every photo, and saves
 * info.txt + datos.json with title and Precio 1 (plus Precio 2 and sale prices).
 */
export function buildPythonScript(
  jsonData: unknown,
  options?: {
    fecha_catalogo?: string;
    factor_venta?: number;
    marca?: string;
    carpeta_destino?: string;
    nota_publicacion?: string;
    filename?: string;
  }
): { pythonCode: string; count: number; filename: string } {
  const { items, meta } = extractPublicationsArray(jsonData);
  const normalizedItems = items.map(normalizeJsonValue);

  const marca = options?.marca ?? (typeof meta.marca === 'string' ? meta.marca : 'PUBLICATIONS');
  const fechaCatalogo =
    options?.fecha_catalogo ?? (typeof meta.fecha_catalogo === 'string' ? meta.fecha_catalogo : '');
  const factorVenta =
    options?.factor_venta ?? (typeof meta.factor_venta === 'number' ? meta.factor_venta : 1.6);
  const carpetaDestino = options?.carpeta_destino?.trim() || 'publicaciones por publicar';
  const notaPublicacion = options?.nota_publicacion?.trim() || DEFAULT_NOTA_PUBLICACION;

  const generatedAt = new Date().toISOString();
  const metadataObj: Record<string, unknown> = {
    ...meta,
    fecha_catalogo: fechaCatalogo,
    generado: generatedAt,
    factor_venta: factorVenta,
    marca,
    total: normalizedItems.length,
  };

  const marcaSlug = normalizeToken(marca) || 'MARCA';
  const expectedJsonName = `paso3_catalogo_${marcaSlug}.json`;
  const legacyJsonName = `catalogo_${marcaSlug}.json`;
  const filename = options?.filename?.trim() || buildPythonFilename(marca);

  const pythonCode = `# -*- coding: utf-8 -*-
"""
TwoStock — Organizador automático de carpetas y fotos (Paso 4 del flujo).
Marca: ${marca.replace(/"""/g, "'''")}
Fecha catálogo: ${fechaCatalogo.replace(/"""/g, "'''")}
Total de publicaciones: ${normalizedItems.length}

No requiere instalar librerías externas (solo Python 3 estándar).

Uso:
  1) Con el JSON descargado por el script JS de Mercado Libre:
       python ${filename} ${expectedJsonName}

  2) Sin argumentos: busca primero "${expectedJsonName}", luego "${legacyJsonName}"
     o "paso3_publicaciones_por_publicar.json", y si no existen usa PUBLICATIONS.

  3) Solo crear carpetas y archivos de texto (sin descargar fotos):
       python ${filename} --sin-fotos

  4) Re-descargar fotos en máxima calidad (reemplaza las ya bajadas):
       python ${filename} --reemplazar-fotos
"""

import html as _html
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

CARPETA_SALIDA = Path(${escapePythonString(carpetaDestino)})
JSON_ESPERADO = ${escapePythonString(expectedJsonName)}
JSON_LEGACY = ${escapePythonString(legacyJsonName)}
NOTA_PUBLICACION = ${escapePythonString(notaPublicacion)}
TIMEOUT_SEGUNDOS = 20
PAUSA_FOTOS_SEG = 0.15
MIN_BYTES_HD = 3000
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

METADATA = ${toPythonLiteral(metadataObj, 0)}

PUBLICATIONS = ${toPythonLiteral(normalizedItems, 0)}


def normalizar_clave(clave: str) -> str:
    txt = unicodedata.normalize("NFD", str(clave))
    txt = "".join(c for c in txt if not unicodedata.combining(c))
    txt = re.sub(r"[^a-zA-Z0-9]+", "_", txt).strip("_").lower()
    return txt or "campo"


def normalizar_valor(valor):
    if isinstance(valor, dict):
        return {normalizar_clave(k): normalizar_valor(v) for k, v in valor.items()}
    if isinstance(valor, list):
        return [normalizar_valor(x) for x in valor]
    return valor


def limpiar_nombre_carpeta(nombre: str) -> str:
    limpio = str(nombre or "").strip()
    limpio = re.sub(r'[<>:"/\\\\|?*]+', "_", limpio)
    limpio = re.sub(r"\\s+", " ", limpio).strip(" .")
    return limpio[:140] or "sin_nombre"


def slug_mayus(texto: str) -> str:
    txt = unicodedata.normalize("NFD", str(texto or ""))
    txt = "".join(c for c in txt if not unicodedata.combining(c))
    txt = re.sub(r"[^a-zA-Z0-9]+", "_", txt).strip("_").upper()
    return txt or "SIN_NOMBRE"


def fmt_precio(valor) -> str:
    if valor is None or valor == "":
        return "0.00"
    try:
        return f"{float(valor):.2f}"
    except (TypeError, ValueError):
        return str(valor)


def cargar_fuente(args: list[str]) -> tuple[dict, list[dict]]:
    json_arg = next((a for a in args if not a.startswith("--") and a.lower().endswith(".json")), None)
    ruta_json = Path(json_arg) if json_arg else None

    if ruta_json and ruta_json.is_file():
        print(f"📂 Leyendo JSON indicado: {ruta_json}")
        raw = json.loads(ruta_json.read_text(encoding="utf-8"))
    elif not json_arg:
        prioridad = [
            Path(JSON_ESPERADO),
            Path(JSON_LEGACY),
            Path("paso3_publicaciones_por_publicar.json"),
            Path("publicaciones_por_publicar.json"),
        ]
        elegido = next((p for p in prioridad if p.is_file()), None)
        if not elegido:
            candidatos = sorted(Path(".").glob("paso3_catalogo_*.json")) or sorted(Path(".").glob("catalogo_*.json"))
            elegido = candidatos[0] if len(candidatos) == 1 else None
        if elegido:
            print(f"📂 Detectado automáticamente: {elegido}")
            raw = json.loads(elegido.read_text(encoding="utf-8"))
        else:
            print("📦 Usando lista integrada PUBLICATIONS.")
            return dict(METADATA), list(PUBLICATIONS)
    else:
        raise FileNotFoundError(f"No se encontró el archivo JSON: {json_arg}")

    norm = normalizar_valor(raw)
    if isinstance(norm, list):
        return dict(METADATA), norm
    lista = norm.get("catalogo") or norm.get("items") or norm.get("publicaciones") or []
    meta = {k: v for k, v in norm.items() if k not in ("catalogo", "items", "publicaciones")}
    return meta, lista


def generar_urls_hd(url: str, fallback: str = "") -> list[str]:
    """Construye candidatas HD para Mercado Libre (D_NQ_NP_ / -O / 2X -F) con respaldo seguro."""
    candidatas: list[str] = []
    vistas: set[str] = set()

    def agregar(u: str) -> None:
        limpia = (u or "").strip()
        if limpia and limpia not in vistas:
            vistas.add(limpia)
            candidatas.append(limpia)

    for base in (url, fallback):
        limpia = (base or "").strip()
        if not limpia:
            continue
        if "mlstatic.com" in limpia.lower():
            partes = limpia.split("?", 1)
            sin_q = partes[0]
            cola_q = f"?{partes[1]}" if len(partes) > 1 else ""
            m = re.search(r"-([A-Za-z]{1,2})\\.(jpg|jpeg|webp|png)$", sin_q, re.IGNORECASE)
            if m:
                ext_orig = m.group(2).lower()
                ext_alt = "jpg" if ext_orig == "webp" else "webp"
                prefijo = sin_q[: m.start()]
                pref_nq = re.sub(r"/D_Q_NP_", "/D_NQ_NP_", prefijo, flags=re.IGNORECASE)
                pref_nq_1x = re.sub(r"/D_NQ_NP_2X_", "/D_NQ_NP_", pref_nq, flags=re.IGNORECASE)
                pref_nq_2x = (
                    pref_nq
                    if "/D_NQ_NP_2X_" in pref_nq.upper()
                    else re.sub(r"/D_NQ_NP_", "/D_NQ_NP_2X_", pref_nq, count=1, flags=re.IGNORECASE)
                )
                agregar(f"{pref_nq_1x}-O.{ext_orig}{cola_q}")
                agregar(f"{pref_nq_1x}-O.{ext_alt}{cola_q}")
                agregar(f"{pref_nq_2x}-O.{ext_orig}{cola_q}")
                agregar(f"{pref_nq_2x}-F.{ext_orig}{cola_q}")
                agregar(f"{pref_nq_2x}-F.{ext_alt}{cola_q}")
        agregar(limpia)

    return candidatas


def descargar_imagen(url: str, destino: Path, fallback: str = "", reemplazar: bool = False) -> bool:
    if not reemplazar and destino.is_file() and destino.stat().st_size > 0:
        return True
    candidatas = generar_urls_hd(url, fallback)
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    }
    mejor_data = b""
    ultimo_exc: Exception | None = None

    for candidata in candidatas:
        req = urllib.request.Request(candidata, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT_SEGUNDOS) as resp:
                ct = (resp.headers.get("Content-Type") or "").lower()
                if "text/html" in ct or "application/json" in ct:
                    continue
                data = resp.read()
        except urllib.error.HTTPError as exc:
            ultimo_exc = exc
            continue
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            ultimo_exc = exc
            continue
        if not data or data[:15].lstrip().lower().startswith((b"<!doctype", b"<html")):
            continue
        if len(data) >= MIN_BYTES_HD:
            destino.write_bytes(data)
            return True
        if len(data) > len(mejor_data):
            mejor_data = data

    if mejor_data:
        destino.write_bytes(mejor_data)
        return True
    if ultimo_exc is not None:
        raise ultimo_exc
    return False


def construir_info_txt(pub: dict, titulo: str, marca: str, codigo: str, precio_1, precio_1_venta, fotos: list[dict]) -> str:
    lineas = [
        f"TITULO: {titulo}",
        f"MARCA: {marca}",
        f"CODIGO: {codigo}",
        f"PRECIO 1 ($ COSTO): {fmt_precio(precio_1)}",
        f"PRECIO 1 ($ VENTA): {fmt_precio(precio_1_venta)}",
    ]
    precio_2 = pub.get("precio_2_bolivares")
    precio_2_venta = pub.get("precio_bs_venta")
    if precio_2 is not None:
        lineas.append(f"PRECIO 2 (BS COSTO): {fmt_precio(precio_2)}")
    if precio_2_venta is not None:
        lineas.append(f"PRECIO 2 (BS VENTA): {fmt_precio(precio_2_venta)}")

    titulo_sin_par = re.sub(rf"\\s*[\\(\\[]\\s*{re.escape(marca.strip())}\\s*[\\)\\]]", "", titulo, flags=re.IGNORECASE).strip() if marca else titulo
    titulo_limpio = titulo_sin_par if (not marca or marca.upper() in titulo_sin_par.upper()) else f"{titulo_sin_par} {marca}"
    lineas.extend([
        "",
        "--- TEXTO PARA PUBLICAR ---",
        titulo_limpio,
        f"Marca: {marca}",
        f"Código: {codigo}",
    ])
    if NOTA_PUBLICACION:
        lineas.append("")
        lineas.append(NOTA_PUBLICACION)

    if fotos:
        lineas.append("")
        lineas.append("--- FOTOS DE ORIGEN ---")
        for f in fotos:
            if isinstance(f, dict):
                lineas.append(f"- {f.get('archivo', 'foto.webp')}: {f.get('url_publicacion') or f.get('url_hd', '')}")

    return "\\n".join(lineas) + "\\n"


def generar_revisar_fotos_html(carpeta_salida: Path, resumen_items: list[dict]) -> Path:
    """Genera un revisor visual HTML local para verificar en segundos todas las fotos descargadas."""
    tarjetas_json = json.dumps(resumen_items, ensure_ascii=False)
    html_doc = f"""<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Revisor de fotos — TwoStock</title>
<style>
  :root {{ color-scheme: dark; }}
  body {{ margin:0; font-family: system-ui, -apple-system, Segoe UI, sans-serif; background:#111215; color:#F4F6F9; }}
  header {{ position:sticky; top:0; z-index:10; background:#16181D; border-bottom:1px solid #282C35; padding:14px 20px; display:flex; flex-wrap:wrap; gap:12px; align-items:center; justify-content:space-between; }}
  h1 {{ margin:0; font-size:18px; }}
  .stats {{ font-size:13px; color:#98A1B0; font-family:ui-monospace, monospace; }}
  .controls {{ display:flex; flex-wrap:wrap; gap:8px; align-items:center; }}
  button {{ background:#1B1E24; color:#D2D7E0; border:1px solid #2C313C; border-radius:8px; padding:7px 12px; font-size:12.5px; cursor:pointer; }}
  button.active {{ background:#33C6F4; color:#0B0D11; border-color:#33C6F4; font-weight:700; }}
  input {{ background:#111215; color:#F4F6F9; border:1px solid #2C313C; border-radius:8px; padding:7px 11px; font-size:12.5px; min-width:220px; }}
  main {{ padding:18px 20px; display:grid; grid-template-columns:repeat(auto-fill, minmax(290px, 1fr)); gap:14px; }}
  .card {{ background:#16181D; border:1px solid #282C35; border-radius:12px; padding:12px; display:flex; flex-direction:column; gap:10px; }}
  .card.cero {{ border-color:rgba(239,68,68,0.55); background:#1D1417; }}
  .card.una {{ border-color:rgba(245,158,11,0.5); }}
  .top {{ display:flex; justify-content:space-between; gap:8px; align-items:flex-start; }}
  .code {{ font-family:ui-monospace, monospace; font-size:12px; color:#33C6F4; }}
  .badge {{ font-family:ui-monospace, monospace; font-size:11px; padding:2px 7px; border-radius:6px; background:#1B1E24; color:#34D399; }}
  .card.cero .badge {{ background:rgba(239,68,68,0.18); color:#FCA5A5; }}
  .card.una .badge {{ background:rgba(245,158,11,0.18); color:#FCD34D; }}
  .title {{ font-size:13px; font-weight:600; line-height:1.35; }}
  .thumbs {{ display:grid; grid-template-columns:repeat(3,1fr); gap:6px; }}
  .thumbs a {{ display:block; background:#0B0D11; border:1px solid #232730; border-radius:8px; overflow:hidden; aspect-ratio:1/1; }}
  .thumbs img {{ width:100%; height:100%; object-fit:cover; display:block; }}
  .empty {{ padding:18px 8px; text-align:center; font-size:12px; color:#FCA5A5; border:1px dashed rgba(239,68,68,0.4); border-radius:8px; }}
  .foot {{ display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:11.5px; color:#8E97A6; margin-top:auto; }}
  .ml {{ color:#33C6F4; text-decoration:none; font-weight:600; }}
</style>
</head>
<body>
<header>
  <div>
    <h1>Revisor de fotos — TwoStock</h1>
    <div class="stats" id="stats"></div>
  </div>
  <div class="controls">
    <button data-f="todas" class="active">Todas</button>
    <button data-f="cero">Sin fotos (0)</button>
    <button data-f="una">Solo 1 foto</button>
    <button data-f="ok">Completas (2+)</button>
    <input id="q" type="search" placeholder="Buscar código, marca o repuesto..." />
  </div>
</header>
<main id="grid"></main>
<script>
const ITEMS = {tarjetas_json};
let filtro = 'todas';
const grid = document.getElementById('grid');
const stats = document.getElementById('stats');
const qInput = document.getElementById('q');
const ceroCount = ITEMS.filter(x => x.fotos.length === 0).length;
const unaCount = ITEMS.filter(x => x.fotos.length === 1).length;
const okCount = ITEMS.filter(x => x.fotos.length >= 2).length;
stats.textContent = ITEMS.length + ' carpetas · ' + okCount + ' completas · ' + unaCount + ' con 1 foto · ' + ceroCount + ' sin fotos';

function esc(s) {{ return String(s||'').replace(/[&<>"]/g, c => ({{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}})[c]); }}
function render() {{
  const q = qInput.value.trim().toLowerCase();
  const list = ITEMS.filter(it => {{
    if (filtro === 'cero' && it.fotos.length !== 0) return false;
    if (filtro === 'una' && it.fotos.length !== 1) return false;
    if (filtro === 'ok' && it.fotos.length < 2) return false;
    if (!q) return true;
    return (it.codigo + ' ' + it.marca + ' ' + it.titulo + ' ' + it.id).toLowerCase().includes(q);
  }});
  grid.innerHTML = list.map(it => {{
    const cls = it.fotos.length === 0 ? 'cero' : (it.fotos.length === 1 ? 'una' : '');
    const thumbs = it.fotos.length
      ? '<div class="thumbs">' + it.fotos.map(f => '<a href="' + f.href + '" target="_blank"><img loading="lazy" src="' + f.href + '" alt="" /></a>').join('') + '</div>'
      : '<div class="empty">Sin fotos descargadas</div>';
    return '<article class="card ' + cls + '">' +
      '<div class="top"><span class="code">#' + esc(it.id) + ' · ' + esc(it.codigo) + ' · ' + esc(it.marca) + '</span><span class="badge">' + it.fotos.length + ' foto(s)</span></div>' +
      '<div class="title">' + esc(it.titulo) + '</div>' +
      thumbs +
      '<div class="foot"><span>Venta: $' + esc(it.precio) + '</span><a class="ml" href="' + it.ml_url + '" target="_blank">Buscar en ML ↗</a></div>' +
      '</article>';
  }}).join('');
}}
document.querySelectorAll('button[data-f]').forEach(btn => btn.addEventListener('click', () => {{
  document.querySelectorAll('button[data-f]').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  filtro = btn.dataset.f;
  render();
}}));
qInput.addEventListener('input', render);
render();
</script>
</body>
</html>"""
    ruta_html = carpeta_salida / "revisar_fotos.html"
    ruta_html.write_text(html_doc, encoding="utf-8")
    return ruta_html


def organizar_publicaciones(
    meta: dict,
    lista: list[dict],
    descargar_fotos: bool = True,
    reemplazar_fotos: bool = False,
) -> None:
    CARPETA_SALIDA.mkdir(parents=True, exist_ok=True)
    factor = float(meta.get("factor_venta") or METADATA.get("factor_venta") or 1.6)
    marca_default = str(meta.get("marca") or METADATA.get("marca") or "GENERAL")

    total = len(lista)
    carpetas_ok = 0
    fotos_ok = 0
    fotos_err = 0
    sin_fotos_lista: list[str] = []
    resumen_html: list[dict] = []

    print(f"▶ Organizando {total} publicaciones en '{CARPETA_SALIDA}/' (factor x{factor:.2f})...")

    for idx, pub in enumerate(lista, start=1):
        id_str = str(pub.get("id") or f"{idx:03d}")
        marca = str(pub.get("marca") or marca_default)
        codigo = str(pub.get("codigo") or pub.get("sku") or f"ITEM-{idx:03d}")
        titulo = str(pub.get("item") or pub.get("titulo") or pub.get("title") or "SIN TITULO").strip()

        precio_1 = pub.get("precio_1_dolares")
        if precio_1 is None:
            precio_1 = pub.get("precio") if pub.get("precio") is not None else pub.get("price")

        precio_1_venta = pub.get("precio_usd_venta")
        if precio_1_venta is None and precio_1 is not None:
            try:
                precio_1_venta = round(float(precio_1) * factor, 2)
            except (TypeError, ValueError):
                precio_1_venta = precio_1

        precio_1_label = fmt_precio(precio_1_venta if precio_1_venta is not None else precio_1)
        carpeta_base = pub.get("carpeta_unificada") or f"{id_str} - {slug_mayus(marca)}_{slug_mayus(titulo)}"
        nombre_carpeta = limpiar_nombre_carpeta(f"{carpeta_base} - \${precio_1_label}")

        sub_marca = limpiar_nombre_carpeta(slug_mayus(marca))
        destino = CARPETA_SALIDA / sub_marca / nombre_carpeta
        destino.mkdir(parents=True, exist_ok=True)
        carpetas_ok += 1

        fotos = pub.get("fotos") or pub.get("imagenes") or pub.get("images") or []
        descargadas_item = 0
        if descargar_fotos:
            for f_idx, foto in enumerate(fotos, start=1):
                url = foto.get("url_hd") if isinstance(foto, dict) else (foto if isinstance(foto, str) else "")
                fallback = foto.get("url_fallback", "") if isinstance(foto, dict) else ""
                if not url and not fallback:
                    continue
                nombre_archivo = (
                    foto.get("archivo") if isinstance(foto, dict) and foto.get("archivo")
                    else f"foto_{f_idx:02d}.webp"
                )
                nombre_archivo = limpiar_nombre_carpeta(nombre_archivo)
                ultimo_exc = None
                for intento in range(2):
                    try:
                        if descargar_imagen(url, destino / nombre_archivo, fallback=fallback, reemplazar=reemplazar_fotos):
                            fotos_ok += 1
                            descargadas_item += 1
                        ultimo_exc = None
                        break
                    except (urllib.error.URLError, TimeoutError, OSError) as exc:
                        ultimo_exc = exc
                        if intento == 0:
                            time.sleep(1.2)
                if ultimo_exc is not None:
                    fotos_err += 1
                    print(f"   ⚠ [{id_str}] No se pudo bajar {nombre_archivo}: {ultimo_exc}")
                if PAUSA_FOTOS_SEG > 0:
                    time.sleep(PAUSA_FOTOS_SEG)
            if descargadas_item == 0:
                sin_fotos_lista.append(f"{sub_marca}/{destino.name}")

        info_txt = construir_info_txt(pub, titulo, marca, codigo, precio_1, precio_1_venta, fotos)
        (destino / "info.txt").write_text(info_txt, encoding="utf-8")

        datos_ordenados = {
            "id": id_str,
            "codigo": codigo,
            "marca": marca,
            "titulo": titulo,
            "precio_1_dolares": precio_1,
            "precio_1_venta_usd": precio_1_venta,
            "precio_2_bolivares": pub.get("precio_2_bolivares"),
            "precio_2_venta_bs": pub.get("precio_bs_venta"),
            "carpeta": str(destino),
            "fotos": fotos,
        }
        (destino / "datos.json").write_text(
            json.dumps(datos_ordenados, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

        print(f"✅ [{idx:03d}/{total:03d}] {destino.name} ({descargadas_item}/{len(fotos)} fotos)")
        archivos_locales = sorted(
            f.name for f in destino.iterdir()
            if f.is_file() and f.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"} and f.stat().st_size > 0
        )
        resumen_html.append({
            "id": id_str,
            "codigo": codigo,
            "marca": marca,
            "titulo": titulo,
            "precio": precio_1_label,
            "fotos": [
                {"nombre": fn, "href": urllib.parse.quote(f"{sub_marca}/{destino.name}/{fn}", safe="/")}
                for fn in archivos_locales
            ],
            "ml_url": f"https://listado.mercadolibre.com.ve/{urllib.parse.quote(f'{marca} {titulo}'.strip())}",
        })

    ruta_revisor = generar_revisar_fotos_html(CARPETA_SALIDA, resumen_html)
    print(
        f"\\n🏁 Finalizado: {carpetas_ok} carpetas creadas, "
        f"{fotos_ok} fotos descargadas, {fotos_err} errores -> {CARPETA_SALIDA.resolve()}"
    )
    print(f"🖼 Revisor visual generado (ábrelo con doble clic antes de publicar): {ruta_revisor.resolve()}")
    if descargar_fotos and sin_fotos_lista:
        print(f"\\n⚠ ATENCIÓN: {len(sin_fotos_lista)} carpeta(s) quedaron SIN fotos de producto:")
        for nombre_sf in sin_fotos_lista[:15]:
            print(f"   • {nombre_sf}")
        if len(sin_fotos_lista) > 15:
            print(f"   ... y {len(sin_fotos_lista) - 15} más.")
        print("   Revisa en su datos.json si 'fotos' está vacío (re-ejecuta Paso 3) o tiene URLs (re-ejecuta Paso 4).")


def to_json(indent: int = 2) -> str:
    """Devuelve las publicaciones como JSON UTF-8 sin escapar acentos."""
    return json.dumps(
        {"metadata": METADATA, "items": PUBLICATIONS},
        ensure_ascii=False,
        indent=indent,
    )


if __name__ == "__main__":
    sin_fotos = "--sin-fotos" in sys.argv
    reemplazar_fotos = "--reemplazar-fotos" in sys.argv
    meta_loaded, items_loaded = cargar_fuente(sys.argv[1:])
    organizar_publicaciones(
        meta_loaded,
        items_loaded,
        descargar_fotos=not sin_fotos,
        reemplazar_fotos=reemplazar_fotos,
    )
`;

  return {
    pythonCode,
    count: normalizedItems.length,
    filename,
  };
}

export interface FacebookPublishOptions {
  marca?: string;
  carpeta_origen?: string;
  auto_publicar?: boolean;
  modo_precio?: 'venta' | 'costo';
  categoria_fb?: string;
  estado_fb?: 'Nuevo' | 'Usado - Como nuevo' | 'Usado - Buen estado';
  ubicacion_fb?: string;
  nota_publicacion?: string;
  limite_por_tanda?: number;
  pausar_cada?: number;
  pausa_tanda_min?: number;
  pausa_min_seg?: number;
  pausa_max_seg?: number;
  redondear_precio?: boolean;
  factor_venta?: number;
  formato_titulo?: 'marca_espacio' | 'sin_marca' | 'codigo';
  maestro?: boolean;
}

export function buildFacebookScriptFilename(marca: string, suffix = '', maestro = false): string {
  if (maestro) return 'paso5_publicar_fb.py';
  const parts = (marca || 'TODAS')
    .split(',')
    .map((p) => normalizeToken(p))
    .filter(Boolean);
  const label =
    parts.length === 0
      ? 'TODAS'
      : parts.length > 3
      ? `${parts.length}_MARCAS`
      : parts.join('_');
  const cleanSuffix = suffix ? `_${normalizeToken(suffix)}` : '';
  return `paso5_publicar_fb_${label.toLowerCase()}${cleanSuffix.toLowerCase()}.py`;
}

/**
 * Generates a standalone Python + Playwright script (Step 5) that reads the
 * ordered folders created by Step 4 (`publicaciones por publicar/<MARCA>/...`),
 * opens Facebook Marketplace with a persistent Chrome profile (user logs in once),
 * uploads photos, fills title/price/category/condition/description, logs progress
 * to `publicados_fb.json` to avoid duplicates, and either pauses for review or
 * auto-publishes with human-paced delays.
 */
export function buildFacebookMarketplaceScript(options: FacebookPublishOptions = {}): {
  pythonCode: string;
  filename: string;
} {
  const esMaestro = Boolean(options.maestro);
  const marcaFiltro = esMaestro ? 'TODAS' : ((options.marca ?? 'TODAS').trim() || 'TODAS');
  const carpetaOrigen = options.carpeta_origen?.trim() || 'publicaciones por publicar';
  const autoPublicar = options.auto_publicar !== false;
  const modoPrecio = options.modo_precio === 'costo' ? 'costo' : 'venta';
  const categoriaFb = options.categoria_fb?.trim() || 'Autopartes y accesorios';
  const estadoFb = options.estado_fb || 'Nuevo';
  const ubicacionFb = options.ubicacion_fb?.trim() || '';
  const notaPublicacion = options.nota_publicacion?.trim() || DEFAULT_NOTA_PUBLICACION;
  const limite = Math.max(0, Math.min(500, Math.round(options.limite_por_tanda ?? 10)));
  const pausarCada = Math.max(0, Math.min(200, Math.round(options.pausar_cada ?? 0)));
  const pausaTandaMin = Math.max(1, Math.min(240, Number(options.pausa_tanda_min ?? 10)));
  const pausaMin = Math.max(5, Math.min(300, Math.round(options.pausa_min_seg ?? 25)));
  const pausaMax = Math.max(pausaMin + 5, Math.min(600, Math.round(options.pausa_max_seg ?? 55)));
  const redondear = options.redondear_precio !== false;
  const factorVenta =
    Number.isFinite(options.factor_venta) && (options.factor_venta ?? 0) > 0
      ? Number(options.factor_venta)
      : 1.6;
  const formatoTitulo: 'marca_espacio' | 'sin_marca' | 'codigo' =
    options.formato_titulo === 'sin_marca' || options.formato_titulo === 'codigo'
      ? options.formato_titulo
      : 'marca_espacio';

  const filename = buildFacebookScriptFilename(marcaFiltro, '', esMaestro);
  const safeMarcaDoc = marcaFiltro.replace(/"""/g, "'''");

  const pythonCode = `# -*- coding: utf-8 -*-
"""
TwoStock — Paso 5: Automatización de publicaciones en Facebook Marketplace.
Filtro de marca: ${safeMarcaDoc}
Carpeta origen: dentro de '${carpetaOrigen.replace(/"""/g, "'''")}' (también funciona si lo ejecutas desde la carpeta padre)
Modo inicial: ${autoPublicar ? 'AUTO-PUBLICAR' : 'REVISAR ANTES DE PUBLICAR (recomendado)'}

Instalación (una sola vez en tu PC):
  pip install playwright pillow
  playwright install chromium

Dónde guardar y ejecutar:
  Coloca este archivo DENTRO de la carpeta '${carpetaOrigen.replace(/"""/g, "'''")}'
  (donde quedaron las subcarpetas de marcas creadas en el Paso 4).

Uso recomendado:
  1) Simular primero (no abre navegador, verifica carpetas, precios y fotos):
       python ${filename} --dry-run

  2) Ejecutar (al iniciar te deja elegir cuántas publicar, cada cuántas pausar
     y cuántos minutos descansar entre tandas; pulsa ENTER para usar los valores guardados):
       python ${filename}

Opciones útiles:
  python ${filename} --marca WABCO --limite 10
  python ${filename} --limite 0 --tanda 5 --pausa-tanda-min 10   # todas, pausa 10 min cada 5
  python ${filename} --sin-preguntas      # salta las preguntas iniciales y usa los parámetros
  python ${filename} --solo-llenar        # llena todo y te pide ENTER para continuar
  python ${filename} --auto-publicar      # hace clic en Siguiente / Publicar solo
  python ${filename} --titulo sin-marca   # título sin marca agregada (marca | codigo)
  python ${filename} --carpeta "ruta/a/publicaciones por publicar"
  python ${filename} --forzar             # vuelve a procesar carpetas ya publicadas

Control en vivo (botón flotante en el navegador Y consola de Python):
  p / pausa          -> pausar indefinidamente
  p 10               -> pausar 10 minutos y volver solo (acepta decimales, ej. p 0.5)
  r / reanudar       -> reanudar inmediatamente
  s / saltar         -> saltar espera actual e ir al siguiente anuncio
  tanda 5            -> cambiar cada cuántas publicaciones descansar (0 = sin descanso)
  espera 15          -> cambiar cuántos minutos dura el descanso entre tandas
  limite 20          -> cambiar el límite total en caliente (0 = todas las pendientes)
  estado             -> ver progreso y configuración actual
  q / salir          -> detener de forma segura guardando el progreso
  h / ayuda          -> mostrar comandos

Nota: nunca guarda tu contraseña. Usa un perfil local de navegador en 'perfil_fb_twostock/'
y lleva registro en 'publicados_fb.json' dentro de '${carpetaOrigen.replace(/"""/g, "'''")}' para no duplicar anuncios.
"""

from __future__ import annotations

import base64
import json
import math
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import traceback
import unicodedata
import urllib.request
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

CARPETA_ORIGEN = Path(${escapePythonString(carpetaOrigen)})
FILTRO_MARCA_INICIAL = ${escapePythonString(marcaFiltro === 'TODAS' ? '' : marcaFiltro)}
AUTO_PUBLICAR_INICIAL = ${autoPublicar ? 'True' : 'False'}
MODO_PRECIO = ${escapePythonString(modoPrecio)}  # "venta" o "costo"
REDONDEAR_PRECIO = ${redondear ? 'True' : 'False'}
FACTOR_VENTA = ${factorVenta}
FORMATO_TITULO_FB = ${escapePythonString(formatoTitulo)}  # "marca_espacio", "sin_marca" o "codigo"

CATEGORIA_FB = ${escapePythonString(categoriaFb)}
ESTADO_FB = ${escapePythonString(estadoFb)}
UBICACION_FB = ${escapePythonString(ubicacionFb)}
NOTA_PUBLICACION = ${escapePythonString(notaPublicacion)}

LIMITE_POR_TANDA = ${limite}        # 0 = todas las pendientes
PAUSAR_CADA_PUBLICACIONES = ${pausarCada}  # 0 = sin descanso automático largo
PAUSA_TANDA_MIN = ${pausaTandaMin}          # minutos de descanso entre tandas
PAUSA_MIN_SEG = ${pausaMin}
PAUSA_MAX_SEG = ${pausaMax}

SCRIPT_DIR = Path(__file__).resolve().parent
_PERFIL_LOCAL = SCRIPT_DIR / "perfil_fb_twostock"
_PERFIL_GLOBAL = Path.home() / ".twostock" / "perfil_fb_twostock"
PERFIL_CHROME = _PERFIL_LOCAL if (_PERFIL_LOCAL.is_dir() and any(_PERFIL_LOCAL.iterdir())) else _PERFIL_GLOBAL
ARCHIVO_REGISTRO = SCRIPT_DIR / "publicados_fb.json"
CARPETA_ERRORES = SCRIPT_DIR / "errores_fb"
CARPETAS_INTERNAS = {"perfil_fb_twostock", "errores_fb", "__pycache__"}
PUERTO_CHROME_CDP = 9222
URL_FB_HOME = "https://www.facebook.com/"
URL_CREAR_ITEM = "https://www.facebook.com/marketplace/create/item"
EXT_IMAGENES = {".jpg", ".jpeg", ".png", ".webp"}
FOTO_CIERRE_NOMBRE = ${escapePythonString(CLOSING_PHOTO_FILENAME)}
FOTO_CIERRE_BASE64 = ${escapePythonString(CLOSING_PHOTO_BASE64)}


def _formatear_mmss(segundos: float) -> str:
    total = max(0, int(round(segundos)))
    h, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    if h > 0:
        return f"{h:d}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def _formatear_min(minutos: float) -> str:
    if abs(minutos - round(minutos)) < 0.01:
        return str(int(round(minutos)))
    return f"{minutos:.1f}"


class ControlEjecucion:
    """Control seguro entre el hilo principal (Playwright), la consola y el botón en pantalla."""

    def __init__(self, limite_total: int, cada_cuantas: int, pausa_tanda_min: float) -> None:
        self._lock = threading.Lock()
        self.limite_total = max(0, int(limite_total))
        self.cada_cuantas = max(0, int(cada_cuantas))
        self.pausa_tanda_min = max(0.1, float(pausa_tanda_min))
        self.pausado = False
        self.pausa_hasta: float | None = None
        self.pausa_motivo = ""
        self.detener = False
        self.saltar_espera = False
        self.publicados_sesion = 0
        self.omitidos_sesion = 0
        self.errores_sesion = 0
        self.publicados_en_racha = 0
        self.pendientes_total = 0
        self.idx_actual = 0
        self.fase = "activo"
        self.espera_hasta: float | None = None
        self.espera_motivo = ""
        self.consola_activa = True
        self.titulo_actual = ""
        self.codigo_actual = ""
        self._publicados_codigos: list[str] = []
        self._ultimo_publicado: dict | None = None
        self._ultimo_ui_ts = 0.0
        self._ui_sucio = True

    def set_registro_snapshot(self, registro: dict) -> None:
        codigos: list[str] = []
        vistos: set[str] = set()
        ultimo: dict | None = None
        for entry in registro.values():
            if not isinstance(entry, dict):
                continue
            if entry.get("estado") != "publicado":
                continue
            cod = str(entry.get("codigo") or "").strip().upper()
            if cod and cod not in vistos:
                vistos.add(cod)
                codigos.append(cod)
            fecha = str(entry.get("fecha") or "")
            if ultimo is None or fecha >= str(ultimo.get("fecha") or ""):
                ultimo = {
                    "codigo": str(entry.get("codigo") or ""),
                    "marca": str(entry.get("marca") or ""),
                    "item": str(entry.get("titulo") or entry.get("codigo") or ""),
                    "fecha": fecha or datetime.now().isoformat(timespec="seconds"),
                }
        with self._lock:
            self._publicados_codigos = codigos
            self._ultimo_publicado = ultimo

    def meta_actual(self, total_pendientes: int) -> int:
        with self._lock:
            lim = self.limite_total
        if lim <= 0:
            return total_pendientes
        return min(total_pendientes, lim)

    def pausar_indefinido(self, motivo: str = "manual") -> dict:
        with self._lock:
            self.pausado = True
            self.pausa_hasta = None
            self.pausa_motivo = motivo
            self.saltar_espera = False
            self.fase = "pausado"
            self._ui_sucio = True
        print("\\n⏸ PAUSA ACTIVADA (o pulsa Reanudar en el navegador).")
        print(f"   {RECORDATORIO_CONSOLA}")
        return self.estado_dict()

    def pausar_minutos(self, minutos: float, motivo: str = "manual") -> dict:
        mins = max(0.05, float(minutos))
        fin_wall = datetime.now() + timedelta(seconds=mins * 60)
        with self._lock:
            self.pausado = True
            self.pausa_hasta = time.monotonic() + (mins * 60.0)
            self.pausa_motivo = motivo
            self.saltar_espera = False
            self.fase = "pausado"
            self._ui_sucio = True
        print(
            f"\\n⏸ PAUSADO por {_formatear_min(mins)} min (reanuda aprox. {fin_wall.strftime('%H:%M:%S')})."
        )
        print(f"   {RECORDATORIO_CONSOLA}")
        return self.estado_dict()

    def reanudar(self) -> dict:
        with self._lock:
            estaba_pausado = self.pausado
            en_espera = self.fase in ("espera_seguridad", "descanso_tanda")
            self.pausado = False
            self.pausa_hasta = None
            self.pausa_motivo = ""
            if en_espera or estaba_pausado:
                self.saltar_espera = en_espera
            self.fase = "activo"
            self._ui_sucio = True
        if estaba_pausado:
            print("\\n▶ REANUDANDO publicaciones...")
        elif en_espera:
            print("\\n⏭ Espera saltada. Continuando con el siguiente anuncio...")
        return self.estado_dict()

    def saltar(self) -> dict:
        with self._lock:
            self.pausado = False
            self.pausa_hasta = None
            self.pausa_motivo = ""
            self.saltar_espera = True
            self.fase = "activo"
            self._ui_sucio = True
        print("\\n⏭ Saltando espera/pausa actual...")
        return self.estado_dict()

    def solicitar_detener(self) -> dict:
        with self._lock:
            self.detener = True
            self.pausado = False
            self.pausa_hasta = None
            self.saltar_espera = True
            self.fase = "deteniendo"
            self._ui_sucio = True
        print("\\n⏹ Deteniendo de forma segura... (el progreso queda guardado en publicados_fb.json)")
        return self.estado_dict()

    def fijar_tanda(self, cantidad: int) -> None:
        with self._lock:
            self.cada_cuantas = max(0, int(cantidad))
            self._ui_sucio = True
        if cantidad <= 0:
            print("   ⚙ Pausas automáticas por tanda desactivadas (tanda = 0).")
        else:
            print(f"   ⚙ Ahora pausará cada {cantidad} publicaciones ({_formatear_min(self.pausa_tanda_min)} min).")

    def fijar_espera_tanda(self, minutos: float) -> None:
        with self._lock:
            self.pausa_tanda_min = max(0.1, float(minutos))
            self._ui_sucio = True
        print(f"   ⚙ Descanso entre tandas actualizado a {_formatear_min(self.pausa_tanda_min)} min.")

    def fijar_limite(self, limite: int) -> None:
        with self._lock:
            self.limite_total = max(0, int(limite))
            self._ui_sucio = True
        if limite <= 0:
            print("   ⚙ Límite total quitado: publicará todas las pendientes.")
        else:
            print(f"   ⚙ Límite total actualizado a {limite} publicaciones.")

    def estado_dict(self) -> dict:
        ahora = time.monotonic()
        with self._lock:
            restante = 0.0
            if self.pausado and self.pausa_hasta is not None:
                restante = max(0.0, self.pausa_hasta - ahora)
            elif self.espera_hasta is not None and self.fase in ("espera_seguridad", "descanso_tanda"):
                restante = max(0.0, self.espera_hasta - ahora)
            return {
                "pausado": self.pausado,
                "detener": self.detener,
                "fase": self.fase,
                "motivo": self.pausa_motivo if self.pausado else self.espera_motivo,
                "restante_seg": int(round(restante)),
                "restante_txt": _formatear_mmss(restante) if restante > 0 else "",
                "pausa_indefinida": self.pausado and self.pausa_hasta is None,
                "publicados": self.publicados_sesion,
                "errores": self.errores_sesion,
                "omitidos": self.omitidos_sesion,
                "idx": self.idx_actual,
                "meta": self.pendientes_total if self.limite_total <= 0 else min(self.pendientes_total, self.limite_total),
                "cada_cuantas": self.cada_cuantas,
                "pausa_tanda_min": self.pausa_tanda_min,
                "titulo_actual": self.titulo_actual,
                "codigo_actual": self.codigo_actual,
            }

    def estado_puente_dict(self) -> dict:
        est = self.estado_dict()
        with self._lock:
            est["app"] = "twostock-paso5"
            est["version"] = "2.19"
            est["actualizado_en"] = datetime.now().isoformat(timespec="seconds")
            est["publicados_codigos"] = list(self._publicados_codigos)
            est["ultimo_publicado"] = self._ultimo_publicado
        return est

    def imprimir_estado(self) -> None:
        est = self.estado_dict()
        tanda_txt = (
            f"cada {est['cada_cuantas']} ({_formatear_min(est['pausa_tanda_min'])} min)"
            if est["cada_cuantas"] > 0
            else "desactivada"
        )
        pausa_txt = "no"
        if est["pausado"]:
            pausa_txt = "indefinida" if est["pausa_indefinida"] else f"faltan {est['restante_txt']}"
        print(
            f"   ℹ Estado: {est['fase']} | Publicación: {est['idx']} de {est['meta']} | "
            f"Exitosas: {est['publicados']} | Con error: {est['errores']} | "
            f"Omitidas: {est['omitidos']} | Pausa: {pausa_txt} | Tanda: {tanda_txt}"
        )

    def procesar_comando(self, linea: str) -> bool:
        """Procesa un comando escrito en consola. Devuelve True si fue reconocido."""
        txt = (linea or "").strip()
        if not txt:
            return False
        partes = txt.lower().replace(",", ".").split()
        cmd = partes[0]

        if cmd in ("p", "pausa", "pause"):
            if len(partes) >= 2:
                try:
                    mins = float(partes[1])
                    if mins <= 0:
                        self.pausar_indefinido("consola")
                    else:
                        self.pausar_minutos(mins, "consola")
                except ValueError:
                    print("   ⚠ Usa: p  (indefinida)  o  p 10  (minutos).")
            else:
                self.pausar_indefinido("consola")
            return True

        if cmd in ("r", "reanudar", "resume", "c", "continuar"):
            self.reanudar()
            return True

        if cmd in ("s", "saltar", "skip"):
            self.saltar()
            return True

        if cmd in ("tanda", "l", "lote"):
            if len(partes) >= 2 and partes[1].isdigit():
                self.fijar_tanda(int(partes[1]))
            else:
                print("   ⚠ Usa: tanda 5  (0 para desactivar pausas por tanda).")
            return True

        if cmd in ("espera", "m", "descanso", "min"):
            if len(partes) >= 2:
                try:
                    self.fijar_espera_tanda(float(partes[1]))
                except ValueError:
                    print("   ⚠ Usa: espera 10  (minutos entre tandas).")
            else:
                print("   ⚠ Usa: espera 10  (minutos entre tandas).")
            return True

        if cmd in ("limite", "n", "total"):
            if len(partes) >= 2 and partes[1].isdigit():
                self.fijar_limite(int(partes[1]))
            else:
                print("   ⚠ Usa: limite 20  (0 para publicar todas las pendientes).")
            return True

        if cmd in ("estado", "e", "status"):
            self.imprimir_estado()
            return True

        if cmd in ("q", "salir", "stop", "detener"):
            self.solicitar_detener()
            return True

        if cmd in ("h", "ayuda", "help", "?"):
            imprimir_ayuda_consola()
            return True

        print(f"   ⚠ Comando no reconocido: '{txt}'.")
        print(f"   {RECORDATORIO_CONSOLA}")
        return False

    def procesar_accion_ui(self, payload) -> dict:
        if not isinstance(payload, dict):
            return self.estado_dict()
        accion = str(payload.get("action") or "").strip().lower()
        if accion == "toggle":
            if self.pausado:
                return self.reanudar()
            return self.pausar_indefinido("navegador")
        if accion == "pause":
            mins = payload.get("minutes")
            if mins is not None:
                try:
                    val = float(str(mins).replace(",", "."))
                    if val > 0:
                        return self.pausar_minutos(val, "navegador")
                except ValueError:
                    pass
            return self.pausar_indefinido("navegador")
        if accion == "resume":
            return self.reanudar()
        if accion == "skip":
            return self.saltar()
        if accion == "stop":
            return self.solicitar_detener()
        return self.estado_dict()

    def _tick(self, page, seg: float = 0.25) -> None:
        """Espera breve bombeando eventos de Playwright para que el botón en pantalla responda al instante."""
        if page is not None:
            try:
                page.wait_for_timeout(int(max(50, seg * 1000)))
                return
            except Exception:
                pass
        time.sleep(seg)

    def actualizar_ui(self, page, forzar: bool = False) -> None:
        if page is None:
            return
        ahora = time.monotonic()
        with self._lock:
            sucio = self._ui_sucio
            ultimo = self._ultimo_ui_ts
            if not forzar and not sucio and (ahora - ultimo) < 0.9:
                return
            self._ui_sucio = False
            self._ultimo_ui_ts = ahora
        est = self.estado_dict()
        try:
            page.evaluate("(st) => { if (window.__twostockUpdateBar) window.__twostockUpdateBar(st); }", est)
        except Exception:
            pass

    def esperar_si_pausado(self, page=None, contexto: str = "") -> bool:
        """Bloquea mientras esté pausado (manual o por minutos). Devuelve False si el usuario detuvo el script."""
        ultimo_aviso = time.monotonic()
        anuncio_contexto = False
        while True:
            with self._lock:
                detener = self.detener
                pausado = self.pausado
                pausa_hasta = self.pausa_hasta
            if detener:
                self.actualizar_ui(page, forzar=True)
                return False
            if not pausado:
                return True
            if contexto and not anuncio_contexto:
                print(f"   (en espera {contexto})")
                anuncio_contexto = True
            ahora = time.monotonic()
            if pausa_hasta is not None:
                restante = pausa_hasta - ahora
                if restante <= 0:
                    with self._lock:
                        self.pausado = False
                        self.pausa_hasta = None
                        self.pausa_motivo = ""
                        self.fase = "activo"
                        self._ui_sucio = True
                    print("\\n▶ Pausa terminada. Reanudando publicaciones...")
                    self.actualizar_ui(page, forzar=True)
                    return True
                if ahora - ultimo_aviso >= 30.0:
                    print(
                        f"   ⏳ Pausado — faltan {_formatear_mmss(restante)} para volver... "
                        "('r'=reanudar | 'p 10'=cambiar min | 'q'=salir | 'h'=ayuda)"
                    )
                    ultimo_aviso = ahora
            self.actualizar_ui(page)
            self._tick(page, 0.25)

    def dormir_interrumpible(self, segundos: float, motivo: str = "espera_seguridad", page=None) -> bool:
        """Duerme reaccionando en <0.3s a pausa, reanudar, saltar o detener. Devuelve False si debe salir."""
        fin = time.monotonic() + max(0.0, float(segundos))
        with self._lock:
            self.saltar_espera = False
            self.fase = motivo
            self.espera_hasta = fin
            self.espera_motivo = motivo
            self._ui_sucio = True

        es_tty = False
        try:
            es_tty = bool(sys.stdout.isatty())
        except Exception:
            es_tty = False

        linea_activa = False
        ultimo_seg = -1
        ultimo_log = 0.0

        def _cerrar_linea(mensaje: str = "") -> None:
            nonlocal linea_activa
            if es_tty and linea_activa:
                if mensaje:
                    print(f"\\r{mensaje:<68}", flush=True)
                else:
                    print("\\r" + (" " * 68) + "\\r", end="", flush=True)
                linea_activa = False
            elif mensaje:
                print(mensaje, flush=True)

        while True:
            with self._lock:
                detener = self.detener
                saltar = self.saltar_espera
                pausado = self.pausado
            if detener:
                _cerrar_linea()
                with self._lock:
                    self.espera_hasta = None
                    self._ui_sucio = True
                self.actualizar_ui(page, forzar=True)
                return False
            if pausado:
                _cerrar_linea()
                with self._lock:
                    self.espera_hasta = None
                    self._ui_sucio = True
                ok = self.esperar_si_pausado(page)
                with self._lock:
                    self.fase = "activo"
                    self.saltar_espera = False
                    self._ui_sucio = True
                self.actualizar_ui(page, forzar=True)
                return ok
            if saltar:
                _cerrar_linea("   ⏭ Espera saltada; continuando con la siguiente publicación.")
                with self._lock:
                    self.saltar_espera = False
                    self.espera_hasta = None
                    self.fase = "activo"
                    self._ui_sucio = True
                self.actualizar_ui(page, forzar=True)
                return True

            ahora = time.monotonic()
            restante = fin - ahora
            if restante <= 0:
                break

            seg_rest = max(1, int(math.ceil(restante)))
            if seg_rest != ultimo_seg:
                ultimo_seg = seg_rest
                if es_tty:
                    if motivo == "descanso_tanda":
                        texto = f"   ☕ Descanso entre tandas — faltan {_formatear_mmss(restante)} ({seg_rest}s)..."
                    else:
                        texto = f"   ⏳ Siguiente publicación en {seg_rest}s restante(s)..."
                    print(f"\\r{texto:<68}", end="", flush=True)
                    linea_activa = True
                else:
                    intervalo = 30.0 if motivo == "descanso_tanda" else 5.0
                    if ultimo_log == 0.0 or (ahora - ultimo_log) >= intervalo or seg_rest <= 3:
                        if motivo == "descanso_tanda":
                            print(
                                f"   ☕ Descanso entre tandas — faltan {_formatear_mmss(restante)} "
                                "('s'/'r'=volver antes | 'p 10'=pausar | 'q'=salir | 'h'=ayuda)",
                                flush=True,
                            )
                        else:
                            print(f"   ⏳ Siguiente publicación en {seg_rest}s...", flush=True)
                        ultimo_log = ahora

            self.actualizar_ui(page)
            self._tick(page, min(0.25, restante))

        if motivo == "descanso_tanda":
            _cerrar_linea("   ✓ Descanso finalizado; continuando con la siguiente tanda.")
        else:
            _cerrar_linea("   ✓ Continuando con la siguiente publicación...")

        with self._lock:
            self.espera_hasta = None
            self.fase = "activo"
            self._ui_sucio = True
        self.actualizar_ui(page, forzar=True)
        return True


RECORDATORIO_CONSOLA = (
    "⌨ Comandos: p (pausa) | p 10 (10 min) | r (reanudar) | s (saltar) | "
    "tanda 5 | espera 10 | limite 20 | estado | q (salir) | h (ayuda)"
)


def imprimir_ayuda_consola() -> None:
    print(
        "\\n┌─ Comandos en consola (también tienes el botón flotante en el navegador) ─┐\\n"
        "│  p            -> pausar indefinidamente                                  │\\n"
        "│  p 10         -> pausar 10 minutos y volver solo (ej. p 0.5, p 15)       │\\n"
        "│  r            -> reanudar inmediatamente                                 │\\n"
        "│  s            -> saltar la espera actual                                 │\\n"
        "│  tanda 5      -> pausar cada 5 publicaciones (0 = sin descanso largo)    │\\n"
        "│  espera 10    -> minutos de descanso entre tandas                        │\\n"
        "│  limite 20    -> total de publicaciones de esta sesión (0 = todas)       │\\n"
        "│  estado       -> ver avance y configuración                              │\\n"
        "│  q            -> detener guardando progreso                              │\\n"
        "│  h            -> volver a mostrar esta ayuda                             │\\n"
        "└──────────────────────────────────────────────────────────────────────────┘"
    )


def iniciar_lector_consola(control: ControlEjecucion) -> threading.Thread | None:
    """Inicia un hilo daemon no bloqueante que escucha comandos escritos en la consola de Python."""
    if not sys.stdin or not sys.stdin.isatty():
        return None

    def _bucle() -> None:
        if sys.platform == "win32":
            try:
                import msvcrt
            except ImportError:
                return
            buf: list[str] = []
            while control.consola_activa and not control.detener:
                try:
                    if not msvcrt.kbhit():
                        time.sleep(0.08)
                        continue
                    ch = msvcrt.getwch()
                    if ch in ("\\x00", "\\xe0"):
                        if msvcrt.kbhit():
                            msvcrt.getwch()
                        continue
                    if ch == "\\x03":
                        control.solicitar_detener()
                        break
                    if ch in ("\\r", "\\n"):
                        sys.stdout.write("\\n")
                        sys.stdout.flush()
                        limpio = "".join(buf).strip()
                        buf.clear()
                        if limpio:
                            control.procesar_comando(limpio)
                    elif ch == "\\b":
                        if buf:
                            buf.pop()
                            sys.stdout.write("\\b \\b")
                            sys.stdout.flush()
                    elif ch.isprintable():
                        buf.append(ch)
                        sys.stdout.write(ch)
                        sys.stdout.flush()
                except Exception:
                    break
            return

        import select

        while control.consola_activa and not control.detener:
            try:
                listo, _, _ = select.select([sys.stdin], [], [], 0.2)
            except Exception:
                break
            if not listo:
                continue
            if not control.consola_activa or control.detener:
                break
            try:
                linea = sys.stdin.readline()
            except Exception:
                break
            if not linea:
                break
            limpio = linea.strip()
            if limpio:
                control.procesar_comando(limpio)

    t = threading.Thread(target=_bucle, name="twostock-consola", daemon=True)
    t.start()
    return t


PUERTO_PUENTE_LOCAL = 8765


def _origen_permitido_puente(origin: str) -> bool:
    if not origin:
        return False
    orig = origin.strip().lower()
    if orig.startswith("http://127.0.0.1") or orig.startswith("http://localhost"):
        return True
    if orig.startswith("https://"):
        host = orig[len("https://"):].split("/", 1)[0].split(":", 1)[0]
        if (
            host == "localhost"
            or host.endswith(".github.io")
            or host.endswith(".run.app")
            or host.endswith(".googleusercontent.com")
            or host.endswith(".aistudio.google.com")
        ):
            return True
    return False


def iniciar_servidor_puente(control: ControlEjecucion, puerto: int = PUERTO_PUENTE_LOCAL):
    """Levanta un mini-servidor solo en 127.0.0.1 para sincronizar en vivo con la web TwoStock."""

    class PuenteHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args) -> None:
            return

        def _enviar_cors(self) -> None:
            origin = self.headers.get("Origin", "")
            if _origen_permitido_puente(origin):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Cache-Control", "no-store")

        def _responder_json(self, codigo: int, data: dict) -> None:
            cuerpo = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(codigo)
            self._enviar_cors()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(cuerpo)))
            self.end_headers()
            self.wfile.write(cuerpo)

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self._enviar_cors()
            self.end_headers()

        def do_GET(self) -> None:
            ruta = self.path.split("?", 1)[0].rstrip("/") or "/"
            if ruta in ("/", "/estado"):
                self._responder_json(200, control.estado_puente_dict())
                return
            self._responder_json(404, {"error": "ruta_no_encontrada"})

        def do_POST(self) -> None:
            ruta = self.path.split("?", 1)[0].rstrip("/")
            if ruta != "/accion":
                self._responder_json(404, {"error": "ruta_no_encontrada"})
                return
            try:
                largo = int(self.headers.get("Content-Length") or "0")
            except ValueError:
                largo = 0
            if largo <= 0 or largo > 4096:
                self._responder_json(400, {"error": "payload_invalido"})
                return
            try:
                payload = json.loads(self.rfile.read(largo).decode("utf-8"))
            except Exception:
                self._responder_json(400, {"error": "json_invalido"})
                return
            if not isinstance(payload, dict):
                self._responder_json(400, {"error": "payload_invalido"})
                return
            accion = str(payload.get("action") or "").strip().lower()
            if accion not in ("toggle", "pause", "pause_min", "resume", "skip", "stop"):
                self._responder_json(400, {"error": "accion_no_permitida"})
                return
            estado = control.procesar_accion_ui(payload)
            if isinstance(estado, dict):
                self._responder_json(200, control.estado_puente_dict())
            else:
                self._responder_json(200, control.estado_puente_dict())

    try:
        server = ThreadingHTTPServer(("127.0.0.1", puerto), PuenteHandler)
        server.daemon_threads = True
    except OSError as exc:
        print(f"   ⚠ Puente web local no disponible en 127.0.0.1:{puerto} ({exc}).")
        return None

    hilo = threading.Thread(target=server.serve_forever, name="twostock-puente-web", daemon=True)
    hilo.start()
    print(f"🌐 Puente web local activo en http://127.0.0.1:{puerto} (sincronización en vivo con TwoStock)")
    return server


_SCRIPT_BARRA_CONTROL = r"""() => {
    if (window.__twostockBarMounted) return;
    if (!document.documentElement) return;
    window.__twostockBarMounted = true;

    const host = document.createElement("div");
    host.id = "twostock-ctrl-host";
    host.setAttribute("data-twostock-ui", "1");
    host.style.cssText = "all:initial;position:fixed;top:12px;right:12px;z-index:2147483647;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;";
    const shadow = host.attachShadow({ mode: "open" });

    shadow.innerHTML = [
        '<style>',
        '*{box-sizing:border-box;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;}',
        '.bar{background:rgba(17,18,21,0.96);color:#F4F6F9;border:1px solid #2C313C;border-radius:12px;padding:8px 10px;box-shadow:0 10px 30px rgba(0,0,0,0.45);min-width:250px;max-width:340px;backdrop-filter:blur(8px);}',
        '.bar.paused{border-color:#F59E0B;box-shadow:0 10px 30px rgba(245,158,11,0.22);}',
        '.bar.mini{min-width:auto;padding:5px;}',
        '.top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;}',
        '.dot{width:8px;height:8px;border-radius:99px;background:#34D399;flex-shrink:0;}',
        '.bar.paused .dot{background:#F59E0B;}',
        '.bar.rest .dot{background:#33C6F4;}',
        '.title{font-size:11.5px;font-weight:700;letter-spacing:0.01em;color:#F4F6F9;display:flex;align-items:center;gap:6px;white-space:nowrap;}',
        '.sub{font-size:11px;color:#9BA5B5;font-variant-numeric:tabular-nums;white-space:nowrap;}',
        '.row{display:flex;align-items:center;gap:5px;flex-wrap:wrap;}',
        '.row + .row{margin-top:6px;}',
        '.prog{background:#16181D;border:1px solid #232730;border-radius:9px;padding:7px 9px;margin-bottom:7px;}',
        '.prog-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;font-weight:700;color:#F4F6F9;font-variant-numeric:tabular-nums;}',
        '.prog-track{height:4px;border-radius:99px;background:#232730;overflow:hidden;margin:6px 0;}',
        '.prog-fill{height:100%;width:0%;background:linear-gradient(90deg,#33C6F4,#3E82F7);transition:width .25s ease;}',
        '.prog-stats{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:11px;font-weight:600;font-variant-numeric:tabular-nums;}',
        '.ok{color:#34D399;}',
        '.err{color:#F87171;}',
        '.skip{color:#9BA5B5;}',
        'button{border:1px solid #2C313C;background:#1B1E24;color:#E2E8F0;border-radius:8px;padding:5px 8px;font-size:11.5px;font-weight:600;cursor:pointer;line-height:1.1;transition:background .15s,border-color .15s;}',
        'button:hover{background:#262B35;border-color:#3F4655;}',
        'button.primary{background:linear-gradient(135deg,#33C6F4,#3E82F7);color:#0B0D11;border-color:transparent;}',
        'button.warn{background:#F59E0B;color:#0B0D11;border-color:transparent;}',
        'button.danger{color:#FCA5A5;border-color:rgba(248,113,113,0.35);}',
        'button.danger:hover{background:rgba(239,68,68,0.18);}',
        'button.ghost{padding:3px 6px;font-size:11px;color:#9BA5B5;}',
        'button.chip{padding:4px 7px;font-size:11px;font-weight:600;}',
        'input{width:54px;background:#111215;color:#F4F6F9;border:1px solid #2C313C;border-radius:7px;padding:4px 6px;font-size:11.5px;font-variant-numeric:tabular-nums;}',
        'input:focus{outline:none;border-color:#33C6F4;}',
        '.hidden{display:none !important;}',
        '</style>',
        '<div class="bar" id="ts-bar">',
        '  <div class="top" id="ts-head">',
        '    <div class="title"><span class="dot"></span><span id="ts-state">TwoStock</span></div>',
        '    <div style="display:flex;align-items:center;gap:5px;">',
        '      <span class="sub" id="ts-meta"></span>',
        '      <button type="button" class="ghost" id="ts-min" title="Minimizar">—</button>',
        '    </div>',
        '  </div>',
        '  <div id="ts-body">',
        '    <div class="prog">',
        '      <div class="prog-top">',
        '        <span id="ts-pos">Preparando...</span>',
        '        <span class="sub" id="ts-pct">0%</span>',
        '      </div>',
        '      <div class="prog-track"><div class="prog-fill" id="ts-fill"></div></div>',
        '      <div class="prog-stats">',
        '        <span class="ok" id="ts-ok">✓ 0 exitosas</span>',
        '        <span class="err" id="ts-err">✕ 0 con error</span>',
        '        <span class="skip hidden" id="ts-skip-cnt"></span>',
        '      </div>',
        '    </div>',
        '    <div class="row">',
        '      <button type="button" class="warn" id="ts-toggle" style="flex:1;">⏸ Pausar</button>',
        '      <button type="button" id="ts-skip" title="Saltar espera actual">⏭ Saltar</button>',
        '      <button type="button" class="danger" id="ts-stop" title="Detener guardando progreso">⏹</button>',
        '    </div>',
        '    <div class="row">',
        '      <button type="button" class="chip" data-min="5">5m</button>',
        '      <button type="button" class="chip" data-min="10">10m</button>',
        '      <button type="button" class="chip" data-min="15">15m</button>',
        '      <input type="number" id="ts-mins" min="0.5" max="240" step="0.5" value="10" title="Minutos de pausa" />',
        '      <button type="button" class="chip" id="ts-pause-custom" style="flex:1;">Pausar min</button>',
        '    </div>',
        '  </div>',
        '</div>',
    ].join("");

    const mount = () => {
        if (!document.getElementById("twostock-ctrl-host") && document.body) {
            document.body.appendChild(host);
        }
    };
    if (document.body) mount();
    else document.addEventListener("DOMContentLoaded", mount, { once: true });

    const bar = shadow.getElementById("ts-bar");
    const body = shadow.getElementById("ts-body");
    const head = shadow.getElementById("ts-head");
    const stateEl = shadow.getElementById("ts-state");
    const metaEl = shadow.getElementById("ts-meta");
    const posEl = shadow.getElementById("ts-pos");
    const pctEl = shadow.getElementById("ts-pct");
    const fillEl = shadow.getElementById("ts-fill");
    const okEl = shadow.getElementById("ts-ok");
    const errEl = shadow.getElementById("ts-err");
    const skipCntEl = shadow.getElementById("ts-skip-cnt");
    const toggleBtn = shadow.getElementById("ts-toggle");
    const skipBtn = shadow.getElementById("ts-skip");
    const stopBtn = shadow.getElementById("ts-stop");
    const minBtn = shadow.getElementById("ts-min");
    const minsInput = shadow.getElementById("ts-mins");
    const pauseCustomBtn = shadow.getElementById("ts-pause-custom");

    let mini = false;
    let lastState = { pausado: false, fase: "activo", idx: 0, meta: 0, publicados: 0, errores: 0, omitidos: 0, restante_txt: "" };

    const render = (st) => {
        if (st && typeof st === "object") lastState = st;
        const s = lastState;
        const idx = Number(s.idx || 0);
        const meta = Number(s.meta || 0);
        const pubOk = Number(s.publicados || 0);
        const pubErr = Number(s.errores || 0);
        const pubSkip = Number(s.omitidos || 0);
        const pct = meta > 0 ? Math.min(100, Math.round((idx / meta) * 100)) : 0;

        bar.classList.toggle("paused", !!s.pausado);
        bar.classList.toggle("rest", !s.pausado && (s.fase === "descanso_tanda" || s.fase === "espera_seguridad"));
        bar.classList.toggle("mini", mini);
        body.classList.toggle("hidden", mini);

        if (s.detener || s.fase === "deteniendo") {
            stateEl.textContent = "Deteniendo...";
        } else if (s.pausado) {
            stateEl.textContent = s.restante_txt ? ("Pausado · " + s.restante_txt) : "Pausado";
        } else if (s.fase === "descanso_tanda") {
            stateEl.textContent = s.restante_txt ? ("Descanso · " + s.restante_txt) : "Descanso";
        } else if (s.fase === "espera_seguridad") {
            stateEl.textContent = s.restante_txt ? ("Espera · " + s.restante_txt) : "Esperando";
        } else {
            stateEl.textContent = "Publicando";
        }

        posEl.textContent = meta > 0 ? ("Publicación " + idx + " de " + meta) : "Preparando...";
        pctEl.textContent = meta > 0 ? (pct + "%") : "";
        fillEl.style.width = pct + "%";
        okEl.textContent = "✓ " + pubOk + (pubOk === 1 ? " exitosa" : " exitosas");
        errEl.textContent = "✕ " + pubErr + " con error";
        if (pubSkip > 0) {
            skipCntEl.textContent = "⏭ " + pubSkip + (pubSkip === 1 ? " omitida" : " omitidas");
            skipCntEl.classList.remove("hidden");
        } else {
            skipCntEl.classList.add("hidden");
        }

        metaEl.textContent = mini && meta > 0 ? (idx + "/" + meta + " · ✓" + pubOk + " ✕" + pubErr) : "";
        toggleBtn.textContent = s.pausado ? "▶ Reanudar" : "⏸ Pausar";
        toggleBtn.className = s.pausado ? "primary" : "warn";
        minBtn.textContent = mini ? "+" : "—";
        head.style.marginBottom = mini ? "0" : "6px";
    };

    const callCtrl = async (payload) => {
        try {
            if (typeof window.twostock_ctrl === "function") {
                const st = await window.twostock_ctrl(payload);
                render(st);
            }
        } catch (err) {
            console.warn("TwoStock ctrl error", err);
        }
    };

    window.__twostockUpdateBar = render;
    toggleBtn.addEventListener("click", () => callCtrl({ action: "toggle" }));
    skipBtn.addEventListener("click", () => callCtrl({ action: "skip" }));
    stopBtn.addEventListener("click", () => callCtrl({ action: "stop" }));
    minBtn.addEventListener("click", () => { mini = !mini; render(); });
    shadow.querySelectorAll("button[data-min]").forEach((btn) => {
        btn.addEventListener("click", () => callCtrl({ action: "pause", minutes: parseFloat(btn.getAttribute("data-min") || "5") }));
    });
    pauseCustomBtn.addEventListener("click", () => {
        const val = parseFloat(String(minsInput.value || "10").replace(",", "."));
        callCtrl({ action: "pause", minutes: Number.isFinite(val) && val > 0 ? val : 10 });
    });
    render(lastState);
}"""


def instalar_panel_control(context, page, control: ControlEjecucion) -> None:
    """Inyecta el botón flotante de Pausa/Reanudar en todas las páginas de Facebook."""
    try:
        context.expose_function("twostock_ctrl", control.procesar_accion_ui)
    except Exception:
        pass
    script_wrap = f"({_SCRIPT_BARRA_CONTROL})();"
    try:
        context.add_init_script(script_wrap)
    except Exception:
        pass
    try:
        page.evaluate(_SCRIPT_BARRA_CONTROL)
    except Exception:
        pass
    control.actualizar_ui(page, forzar=True)


def preguntar_plan_publicacion(total_pendientes: int, limite_def: int, tanda_def: int, pausa_min_def: float) -> tuple[int, int, float]:
    """Preguntas rápidas opcionales al iniciar (ENTER mantiene los valores actuales)."""
    lim_txt = f"{limite_def}" if limite_def > 0 else f"todas ({total_pendientes})"
    print("\\n🗓 Planifica esta sesión (pulsa ENTER para usar el valor entre corchetes):")

    try:
        r_lim = input(
            f"   1) ¿Cuántas publicaciones en total? [ENTER = {lim_txt}, 0 = todas]: "
        ).strip()
        limite = int(r_lim) if r_lim.isdigit() else limite_def
    except (ValueError, EOFError):
        limite = limite_def

    try:
        r_tanda = input(
            f"   2) ¿Pausar cada cuántas publicaciones? [ENTER = {tanda_def}, 0 = sin pausas largas]: "
        ).strip()
        cada_cuantas = int(r_tanda) if r_tanda.isdigit() else tanda_def
    except (ValueError, EOFError):
        cada_cuantas = tanda_def

    pausa_min = pausa_min_def
    if cada_cuantas > 0:
        try:
            r_min = input(
                f"   3) ¿Cuántos minutos pausar antes de volver? [ENTER = {_formatear_min(pausa_min_def)}]: "
            ).strip().replace(",", ".")
            if r_min:
                val = float(r_min)
                if val > 0:
                    pausa_min = val
        except (ValueError, EOFError):
            pausa_min = pausa_min_def

    return max(0, limite), max(0, cada_cuantas), max(0.1, pausa_min)


def preguntar_marca_interactiva(todos: list[dict], registro: dict) -> str:
    """Si hay varias marcas con pendientes y no se indicó filtro, permite elegir una al iniciar."""
    conteo: dict[str, int] = {}
    for p in todos:
        if registro.get(p["key"], {}).get("estado") != "publicado" and len(p["fotos"]) > 0:
            m = str(p.get("marca") or "GENERAL").strip().upper()
            conteo[m] = conteo.get(m, 0) + 1
    marcas = sorted(conteo.items(), key=lambda kv: (-kv[1], kv[0]))
    if len(marcas) <= 1:
        return ""
    total = sum(v for _, v in marcas)
    print("\\n🏷 Marcas con carpetas pendientes (con fotos):")
    print(f"   [0] TODAS las marcas ({total} pendientes)")
    for i, (m, cant) in enumerate(marcas, start=1):
        print(f"   [{i}] {m} ({cant} pendientes)")
    try:
        resp = input("   Elige número, nombre (ej. CUMMINS) o pulsa ENTER para TODAS: ").strip()
    except (EOFError, KeyboardInterrupt):
        return ""
    if not resp or resp == "0":
        return ""
    if resp.isdigit():
        idx = int(resp)
        if 1 <= idx <= len(marcas):
            return marcas[idx - 1][0]
    return resp.upper()



def leer_arg(args: list[str], bandera: str) -> str | None:
    for i, a in enumerate(args):
        if a == bandera and i + 1 < len(args):
            return args[i + 1]
        if a.startswith(bandera + "="):
            return a.split("=", 1)[1]
    return None


def cargar_registro() -> dict:
    if not ARCHIVO_REGISTRO.is_file():
        return {}
    try:
        data = json.loads(ARCHIVO_REGISTRO.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def guardar_registro(registro: dict) -> None:
    ARCHIVO_REGISTRO.write_text(
        json.dumps(registro, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def extraer_numero(valor) -> float | None:
    if valor is None or valor == "":
        return None
    if isinstance(valor, (int, float)):
        return float(valor)
    limpio = str(valor).strip().replace("$", "").replace(" ", "")
    m_num = re.search(r"\\d[\\d.,]*", limpio)
    if not m_num:
        return None
    txt = m_num.group(0)
    last_comma = txt.rfind(",")
    last_dot = txt.rfind(".")
    if last_comma != -1 and last_dot != -1:
        if last_comma > last_dot:
            txt = txt.replace(".", "").replace(",", ".")
        else:
            txt = txt.replace(",", "")
    elif last_comma != -1:
        if re.search(r",\\d{1,2}$", txt):
            parts = txt.rsplit(",", 1)
            txt = parts[0].replace(",", "") + "." + parts[1]
        else:
            txt = txt.replace(",", "")
    elif last_dot != -1 and re.search(r"\\.\\d{3}$", txt):
        txt = txt.replace(".", "")
    try:
        return float(txt)
    except ValueError:
        return None


def formatear_precio_fb(valor: float) -> str:
    if REDONDEAR_PRECIO:
        return str(max(1, round(valor)))
    txt = f"{valor:.2f}"
    return txt[:-3] if txt.endswith(".00") else txt


def parsear_info_txt(ruta: Path) -> dict:
    datos: dict = {}
    try:
        lineas = ruta.read_text(encoding="utf-8").splitlines()
    except OSError:
        return datos
    for linea in lineas:
        if ":" not in linea:
            continue
        clave, valor = linea.split(":", 1)
        c = clave.strip().upper()
        v = valor.strip()
        if c == "TITULO":
            datos["titulo"] = v
        elif c == "MARCA":
            datos["marca"] = v
        elif c == "CODIGO":
            datos["codigo"] = v
        elif "PRECIO 1 ($ COSTO)" in c:
            datos["precio_1_dolares"] = extraer_numero(v)
        elif "PRECIO 1 ($ VENTA)" in c:
            datos["precio_1_venta_usd"] = extraer_numero(v)
        elif "PRECIO 2 (BS COSTO)" in c:
            datos["precio_2_bolivares"] = extraer_numero(v)
        elif "PRECIO 2 (BS VENTA)" in c:
            datos["precio_2_venta_bs"] = extraer_numero(v)
    return datos


def cargar_publicacion_carpeta(carpeta: Path, base: Path) -> dict | None:
    fotos = sorted(
        p for p in carpeta.iterdir()
        if (
            p.is_file()
            and p.suffix.lower() in EXT_IMAGENES
            and p.name.lower() != FOTO_CIERRE_NOMBRE.lower()
            and not p.stem.lower().startswith("foto_cierre")
        )
    )
    datos_json = carpeta / "datos.json"
    info_txt = carpeta / "info.txt"

    if not datos_json.is_file() and not info_txt.is_file():
        return None

    datos: dict = {}
    if datos_json.is_file():
        try:
            datos = json.loads(datos_json.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            datos = {}

    if not datos and info_txt.is_file():
        datos = parsear_info_txt(info_txt)

    titulo = str(datos.get("titulo") or datos.get("item") or carpeta.name).strip()
    marca = str(datos.get("marca") or carpeta.parent.name).strip()
    codigo = str(datos.get("codigo") or "").strip()

    precio_costo = extraer_numero(datos.get("precio_1_dolares"))
    raw_venta = datos.get("precio_1_venta_usd")
    if raw_venta is None:
        raw_venta = datos.get("precio_usd_venta")
    precio_venta = extraer_numero(raw_venta)
    if precio_venta is None and precio_costo is not None:
        precio_venta = round(precio_costo * FACTOR_VENTA, 2)

    precio_elegido = (
        precio_costo if MODO_PRECIO == "costo" and precio_costo is not None else precio_venta
    )
    if precio_elegido is None:
        precio_elegido = precio_costo if precio_costo is not None else 0.0

    titulo_limpio = (titulo or "").strip()
    if marca:
        titulo_limpio = re.sub(
            rf"\\s*[\\(\\[]\\s*{re.escape(marca.strip())}\\s*[\\)\\]]",
            "",
            titulo_limpio,
            flags=re.IGNORECASE,
        ).strip()

    formato_tit = FORMATO_TITULO_FB
    if formato_tit == "sin_marca":
        titulo_fb = titulo_limpio
    elif formato_tit == "codigo":
        base_tit = (
            f"{titulo_limpio} {marca}"
            if marca and marca.upper() not in titulo_limpio.upper()
            else titulo_limpio
        )
        titulo_fb = (
            f"{base_tit} - {codigo}"
            if codigo and codigo.upper() not in base_tit.upper()
            else base_tit
        )
    else:
        titulo_fb = (
            f"{titulo_limpio} {marca}"
            if marca and marca.upper() not in titulo_limpio.upper()
            else titulo_limpio
        )
    titulo_fb = re.sub(r"\\s+", " ", titulo_fb)[:95].strip()

    partes_desc = [titulo_fb]
    if marca:
        partes_desc.append(f"Marca: {marca}")
    if codigo:
        partes_desc.append(f"Código: {codigo}")
    if NOTA_PUBLICACION:
        partes_desc.append("")
        partes_desc.append(NOTA_PUBLICACION)

    rel_key = str(carpeta.relative_to(base)).replace("\\\\", "/")
    return {
        "key": rel_key,
        "carpeta": carpeta,
        "marca": marca,
        "codigo": codigo,
        "titulo": titulo_fb,
        "precio": precio_elegido,
        "precio_fb": formatear_precio_fb(precio_elegido) if precio_elegido > 0 else "",
        "descripcion": "\\n".join(partes_desc),
        "fotos": fotos,
    }


def contiene_publicaciones_directas(carpeta: Path) -> bool:
    if not carpeta.is_dir():
        return False
    for marcador in ("datos.json", "info.txt"):
        for archivo in carpeta.rglob(marcador):
            try:
                rel_parts = set(archivo.relative_to(carpeta).parts)
            except ValueError:
                continue
            if not (rel_parts & CARPETAS_INTERNAS):
                return True
    return False


def resolver_carpeta_origen(carpeta_arg: str | None) -> Path:
    if carpeta_arg:
        return Path(carpeta_arg)

    nombre_objetivo = CARPETA_ORIGEN.name.lower()
    cwd = Path.cwd().resolve()

    # 1) Modo principal: el script está guardado y se ejecuta DENTRO de "publicaciones por publicar"
    if SCRIPT_DIR.name.lower() == nombre_objetivo:
        return SCRIPT_DIR
    if cwd.name.lower() == nombre_objetivo:
        return cwd

    # 2) Compatibilidad: el script está en la carpeta padre junto a "publicaciones por publicar/"
    sub_script = SCRIPT_DIR / CARPETA_ORIGEN
    if sub_script.is_dir():
        return sub_script
    if CARPETA_ORIGEN.is_dir():
        return CARPETA_ORIGEN.resolve()

    # 3) Si el usuario renombró la carpeta pero colocó el .py directamente dentro de ella
    if contiene_publicaciones_directas(SCRIPT_DIR):
        return SCRIPT_DIR
    if contiene_publicaciones_directas(cwd):
        return cwd

    return sub_script


def descubrir_carpetas(base: Path, filtro_marca: str) -> list[dict]:
    if not base.is_dir():
        raise FileNotFoundError(
            f"No existe la carpeta de origen: {base.resolve()}. "
            "Coloca este script dentro de la carpeta creada en el Paso 4 "
            f"('{CARPETA_ORIGEN.name}')."
        )

    candidatas: set[Path] = set()
    for marcador in ("datos.json", "info.txt"):
        for archivo in base.rglob(marcador):
            try:
                rel_parts = set(archivo.relative_to(base).parts)
            except ValueError:
                continue
            if rel_parts & CARPETAS_INTERNAS:
                continue
            candidatas.add(archivo.parent)

    filtros = {f.strip().upper() for f in (filtro_marca or "").split(",") if f.strip()}
    items: list[dict] = []
    for carpeta in sorted(candidatas, key=lambda p: str(p).lower()):
        pub = cargar_publicacion_carpeta(carpeta, base)
        if not pub:
            continue
        if filtros and "TODAS" not in filtros:
            marca_up = pub["marca"].upper()
            partes_ruta = {p.upper() for p in pub["key"].split("/")}
            if marca_up not in filtros and not (filtros & partes_ruta):
                continue
        items.append(pub)

    # Desambiguar títulos idénticos en la misma tanda para evitar alertas de duplicado en Facebook
    conteo_titulos: dict[str, int] = {}
    for p in items:
        clave_t = normalizar_texto(p["titulo"])
        conteo_titulos[clave_t] = conteo_titulos.get(clave_t, 0) + 1
    for p in items:
        clave_t = normalizar_texto(p["titulo"])
        if conteo_titulos.get(clave_t, 0) > 1 and p.get("codigo"):
            cod = str(p["codigo"]).strip()
            if cod.upper() not in p["titulo"].upper():
                nuevo_t = f"{p['titulo']} {cod}"
                p["titulo"] = nuevo_t[:95].strip()

    return items


def obtener_foto_cierre(base_dir: Path | None = None, tmp_dir: Path | None = None) -> Path | None:
    """Devuelve la imagen final obligatoria (personalizada en carpeta o embebida en este script)."""
    candidatos_dir = [SCRIPT_DIR]
    if base_dir is not None and base_dir.resolve() != SCRIPT_DIR.resolve():
        candidatos_dir.append(base_dir)

    nombres_personalizados = (FOTO_CIERRE_NOMBRE, "foto_cierre", "foto_final")
    for carpeta in candidatos_dir:
        exacto = carpeta / FOTO_CIERRE_NOMBRE
        if exacto.is_file() and exacto.stat().st_size > 0:
            return exacto
        if carpeta.is_dir():
            for archivo in sorted(carpeta.iterdir()):
                if (
                    archivo.is_file()
                    and archivo.suffix.lower() in EXT_IMAGENES
                    and archivo.stem.lower() in nombres_personalizados
                    and archivo.stat().st_size > 0
                ):
                    return archivo

    if not FOTO_CIERRE_BASE64:
        return None

    try:
        contenido = base64.b64decode(FOTO_CIERRE_BASE64)
    except Exception as exc:
        print(f"   ⚠ No se pudo decodificar la foto final embebida: {exc}")
        return None

    destinos = [SCRIPT_DIR / FOTO_CIERRE_NOMBRE]
    if tmp_dir is not None:
        destinos.append(tmp_dir / FOTO_CIERRE_NOMBRE)

    for destino in destinos:
        try:
            destino.write_bytes(contenido)
            if destino.is_file() and destino.stat().st_size > 0:
                return destino
        except OSError:
            continue
    return None


def preparar_fotos_compatibles(
    fotos: list[Path],
    tmp_dir: Path,
    foto_cierre: Path | None = None,
) -> list[str]:
    """Convierte .webp a .jpg si Pillow está instalado y añade la foto final al último lugar (máx. 10)."""
    try:
        from PIL import Image
        tiene_pil = True
    except ImportError:
        tiene_pil = False

    tiene_cierre = foto_cierre is not None and foto_cierre.is_file()
    limite_producto = 9 if tiene_cierre else 10
    cierre_res = str(foto_cierre.resolve()) if tiene_cierre and foto_cierre is not None else None

    rutas: list[str] = []
    webp_sin_pil = 0
    for idx, foto in enumerate(fotos[:limite_producto], start=1):
        if cierre_res and str(foto.resolve()) == cierre_res:
            continue
        if foto.suffix.lower() == ".webp":
            if tiene_pil:
                salida = tmp_dir / f"fb_foto_{idx:02d}.jpg"
                try:
                    with Image.open(foto) as im:
                        im.convert("RGB").save(salida, "JPEG", quality=95, subsampling=0)
                    rutas.append(str(salida))
                    continue
                except OSError:
                    pass
            else:
                webp_sin_pil += 1
        rutas.append(str(foto.resolve()))

    if webp_sin_pil > 0:
        print(
            f"   ⚠ Hay {webp_sin_pil} foto(s) .webp y falta Pillow; Facebook puede rechazarlas y dejar solo 1 foto. "
            "Instala con: pip install pillow"
        )

    if cierre_res and cierre_res not in rutas:
        rutas.append(cierre_res)
    return rutas


def _buscar_input_fotos_fb(page):
    """Prioriza el input de imágenes que permite múltiples archivos (multiple)."""
    for sel in (
        'input[type="file"][accept*="image"][multiple]',
        'input[type="file"][multiple]',
        'input[type="file"][accept*="image"]',
    ):
        loc = page.locator(sel)
        try:
            cnt = loc.count()
        except Exception:
            continue
        if cnt > 0:
            return loc.first, ("multiple" in sel)
    return None, False


def _contar_fotos_subidas_fb(page) -> int:
    """Cuenta cuántas fotos/miniaturas reales muestra Facebook Marketplace en el formulario."""
    try:
        res = page.evaluate(
            r"""() => {
                // 1) Texto explícito tipo "Fotos · 5 / 10" o "Photos · 5 / 10"
                const texto = document.body?.innerText || "";
                const m = texto.match(/(?:Fotos|Photos)\\s*[·•:\\-]?\\s*(\\d+)\\s*\\/\\s*10/i);
                if (m) return parseInt(m[1], 10);
                // 2) Botones de eliminar foto ("Eliminar foto", "Remove photo", etc.)
                const btns = [...document.querySelectorAll('[aria-label]')].filter(el => {
                    if (el.closest('[data-twostock-ui]')) return false;
                    const a = (el.getAttribute('aria-label') || '').toLowerCase();
                    return a.includes('eliminar foto') || a.includes('quitar foto') || a.includes('remove photo') || a.includes('delete photo');
                });
                return btns.length;
            }"""
        )
        return int(res or 0)
    except Exception:
        return 0


def subir_fotos_fb(page, rutas_fotos: list[str], cantidad_producto: int, tiene_cierre: bool, control=None) -> int:
    """Sube todas las fotos priorizando input[multiple]; si FB solo acepta 1, reintenta una por una."""
    input_fotos, es_multiple = _buscar_input_fotos_fb(page)
    if input_fotos is None:
        print("   ⚠ No se encontró el campo de subida de fotos en Facebook.")
        return 0

    esperadas = len(rutas_fotos)
    detalle_cierre = f" ({cantidad_producto} producto + 1 cierre)" if tiene_cierre else f" ({cantidad_producto} producto)"

    if es_multiple or esperadas == 1:
        input_fotos.set_input_files(rutas_fotos, timeout=15000)
        pausa_humana(2.2, 3.2, page=page, control=control)
        detectadas = _contar_fotos_subidas_fb(page)
        if detectadas >= esperadas or esperadas == 1:
            print(f"   📷 {esperadas} fotos cargadas{detalle_cierre}")
            return esperadas
        # Si FB solo tomó 1 o menos de las esperadas, esperar un poco más por conexión lenta
        pausa_humana(1.5, 2.2, page=page, control=control)
        detectadas = _contar_fotos_subidas_fb(page)
        if detectadas >= esperadas:
            print(f"   📷 {esperadas} fotos cargadas{detalle_cierre}")
            return esperadas
        # Si efectivamente se quedó en 1 (o menos), reintentar subir las faltantes una por una
        if detectadas > 0:
            inicio = detectadas
            print(f"   ℹ Facebook solo mostró {detectadas} de {esperadas} fotos; enviando las restantes una por una...")
        else:
            print(f"   📷 {esperadas} fotos enviadas{detalle_cierre}")
            return esperadas
    else:
        inicio = 0
        print(f"   ℹ El selector de fotos no marcó 'multiple'; subiendo {esperadas} fotos una por una...")

    for ruta in rutas_fotos[inicio:]:
        inp, _ = _buscar_input_fotos_fb(page)
        if inp is None:
            break
        try:
            inp.set_input_files([ruta], timeout=15000)
            pausa_humana(0.9, 1.5, page=page, control=control)
        except Exception as exc:
            print(f"   ⚠ No se pudo añadir {Path(ruta).name}: {exc}")
            break

    finales = _contar_fotos_subidas_fb(page)
    if finales > 0:
        print(f"   📷 {finales} de {esperadas} fotos confirmadas en Facebook{detalle_cierre}")
        return finales
    print(f"   📷 {esperadas} fotos enviadas{detalle_cierre}")
    return esperadas


def pausa_humana(a: float = 0.7, b: float = 1.6, page=None, control: ControlEjecucion | None = None) -> None:
    dur = random.uniform(a, b)
    if page is not None and control is not None:
        fin = time.monotonic() + dur
        while time.monotonic() < fin:
            if control.detener or control.pausado:
                return
            control._tick(page, min(0.25, max(0.05, fin - time.monotonic())))
        return
    time.sleep(dur)


def localizar_primero(page, selectores: list[str], timeout_ms: int = 8000):
    fin = time.time() + (timeout_ms / 1000.0)
    while time.time() < fin:
        for sel in selectores:
            loc = page.locator(sel)
            try:
                if loc.count() > 0 and loc.first.is_visible():
                    return loc.first
            except Exception:
                continue
        time.sleep(0.35)
    return None


def llenar_campo(page, selectores: list[str], valor: str, nombre: str) -> bool:
    if not valor:
        return True
    campo = localizar_primero(page, selectores, timeout_ms=7000)
    if not campo:
        print(f"   ⚠ No se encontró el campo '{nombre}'. Complétalo manualmente.")
        return False
    campo.click()
    pausa_humana(0.25, 0.5)
    campo.fill(valor)
    pausa_humana(0.4, 0.9)
    return True


def normalizar_texto(texto: str) -> str:
    sin_tildes = "".join(
        ch for ch in unicodedata.normalize("NFKD", texto or "")
        if not unicodedata.combining(ch)
    )
    return re.sub(r"\\s+", " ", sin_tildes).strip().lower()


def _dedup_textos(textos: list[str]) -> list[str]:
    vistos: set[str] = set()
    salida: list[str] = []
    for t in textos:
        limpio = (t or "").strip()
        clave = normalizar_texto(limpio)
        if not clave or clave in vistos:
            continue
        vistos.add(clave)
        salida.append(limpio)
    return salida


def _buscar_y_cliquear_opcion(page, textos_objetivo: list[str], nombre_menu: str, mostrar_muestras: bool = True) -> bool:
    """Busca la opción en menús/listas/diálogos flotantes de Facebook sin bloquear 30s."""
    objetivos_norm = [(t, normalizar_texto(t)) for t in textos_objetivo]

    # Contenedores típicos de dropdowns de Facebook Marketplace (Comet UI)
    selectores_opciones = [
        'div[role="listbox"] [role="option"]',
        '[role="option"]',
        'div[role="menu"] [role="menuitem"]',
        'div[role="menu"] [role="menuitemradio"]',
        'div[role="dialog"] [role="option"]',
        'div[role="dialog"] [role="menuitem"]',
        'div[role="dialog"] [role="button"]',
        'div[role="listbox"] div[tabindex]',
        'div[role="listbox"] span',
    ]

    def intentar_clic() -> tuple[bool, list[str]]:
        muestras: list[str] = []
        # Primero buscamos coincidencia exacta normalizada, luego por subcadena
        for modo in ("exacta", "parcial"):
            for sel in selectores_opciones:
                loc = page.locator(sel)
                try:
                    total = min(loc.count(), 120)
                except Exception:
                    continue
                for i in range(total):
                    el = loc.nth(i)
                    try:
                        if not el.is_visible():
                            continue
                        # Ignorar la barra flotante de TwoStock
                        try:
                            en_ui = el.evaluate("node => !!node.closest('[data-twostock-ui]')")
                            if en_ui:
                                continue
                        except Exception:
                            pass
                        raw_txt = (el.inner_text(timeout=800) or "").strip()
                        if not raw_txt or len(raw_txt) > 90:
                            continue
                        # Tomar la primera línea si la opción tiene subtítulo
                        primera_linea = raw_txt.splitlines()[0].strip()
                        txt_norm = normalizar_texto(raw_txt)
                        linea_norm = normalizar_texto(primera_linea)
                        if not txt_norm or txt_norm in (
                            "categoria", "category", "estado", "condicion", "condition",
                            "estado del articulo", "siguiente", "next", "cerrar", "close",
                            "atras", "back",
                        ):
                            continue
                        if modo == "exacta" and len(muestras) < 12 and primera_linea not in muestras:
                            muestras.append(primera_linea)

                        for _orig, obj_norm in objetivos_norm:
                            coincide = (
                                (txt_norm == obj_norm or linea_norm == obj_norm)
                                if modo == "exacta"
                                else (len(obj_norm) >= 3 and (obj_norm in linea_norm or obj_norm in txt_norm))
                            )
                            if coincide:
                                try:
                                    el.evaluate("node => node.scrollIntoView({ block: 'center', behavior: 'instant' })")
                                except Exception:
                                    pass
                                try:
                                    el.click(timeout=3000)
                                    print(f"   ✓ {nombre_menu}: {primera_linea}")
                                    pausa_humana(0.7, 1.3)
                                    return True, muestras
                                except Exception:
                                    try:
                                        el.click(force=True, timeout=2500)
                                        print(f"   ✓ {nombre_menu}: {primera_linea}")
                                        pausa_humana(0.7, 1.3)
                                        return True, muestras
                                    except Exception:
                                        try:
                                            el.evaluate("node => node.click()")
                                            print(f"   ✓ {nombre_menu}: {primera_linea}")
                                            pausa_humana(0.7, 1.3)
                                            return True, muestras
                                        except Exception:
                                            continue
                    except Exception:
                        continue
        return False, muestras

    muestras: list[str] = []
    # Reintentar brevemente por si el portal del menú tarda en montarse tras abrirlo
    for intento in range(3):
        ok, nuevas = intentar_clic()
        if ok:
            return True
        for m in nuevas:
            if m not in muestras and len(muestras) < 12:
                muestras.append(m)
        if intento < 2:
            time.sleep(0.45)

    # Segundo intento desplazando la lista flotante hacia abajo por si la opción está oculta
    for contenedor_sel in ('div[role="listbox"]', 'div[role="dialog"]', 'div[role="menu"]'):
        cont = page.locator(contenedor_sel).last
        try:
            if cont.count() > 0 and cont.is_visible():
                for _paso in range(2):
                    cont.evaluate("el => { el.scrollTop = Math.min(el.scrollHeight, el.scrollTop + 450); }")
                    pausa_humana(0.35, 0.6)
                    ok, mas = intentar_clic()
                    if ok:
                        return True
                    for m in mas:
                        if m not in muestras and len(muestras) < 12:
                            muestras.append(m)
        except Exception:
            continue

    if mostrar_muestras and muestras:
        print(f"   ℹ Opciones visibles en '{nombre_menu}': {', '.join(muestras[:8])}")
    return False


def _marcar_menu_por_texto_js(page, etiquetas_norm: list[str], attr_nombre: str) -> bool:
    """Busca en el DOM el combobox/dropdown cuya etiqueta visible coincide con alguna de etiquetas_norm."""
    try:
        encontrado = page.evaluate(
            r"""([etiquetas, attrNombre]) => {
                document.querySelectorAll('[' + attrNombre + ']').forEach(el => el.removeAttribute(attrNombre));
                const norm = (s) => (s || '').normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').replace(/\\s+/g, ' ').trim().toLowerCase();
                const esVisible = (el) => {
                    if (!el || el.closest('[data-twostock-ui]')) return false;
                    const r = el.getBoundingClientRect();
                    const st = getComputedStyle(el);
                    return r.width > 20 && r.height > 16 && st.visibility !== 'hidden' && st.display !== 'none' && parseFloat(st.opacity || '1') > 0;
                };
                const coincide = (txt) => {
                    if (!txt || txt.length > 60) return false;
                    if (txt.includes('publicacion') || txt.includes('anuncio') || txt.includes('envio')) return false;
                    return etiquetas.some(e => txt === e || txt.startsWith(e + ' ') || txt.startsWith(e + '\\n') || txt.includes(e));
                };
                const candidatos = [...document.querySelectorAll('[role="combobox"], [aria-haspopup="listbox"], [aria-haspopup="menu"], select, label, [role="button"]')].filter(esVisible);
                // Prioridad 1: combobox / haspopup / select
                const ordenados = candidatos.sort((a, b) => {
                    const score = (el) => {
                        if (el.matches('[role="combobox"], [aria-haspopup="listbox"], [aria-haspopup="menu"]')) return 0;
                        if (el.tagName === 'SELECT') return 1;
                        if (el.tagName === 'LABEL') return 2;
                        return 3;
                    };
                    return score(a) - score(b);
                });
                for (const el of ordenados) {
                    const aria = norm(el.getAttribute('aria-label') || '');
                    const txt = norm(el.innerText || el.textContent || '');
                    const firstLine = norm((el.innerText || '').split('\\n')[0] || '');
                    if (coincide(aria) || coincide(firstLine) || coincide(txt)) {
                        const interno = el.matches('label')
                            ? (el.querySelector('[role="combobox"], [aria-haspopup="listbox"], [aria-haspopup="menu"], select, [role="button"]') || el)
                            : el;
                        interno.setAttribute(attrNombre, '1');
                        return true;
                    }
                }
                return false;
            }""",
            [etiquetas_norm, attr_nombre],
        )
        return bool(encontrado)
    except Exception:
        return False


def _abrir_combo_y_elegir(page, combo, objetivos: list[str], nombre: str, mostrar_muestras: bool = True) -> bool:
    """Abre un menú desplegable (incluyendo <select> nativo) y selecciona una opción."""
    try:
        combo.evaluate("node => node.scrollIntoView({ block: 'center', behavior: 'instant' })")
        time.sleep(0.25)
    except Exception:
        try:
            combo.scroll_into_view_if_needed(timeout=2500)
        except Exception:
            pass

    # Si es un <select> HTML nativo
    try:
        tag = (combo.evaluate("node => node.tagName") or "").upper()
    except Exception:
        tag = ""
    if tag == "SELECT":
        for obj in objetivos:
            try:
                combo.select_option(label=obj, timeout=2500)
                print(f"   ✓ {nombre}: {obj}")
                pausa_humana(0.5, 0.9)
                return True
            except Exception:
                continue

    # Intentar enfocar el control interactivo interno si nos pasaron un <label> contenedor
    objetivo_clic = combo
    if tag == "LABEL":
        try:
            interno = combo.locator('[role="combobox"], [aria-haspopup="listbox"], [aria-haspopup="menu"], select').first
            if interno.count() > 0 and interno.is_visible():
                objetivo_clic = interno
        except Exception:
            pass

    metodos = ("click", "mouse", "force")
    for idx_m, metodo in enumerate(metodos):
        try:
            if metodo == "click":
                objetivo_clic.click(timeout=3500)
            elif metodo == "mouse":
                box = objetivo_clic.bounding_box()
                if not box or box["width"] <= 0 or box["height"] <= 0:
                    continue
                cx = box["x"] + box["width"] / 2.0
                cy = box["y"] + box["height"] / 2.0
                page.mouse.move(cx, cy, steps=4)
                page.mouse.click(cx, cy)
            else:
                objetivo_clic.click(force=True, timeout=2500)
        except Exception:
            continue

        pausa_humana(0.65, 1.05)
        if _buscar_y_cliquear_opcion(page, objetivos, nombre, mostrar_muestras=(mostrar_muestras and idx_m == len(metodos) - 1)):
            return True

        # Si el menú quedó abierto con input de búsqueda, intentar filtrar
        try:
            es_editable = combo.evaluate(
                "el => el.tagName === 'INPUT' || el.querySelector?.('input') !== null"
            )
        except Exception:
            es_editable = False
        if es_editable:
            try:
                input_interno = combo if combo.evaluate("el => el.tagName === 'INPUT'") else combo.locator("input").first
                for termino in objetivos[:3]:
                    try:
                        input_interno.fill(termino, timeout=2500)
                        pausa_humana(0.55, 0.9)
                        if _buscar_y_cliquear_opcion(page, objetivos, nombre, mostrar_muestras=False):
                            return True
                    except Exception:
                        continue
            except Exception:
                pass

        # Solo cerrar y probar siguiente método si no parece haberse abierto ya ningún listbox/option
        try:
            hay_popup = page.locator('div[role="listbox"]:visible, div[role="menu"]:visible, [role="option"]:visible').count() > 0
        except Exception:
            hay_popup = False
        if hay_popup and idx_m == 0:
            # El popup sí abrió pero la opción no coincidió; no vale la pena volver a hacer clic para cerrarlo
            break
        try:
            page.keyboard.press("Escape")
            time.sleep(0.25)
        except Exception:
            pass

    return False


def elegir_opcion_menu(
    page,
    selectores_menu: list[str],
    textos_objetivo: list[str],
    nombre: str,
    etiquetas_fallback: list[str] | None = None,
    silencioso_si_falla: bool = False,
) -> bool:
    objetivos = _dedup_textos(textos_objetivo)
    combo = localizar_primero(page, selectores_menu, timeout_ms=6500)
    if combo and _abrir_combo_y_elegir(page, combo, objetivos, nombre, mostrar_muestras=True):
        return True

    # Respaldo por escaneo DOM cuando Facebook cambia el envoltorio del menú
    etiquetas = etiquetas_fallback or [normalizar_texto(nombre)]
    attr_tmp = "data-twostock-menu-tmp"
    if _marcar_menu_por_texto_js(page, etiquetas, attr_tmp):
        combo_js = page.locator(f'[{attr_tmp}="1"]').first
        if _abrir_combo_y_elegir(page, combo_js, objetivos, nombre, mostrar_muestras=True):
            return True

    try:
        page.keyboard.press("Escape")
    except Exception:
        pass
    if not silencioso_si_falla:
        if not combo:
            print(f"   ⚠ No se encontró el menú '{nombre}'. Selecciónalo manualmente.")
        else:
            print(f"   ⚠ No se pudo auto-elegir '{nombre}' ({objetivos[0]}). Elígelo manualmente y continúa.")
    return False


def marcar_preferencias_entrega(page, silencioso_si_no_hay: bool = False) -> int:
    """Marca las 3 casillas de 'Preferencias de entrega' en Facebook Marketplace."""
    objetivos = [
        ("Encuentro en un lugar público", ["encuentro en un lugar publico", "public meetup"]),
        ("Retiro en la puerta", ["retiro en la puerta", "door pickup"]),
        ("Entrega en la puerta", ["entrega en la puerta", "door dropoff"]),
    ]
    marcadas = 0
    encontradas = 0

    casillas = page.locator('input[type="checkbox"], [role="checkbox"]')
    try:
        total = min(casillas.count(), 40)
    except Exception:
        total = 0

    for i in range(total):
        cb = casillas.nth(i)
        try:
            # Sube hasta el contenedor más grande que contenga exactamente 1 casilla
            texto_fila = cb.evaluate(
                r"""(el) => {
                    const partes = [];
                    if (el.getAttribute('aria-label')) partes.push(el.getAttribute('aria-label'));
                    const lblBy = el.getAttribute('aria-labelledby');
                    if (lblBy) {
                        for (const id of lblBy.split(/\\s+/)) {
                            const ref = document.getElementById(id);
                            if (ref && ref.innerText) partes.push(ref.innerText);
                        }
                    }
                    let nodo = el;
                    let mejor = el.parentElement;
                    for (let depth = 0; depth < 6 && nodo && nodo.parentElement; depth++) {
                        const padre = nodo.parentElement;
                        const cnt = padre.querySelectorAll('input[type="checkbox"], [role="checkbox"]').length;
                        if (cnt === 1) {
                            mejor = padre;
                            nodo = padre;
                        } else {
                            break;
                        }
                    }
                    if (mejor && mejor.innerText) partes.push(mejor.innerText);
                    return partes.join(' ');
                }"""
            )
            norm = normalizar_texto(str(texto_fila or ""))
            if not norm:
                continue

            coincidencia = None
            for nombre_legible, aliases in objetivos:
                if any(a in norm for a in aliases):
                    coincidencia = nombre_legible
                    break
            if not coincidencia:
                continue

            encontradas += 1
            esta_marcada = False
            try:
                es_input = cb.evaluate("el => el.tagName === 'INPUT'")
                if es_input:
                    esta_marcada = bool(cb.is_checked())
                else:
                    esta_marcada = (cb.get_attribute("aria-checked") or "").lower() == "true"
            except Exception:
                esta_marcada = (cb.get_attribute("aria-checked") or "").lower() == "true"

            if esta_marcada:
                continue

            try:
                cb.scroll_into_view_if_needed(timeout=2500)
            except Exception:
                pass
            try:
                cb.click(timeout=3000)
            except Exception:
                cb.click(force=True, timeout=2500)

            marcadas += 1
            print(f"   ✓ Entrega marcada: {coincidencia}")
            pausa_humana(0.25, 0.5)
        except Exception:
            continue

    if encontradas == 0 and not silencioso_si_no_hay:
        print("   ℹ No se vieron las casillas de 'Preferencias de entrega' en este paso.")
    return marcadas


def buscar_boton_accion(page, textos_objetivo: list[str], timeout_ms: int = 8000):
    """Localiza botones de acción de Facebook ('Siguiente', 'Publicar') sin falsos positivos."""
    objetivos_norm = {normalizar_texto(t) for t in textos_objetivo if (t or "").strip()}
    fin = time.time() + (timeout_ms / 1000.0)

    while time.time() < fin:
        primer_deshabilitado = None

        # 1) Búsqueda nativa Playwright por rol + nombre exacto (de abajo hacia arriba para priorizar el pie del formulario)
        for txt in textos_objetivo:
            patron_exacto = re.compile(rf"^\\s*{re.escape(txt)}\\s*$", re.IGNORECASE)
            loc_rol = page.get_by_role("button", name=patron_exacto)
            try:
                total_rol = min(loc_rol.count(), 20)
            except Exception:
                total_rol = 0
            for i in range(total_rol - 1, -1, -1):
                el = loc_rol.nth(i)
                try:
                    if not el.is_visible():
                        continue
                    box = el.bounding_box()
                    if box and (box["width"] < 30 or box["height"] < 18):
                        continue
                    if not boton_esta_deshabilitado(el):
                        return el
                    if primer_deshabilitado is None:
                        primer_deshabilitado = el
                except Exception:
                    continue

        # 2) Búsqueda directa por aria-label exacto
        for txt in textos_objetivo:
            for sel in (
                f'div[role="button"][aria-label="{txt}"]',
                f'button[aria-label="{txt}"]',
                f'[role="button"][aria-label="{txt}"]',
                f'[aria-label="{txt}"]',
            ):
                loc = page.locator(sel)
                try:
                    total = min(loc.count(), 20)
                except Exception:
                    continue
                for i in range(total):
                    el = loc.nth(i)
                    try:
                        if not el.is_visible():
                            continue
                        if not boton_esta_deshabilitado(el):
                            return el
                        if primer_deshabilitado is None:
                            primer_deshabilitado = el
                    except Exception:
                        continue

        # 3) Búsqueda por texto exacto normalizado en botones visibles (escanea de abajo hacia arriba)
        for sel in ('div[role="button"]', 'button', 'a[role="button"]'):
            loc = page.locator(sel)
            try:
                total = min(loc.count(), 400)
            except Exception:
                continue
            for i in range(total - 1, -1, -1):
                el = loc.nth(i)
                try:
                    if not el.is_visible():
                        continue
                    txt = (el.inner_text(timeout=300) or "").strip()
                    if not txt or len(txt) > 35:
                        continue
                    if normalizar_texto(txt) not in objetivos_norm:
                        continue
                    if not boton_esta_deshabilitado(el):
                        return el
                    if primer_deshabilitado is None:
                        primer_deshabilitado = el
                except Exception:
                    continue

        if primer_deshabilitado is not None:
            time.sleep(0.5)
            continue
        time.sleep(0.35)

    # Si no se habilitó pero sí existe en pantalla, devolvemos el deshabilitado para informar mejor
    for sel in ('div[role="button"]', 'button', 'a[role="button"]'):
        loc = page.locator(sel)
        try:
            total = min(loc.count(), 400)
        except Exception:
            continue
        for i in range(total - 1, -1, -1):
            el = loc.nth(i)
            try:
                if not el.is_visible():
                    continue
                txt = (el.inner_text(timeout=300) or "").strip()
                aria = (el.get_attribute("aria-label") or "").strip()
                if normalizar_texto(txt) in objetivos_norm or normalizar_texto(aria) in objetivos_norm:
                    return el
            except Exception:
                continue
    return None


def boton_esta_deshabilitado(btn) -> bool:
    try:
        if (btn.get_attribute("aria-disabled") or "").lower() == "true":
            return True
        if btn.evaluate("e => e.tagName === 'BUTTON'") and btn.is_disabled():
            return True
    except Exception:
        pass
    return False


def _publicacion_en_proceso(page) -> bool:
    """Detecta si Facebook ya comenzó a procesar o terminó de publicar el anuncio."""
    try:
        if "/marketplace/create" not in page.url.lower():
            return True
    except Exception:
        return True
    try:
        en_proceso = page.evaluate(r"""() => {
            const txt = (document.body?.innerText || "").toLowerCase();
            const frases = [
                "publicación creada", "se publicó", "en revisión",
                "listing published", "published to marketplace", "in review"
            ];
            if (frases.some(f => txt.includes(f))) return true;
            const prog = document.querySelector('[role="progressbar"], [aria-busy="true"]');
            if (prog) {
                const r = prog.getBoundingClientRect();
                if (r.width > 10 && r.height > 2 && r.bottom > window.innerHeight * 0.5) return true;
            }
            const pub = document.querySelector('[data-twostock-pub="1"]');
            if (!pub) return true;
            if ((pub.getAttribute("aria-disabled") || "").toLowerCase() === "true") return true;
            return false;
        }""")
        return bool(en_proceso)
    except Exception:
        return False


def _estado_post_publicacion(page) -> str:
    """Devuelve 'publicado:<razon>', 'error:<msg>', 'procesando' o 'sin_cambios'."""
    try:
        url = (page.url or "").lower()
        if "/marketplace/create" not in url:
            return "publicado:url_redirigida"
    except Exception:
        return "publicado:url_cerrada"

    try:
        res = page.evaluate(r"""() => {
            const txt = (document.body?.innerText || "").toLowerCase();
            const errores = [
                "no se pudo publicar",
                "no puedes publicar",
                "error al publicar",
                "something went wrong",
                "couldn't publish",
                "can't publish",
                "revisa los campos obligatorios",
            ];
            for (const err of errores) {
                if (txt.includes(err)) return "error:" + err;
            }
            const alertEl = document.querySelector('div[role="alert"]');
            if (alertEl) {
                const r = alertEl.getBoundingClientRect();
                const at = (alertEl.innerText || "").trim();
                const atLow = at.toLowerCase();
                if (r.width > 20 && r.height > 10 && at && (atLow.includes("error") || atLow.includes("no se pudo") || atLow.includes("obligatorio") || atLow.includes("failed") || atLow.includes("wrong"))) {
                    return "error:" + at.slice(0, 120);
                }
            }

            const confirmaciones = [
                "publicación creada",
                "se publicó",
                "publicado en marketplace",
                "publicar otro artículo",
                "tu publicación está",
                "en revisión",
                "ver publicación",
                "ir a marketplace",
                "tus publicaciones",
                "se compartió",
                "compartir en más",
                "compartido en",
                "pendiente de revisión",
                "tu artículo está en venta",
                "listing published",
                "published to marketplace",
                "list another item",
                "in review",
                "view listing",
                "your listings",
            ];
            if (confirmaciones.some(c => txt.includes(c))) {
                return "publicado:confirmacion_pantalla";
            }

            const pub = document.querySelector('[data-twostock-pub="1"]');
            if (!pub) {
                return "publicado:boton_publicar_cerrado";
            }
            const st = window.getComputedStyle(pub);
            const r = pub.getBoundingClientRect();
            const visible = st.display !== "none" && st.visibility !== "hidden" && r.width > 10 && r.height > 10;
            if (!visible) {
                return "publicado:boton_publicar_oculto";
            }

            const tituloInput = document.querySelector('label input[type="text"], input[aria-label*="Título"], input[aria-label*="Title"]');
            if (tituloInput && (tituloInput.value || "").trim() === "") {
                return "publicado:formulario_limpio";
            }

            const prog = document.querySelector('[role="progressbar"], [aria-busy="true"]');
            if (prog) {
                const pr = prog.getBoundingClientRect();
                if (pr.width > 10 && pr.height > 2 && pr.bottom > window.innerHeight * 0.5) {
                    return "procesando";
                }
            }
            if ((pub.getAttribute("aria-disabled") || "").toLowerCase() === "true") {
                return "procesando";
            }
            return "sin_cambios";
        }""")
        return str(res or "sin_cambios")
    except Exception:
        return "sin_cambios"


def _localizar_y_marcar_publicar(page) -> dict:
    """Marca con data-twostock-pub='1' el botón exacto 'Publicar' del pie (junto a 'Anterior')."""
    try:
        res = page.evaluate(r"""() => {
            document.querySelectorAll('[data-twostock-pub="1"]').forEach(el => el.removeAttribute('data-twostock-pub'));
            const norm = (s) => (s || "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase().replace(/\\s+/g, " ").trim();
            const esVisible = (el) => {
                if (!el) return false;
                const st = window.getComputedStyle(el);
                if (st.display === "none" || st.visibility === "hidden" || parseFloat(st.opacity || "1") === 0) return false;
                const r = el.getBoundingClientRect();
                return r.width >= 45 && r.height >= 24;
            };
            const estaDeshab = (el) => {
                if ((el.getAttribute("aria-disabled") || "").toLowerCase() === "true") return true;
                if (el.tagName === "BUTTON" && el.disabled) return true;
                return false;
            };
            const esTexto = (el, objetivos) => {
                const t = norm(el.innerText);
                const a = norm(el.getAttribute("aria-label"));
                return objetivos.includes(t) || objetivos.includes(a);
            };
            const objPub = ["publicar", "publish"];
            const objAnt = ["anterior", "previous", "atras", "back"];

            const candidatos = Array.from(document.querySelectorAll('div[role="button"], button, a[role="button"]'))
                .filter(el => !(el.closest && el.closest('[data-twostock-ui]')));

            // 1) Estrategia principal: botón 'Publicar' en la misma barra inferior que 'Anterior'
            const anteriores = candidatos
                .filter(el => esVisible(el) && esTexto(el, objAnt))
                .sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);

            for (const ant of anteriores) {
                let nodo = ant.parentElement;
                for (let nivel = 0; nivel < 8 && nodo; nivel++) {
                    const pubsEnBarra = Array.from(nodo.querySelectorAll('div[role="button"], button, a[role="button"]'))
                        .filter(el => esVisible(el) && esTexto(el, objPub));
                    if (pubsEnBarra.length > 0) {
                        const elegido = pubsEnBarra.find(el => !estaDeshab(el)) || pubsEnBarra[0];
                        elegido.setAttribute("data-twostock-pub", "1");
                        const r = elegido.getBoundingClientRect();
                        return {
                            found: true,
                            disabled: estaDeshab(elegido),
                            strategy: "pie_junto_anterior",
                            label: (elegido.innerText || elegido.getAttribute("aria-label") || "").trim(),
                            rect: { x: r.left, y: r.top, w: r.width, h: r.height },
                        };
                    }
                    nodo = nodo.parentElement;
                }
            }

            // 2) Respaldo: botón 'Publicar' visible más abajo en la pantalla (prioriza habilitados)
            const pubs = candidatos.filter(el => esVisible(el) && esTexto(el, objPub));
            if (pubs.length > 0) {
                pubs.sort((a, b) => {
                    const da = estaDeshab(a) ? 1 : 0;
                    const db = estaDeshab(b) ? 1 : 0;
                    if (da !== db) return da - db;
                    const ra = a.getBoundingClientRect();
                    const rb = b.getBoundingClientRect();
                    if (Math.abs(rb.bottom - ra.bottom) > 20) return rb.bottom - ra.bottom;
                    return rb.width - ra.width;
                });
                const elegido = pubs[0];
                elegido.setAttribute("data-twostock-pub", "1");
                const r = elegido.getBoundingClientRect();
                return {
                    found: true,
                    disabled: estaDeshab(elegido),
                    strategy: "boton_inferior",
                    label: (elegido.innerText || elegido.getAttribute("aria-label") || "").trim(),
                    rect: { x: r.left, y: r.top, w: r.width, h: r.height },
                };
            }

            const visibles = candidatos
                .filter(esVisible)
                .map(el => (el.innerText || el.getAttribute("aria-label") || "").trim())
                .filter(t => t && t.length <= 28);
            return { found: false, disabled: false, strategy: "", label: "", visibles: [...new Set(visibles)].slice(-12) };
        }""")
        return res if isinstance(res, dict) else {"found": False}
    except Exception:
        return {"found": False}


def pulsar_boton_publicar(page, timeout_ms: int = 12000) -> bool:
    """Localiza y pulsa 'Publicar' usando 3 métodos escalonados hasta confirmar que Facebook respondió."""
    fin = time.time() + (timeout_ms / 1000.0)
    info: dict = {"found": False}

    while time.time() < fin:
        info = _localizar_y_marcar_publicar(page)
        if info.get("found") and not info.get("disabled"):
            break
        time.sleep(0.45)

    if not info.get("found"):
        vis = info.get("visibles") or []
        detalle = f" Botones visibles: {', '.join(vis)}" if vis else ""
        raise RuntimeError(
            "No se encontró el botón 'Publicar' tras avanzar con 'Siguiente'. "
            f"Revisa categoría o campos obligatorios.{detalle}"
        )

    if info.get("disabled"):
        raise RuntimeError("El botón 'Publicar' está deshabilitado (verifica si falta algún campo obligatorio).")

    btn = page.locator('[data-twostock-pub="1"]').first
    try:
        btn.evaluate("el => el.scrollIntoView({ block: 'center', behavior: 'instant' })")
        time.sleep(0.3)
    except Exception:
        pass

    estrategia = info.get("strategy") or "ok"

    # Nivel 1: clic estándar de Playwright
    try:
        btn.click(timeout=4500)
        print(f"   ✓ Clic en 'Publicar' ({estrategia})")
        time.sleep(1.6)
        if _publicacion_en_proceso(page):
            return True
    except Exception as exc:
        print(f"   ℹ Reintentando clic en 'Publicar' con coordenadas ({exc.__class__.__name__})...")

    # Nivel 2: clic real con el mouse sobre el centro exacto del botón
    try:
        box = btn.bounding_box()
        if box and box["width"] > 0 and box["height"] > 0:
            cx = box["x"] + box["width"] / 2.0
            cy = box["y"] + box["height"] / 2.0
            page.mouse.move(cx, cy, steps=5)
            time.sleep(0.08)
            page.mouse.down()
            time.sleep(0.08)
            page.mouse.up()
            print("   ✓ Clic en 'Publicar' (mouse por coordenadas)")
            time.sleep(1.8)
            if _publicacion_en_proceso(page):
                return True
    except Exception:
        pass

    # Nivel 3: despacho directo de eventos pointer/mouse/click por JS
    try:
        disparado = page.evaluate(r"""() => {
            const el = document.querySelector('[data-twostock-pub="1"]');
            if (!el) return false;
            const r = el.getBoundingClientRect();
            const opts = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
            el.focus?.();
            el.dispatchEvent(new PointerEvent("pointerdown", opts));
            el.dispatchEvent(new MouseEvent("mousedown", opts));
            el.dispatchEvent(new PointerEvent("pointerup", opts));
            el.dispatchEvent(new MouseEvent("mouseup", opts));
            el.click();
            return true;
        }""")
        if disparado:
            print("   ✓ Clic en 'Publicar' (evento JS directo)")
            time.sleep(1.8)
            return True
    except Exception:
        pass

    return False


def avanzar_con_siguiente(
    page,
    control: ControlEjecucion | None = None,
    reintentar_estado_fn=None,
) -> bool:
    """Hace clic en 'Siguiente' / 'Next' hasta llegar al paso donde aparece 'Publicar'."""
    avanzo = False
    for paso in range(2):
        # Si ya está visible el botón Publicar, no hace falta seguir buscando Siguiente
        ya_publicar = buscar_boton_accion(page, ["Publicar", "Publish"], timeout_ms=1200)
        if ya_publicar:
            return avanzo

        btn_sig = buscar_boton_accion(page, ["Siguiente", "Next"], timeout_ms=5000)
        if not btn_sig:
            if paso == 0:
                print("   ℹ No se encontró el botón 'Siguiente' (puede que ya estés en el paso de Publicar o que falte completar un campo).")
            break

        try:
            btn_sig.evaluate("el => el.scrollIntoView({ block: 'center', behavior: 'instant' })")
        except Exception:
            try:
                btn_sig.scroll_into_view_if_needed(timeout=2500)
            except Exception:
                pass

        if boton_esta_deshabilitado(btn_sig):
            print("   ⏳ 'Siguiente' está deshabilitado; esperando subida de fotos y validando campos...")
            ya_reintento_estado = False
            fin_espera = time.monotonic() + 16.0
            while time.monotonic() < fin_espera and boton_esta_deshabilitado(btn_sig):
                if control and control.detener:
                    return avanzo
                if reintentar_estado_fn and not ya_reintento_estado and (fin_espera - time.monotonic()) <= 12.5:
                    ya_reintento_estado = True
                    try:
                        if reintentar_estado_fn():
                            time.sleep(0.8)
                            continue
                    except Exception:
                        pass
                if control:
                    control._tick(page, 0.7)
                else:
                    time.sleep(0.7)

        if boton_esta_deshabilitado(btn_sig):
            raise RuntimeError(
                "El botón 'Siguiente' sigue deshabilitado antes de llegar a 'Publicar'. "
                "Revisa si falta 'Estado' (Nuevo), terminan de subir las fotos o hay otro campo obligatorio."
            )

        try:
            btn_sig.click(timeout=4000)
        except Exception:
            btn_sig.click(force=True, timeout=3000)

        avanzo = True
        print("   ✓ Clic en 'Siguiente'")
        pausa_humana(1.8, 3.0, page=page, control=control)
        marcar_preferencias_entrega(page, silencioso_si_no_hay=True)
        marcar_grupos_marketplace(page)

    return avanzo


def marcar_grupos_marketplace(page, limite_grupos: int = 20) -> int:
    """Marca las casillas de los grupos en 'En tus grupos' (hasta 20 grupos) sin desmarcar."""
    marcados = 0
    vistos = 0

    # Esperar brevemente si la sección 'En tus grupos' está terminando de cargar
    hay_grupos = False
    for _ in range(6):
        try:
            if page.locator(
                ':is(h1, h2, h3, span, div):text-matches("En tus grupos|Puedes publicar en hasta|In your groups", "i")'
            ).count() > 0:
                hay_grupos = True
                break
        except Exception:
            pass
        time.sleep(0.35)

    if not hay_grupos:
        return 0

    casillas = page.locator('input[type="checkbox"], [role="checkbox"]')
    try:
        total = min(casillas.count(), 80)
    except Exception:
        total = 0

    for i in range(total):
        if vistos >= limite_grupos:
            break
        cb = casillas.nth(i)
        try:
            if not cb.is_visible():
                continue
            texto_fila = cb.evaluate(
                r"""(el) => {
                    const partes = [];
                    if (el.getAttribute('aria-label')) partes.push(el.getAttribute('aria-label'));
                    const lblBy = el.getAttribute('aria-labelledby');
                    if (lblBy) {
                        for (const id of lblBy.split(/\s+/)) {
                            const ref = document.getElementById(id);
                            if (ref && ref.innerText) partes.push(ref.innerText);
                        }
                    }
                    let nodo = el;
                    let mejor = el.parentElement;
                    for (let depth = 0; depth < 6 && nodo && nodo.parentElement; depth++) {
                        const padre = nodo.parentElement;
                        const cnt = padre.querySelectorAll('input[type="checkbox"], [role="checkbox"]').length;
                        if (cnt === 1) {
                            mejor = padre;
                            nodo = padre;
                        } else {
                            break;
                        }
                    }
                    if (mejor && mejor.innerText) partes.push(mejor.innerText);
                    return partes.join(' ');
                }"""
            )
            txt_raw = str(texto_fila or "").strip()
            norm = normalizar_texto(txt_raw)
            if not norm:
                continue

            # Identificar filas reales de grupos (muestran "miembros" / "privado" / "publico")
            # y excluir preferencias de entrega o controles no relacionados
            if any(
                excluir in norm
                for excluir in (
                    "ocultar a amigos",
                    "hide from friends",
                    "encuentro en un lugar publico",
                    "retiro en la puerta",
                    "entrega en la puerta",
                    "public meetup",
                    "door pickup",
                    "door dropoff",
                )
            ):
                continue

            es_grupo = any(
                pista in norm for pista in ("miembro", "member", "privado", "publico", "private", "public")
            )
            if not es_grupo:
                continue

            vistos += 1
            esta_marcado = False
            try:
                es_input = cb.evaluate("el => el.tagName === 'INPUT'")
                if es_input:
                    esta_marcado = bool(cb.is_checked())
                else:
                    esta_marcado = (cb.get_attribute("aria-checked") or "").lower() == "true"
            except Exception:
                esta_marcado = (cb.get_attribute("aria-checked") or "").lower() == "true"

            if esta_marcado:
                continue

            try:
                cb.scroll_into_view_if_needed(timeout=2500)
            except Exception:
                pass
            try:
                cb.click(timeout=3000)
            except Exception:
                cb.click(force=True, timeout=2500)

            marcados += 1
            nombre_grupo = txt_raw.splitlines()[0].strip()[:60]
            print(f"   ✓ Grupo marcado: {nombre_grupo}")
            pausa_humana(0.25, 0.5)
        except Exception:
            continue

    return marcados


def _esta_en_login_o_bloqueo_fb(page) -> bool:
    try:
        u = (page.url or "").lower()
    except Exception:
        u = ""
    if any(k in u for k in ("login", "checkpoint", "two_factor", "recover", "/auth/")):
        return True
    try:
        if page.locator('input[name="email"], input[name="pass"]').count() > 0:
            return True
    except Exception:
        pass
    return False


def esperar_sesion_fb(page) -> None:
    page.goto(URL_FB_HOME, wait_until="domcontentloaded", timeout=60000)
    pausa_humana(2.0, 3.2)
    while _esta_en_login_o_bloqueo_fb(page):
        print("\\n🔐 Facebook pidió iniciar sesión o confirmar seguridad en Chrome.")
        print("   👉 Inicia sesión normalmente en la ventana de Chrome abierta.")
        print("   👉 Si pregunta '¿Guardar navegador?' o '¿Confiar en este dispositivo?', acepta.")
        try:
            input("   Cuando ya veas tu muro de Facebook o Marketplace abierto, pulsa ENTER aquí... ")
        except (EOFError, KeyboardInterrupt):
            break
        pausa_humana(1.5, 2.5)
        if not _esta_en_login_o_bloqueo_fb(page):
            break
        print("   ℹ Aún se ve la pantalla de login o verificación en Chrome; complétala primero.")
    page.goto(URL_CREAR_ITEM, wait_until="domcontentloaded", timeout=60000)
    pausa_humana(2.0, 3.0)


def _buscar_ejecutable_chrome() -> str | None:
    candidatos = []
    if sys.platform == "win32":
        for env_k in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"):
            base = os.environ.get(env_k)
            if not base:
                continue
            candidatos.extend([
                Path(base) / "Google" / "Chrome" / "Application" / "chrome.exe",
                Path(base) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
            ])
    elif sys.platform == "darwin":
        candidatos.extend([
            Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
            Path("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
        ])
    else:
        for exe in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"):
            found = shutil.which(exe)
            if found:
                return found
    for c in candidatos:
        if c.is_file():
            return str(c)
    return shutil.which("chrome") or shutil.which("msedge")


def _cdp_disponible(puerto: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{puerto}/json/version", timeout=1.5) as resp:
            return resp.status == 200
    except Exception:
        return False


def _iniciar_chrome_real_cdp(p, perfil_dir: Path, puerto: int):
    """Abre Google Chrome o Edge como navegador normal de Windows (sin flags de Playwright) y conecta vía CDP."""
    if not _cdp_disponible(puerto):
        exe = _buscar_ejecutable_chrome()
        if not exe:
            return None, None, ""
        perfil_dir.mkdir(parents=True, exist_ok=True)
        cmd = [
            exe,
            f"--remote-debugging-port={puerto}",
            f"--user-data-dir={str(perfil_dir.resolve())}",
            "--no-first-run",
            "--no-default-browser-check",
            "--start-maximized",
            "https://www.facebook.com/",
        ]
        popen_kw: dict = {
            "stdout": subprocess.DEVNULL,
            "stderr": subprocess.DEVNULL,
        }
        if sys.platform == "win32":
            popen_kw["creationflags"] = getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        subprocess.Popen(cmd, **popen_kw)
        for _ in range(30):
            if _cdp_disponible(puerto):
                break
            time.sleep(0.35)
        else:
            return None, None, ""

    browser = p.chromium.connect_over_cdp(f"http://127.0.0.1:{puerto}")
    context = browser.contexts[0] if browser.contexts else browser.new_context(viewport=None, locale="es-VE")
    nombre = "Chrome/Edge real (CDP — sesión persistente sin bloqueos)"
    return browser, context, nombre


def publicar_item(
    page,
    pub: dict,
    auto_publicar: bool,
    foto_cierre: Path | None = None,
    control: ControlEjecucion | None = None,
) -> str:
    """Devuelve 'publicado', 'omitido' o 'salir'."""
    if control and not control.esperar_si_pausado(page, "antes de abrir el formulario"):
        return "salir"

    page.goto(URL_CREAR_ITEM, wait_until="domcontentloaded", timeout=60000)
    if control:
        control.actualizar_ui(page, forzar=True)
    pausa_humana(2.2, 3.6, page=page, control=control)

    if control and not control.esperar_si_pausado(page, "antes de subir las fotos"):
        return "salir"

    pub["_fotos_subidas"] = 0
    pub["_fotos_esperadas"] = 0

    with tempfile.TemporaryDirectory(prefix="twostock_fb_") as tmp:
        cierre = foto_cierre if (foto_cierre and foto_cierre.is_file()) else obtener_foto_cierre(tmp_dir=Path(tmp))
        rutas_fotos = preparar_fotos_compatibles(pub["fotos"], Path(tmp), foto_cierre=cierre)
        if rutas_fotos:
            cant_prod = max(0, len(rutas_fotos) - (1 if cierre else 0))
            pub["_fotos_esperadas"] = len(rutas_fotos)
            if len(pub["fotos"]) <= 1:
                print(f"   ℹ La carpeta '{pub['carpeta'].name}' solo contiene {len(pub['fotos'])} imagen de producto.")
            try:
                subidas = subir_fotos_fb(page, rutas_fotos, cant_prod, bool(cierre), control=control)
                pub["_fotos_subidas"] = subidas
                if subidas > 0 and subidas < len(rutas_fotos):
                    print(f"   ⚠ Facebook confirmó {subidas}/{len(rutas_fotos)} fotos; revisa este anuncio si hace falta.")
            except Exception as exc:
                print(f"   ⚠ No se pudieron subir las fotos automáticamente: {exc}")
        else:
            print("   ⚠ Esta carpeta no tiene imágenes.")

        llenar_campo(
            page,
            [
                'label:has-text("Título") input',
                'label:has-text("Title") input',
                'input[aria-label*="Título"]',
                'input[aria-label*="Title"]',
            ],
            pub["titulo"],
            "Título",
        )

        llenar_campo(
            page,
            [
                'label:has-text("Precio") input',
                'label:has-text("Price") input',
                'input[aria-label*="Precio"]',
                'input[aria-label*="Price"]',
            ],
            pub["precio_fb"],
            "Precio",
        )

        opciones_categoria = [
            CATEGORIA_FB,
            "Autopartes",
            "Autopartes y accesorios",
            "Piezas y accesorios",
            "Piezas de auto",
            "Piezas para autos",
            "Repuestos y accesorios",
            "Repuestos",
            "Auto parts",
            "Vehicle parts",
            "Car parts",
        ]
        elegir_opcion_menu(
            page,
            [
                '[role="combobox"][aria-label*="Categoría"]',
                '[role="combobox"][aria-label*="Categoria"]',
                '[role="combobox"][aria-label*="Category"]',
                '[role="combobox"]:has-text("Categoría")',
                '[role="combobox"]:has-text("Category")',
                'label[aria-haspopup][aria-label*="Categoría"]',
                'label[aria-haspopup][aria-label*="Category"]',
                'label[aria-haspopup]:has-text("Categoría")',
                'label[aria-haspopup]:has-text("Category")',
                'label[aria-label*="Categoría"]',
                'label[aria-label*="Categoria"]',
                'label[aria-label*="Category"]',
                'label:has-text("Categoría")',
                'label:has-text("Categoria")',
                'label:has-text("Category")',
                '[role="button"]:has-text("Categoría")',
                '[role="button"]:has-text("Category")',
            ],
            opciones_categoria,
            "Categoría",
            etiquetas_fallback=["categoria", "category"],
        )

        # Esperar a que Facebook termine de re-renderizar los campos dependientes de la categoría (p. ej. Estado)
        pausa_humana(1.0, 1.5, page=page, control=control)

        opciones_estado = [ESTADO_FB]
        if ESTADO_FB == "Nuevo":
            opciones_estado.append("New")
        elif "Como nuevo" in ESTADO_FB:
            opciones_estado.append("Used - Like New")
        else:
            opciones_estado.append("Used - Good")

        selectores_estado = [
            '[role="combobox"][aria-label*="Estado"]',
            '[role="combobox"][aria-label*="Condición"]',
            '[role="combobox"][aria-label*="Condicion"]',
            '[role="combobox"][aria-label*="Condition"]',
            '[role="combobox"]:has-text("Estado")',
            '[role="combobox"]:has-text("Condición")',
            '[role="combobox"]:has-text("Condition")',
            'label[aria-haspopup][aria-label*="Estado"]',
            'label[aria-haspopup][aria-label*="Condición"]',
            'label[aria-haspopup][aria-label*="Condition"]',
            'label[aria-haspopup]:has-text("Estado")',
            'label[aria-haspopup]:has-text("Condición")',
            'label[aria-haspopup]:has-text("Condition")',
            'label[aria-label*="Estado"]',
            'label[aria-label*="Condición"]',
            'label[aria-label*="Condicion"]',
            'label[aria-label*="Condition"]',
            'label:has-text("Estado")',
            'label:has-text("Condición")',
            'label:has-text("Condition")',
            '[role="button"]:has-text("Estado")',
            '[role="button"]:has-text("Condición")',
            '[role="button"]:has-text("Condition")',
        ]

        def intentar_elegir_estado(silencioso: bool = False) -> bool:
            return elegir_opcion_menu(
                page,
                selectores_estado,
                opciones_estado,
                "Estado",
                etiquetas_fallback=["estado", "condicion", "condition", "estado del articulo"],
                silencioso_si_falla=silencioso,
            )

        estado_ok = intentar_elegir_estado()

        llenar_campo(
            page,
            [
                'label:has-text("Descripción") textarea',
                'label:has-text("Description") textarea',
                'textarea[aria-label*="Descripción"]',
                'textarea[aria-label*="Description"]',
            ],
            pub["descripcion"],
            "Descripción",
        )

        if UBICACION_FB:
            campo_ubi = localizar_primero(
                page,
                [
                    'label:has-text("Ubicación") input',
                    'label:has-text("Location") input',
                    'input[aria-label*="Ubicación"]',
                    'input[aria-label*="Location"]',
                ],
                timeout_ms=5000,
            )
            if campo_ubi:
                campo_ubi.click()
                campo_ubi.fill(UBICACION_FB)
                pausa_humana(1.4, 2.2)
                primera_opcion = page.locator('[role="option"]').first
                try:
                    if primera_opcion.is_visible():
                        primera_opcion.click()
                        pausa_humana(0.5, 0.9)
                except Exception:
                    pass

        marcar_preferencias_entrega(page)
        if not estado_ok:
            print("   ℹ Reintentando seleccionar 'Estado' antes de pulsar 'Siguiente'...")
            estado_ok = intentar_elegir_estado()
        if control and not control.esperar_si_pausado(page, "antes de pulsar Siguiente"):
            return "salir"
        avanzar_con_siguiente(
            page,
            control=control,
            reintentar_estado_fn=(None if estado_ok else (lambda: intentar_elegir_estado(silencioso=True))),
        )
        nuevos_grupos = marcar_grupos_marketplace(page)
        if nuevos_grupos > 0:
            pausa_humana(0.6, 1.1, page=page, control=control)

        if not auto_publicar:
            print(f"\\n   ✋ Revisa el anuncio en el navegador ({pub['titulo']} | \${pub['precio_fb']}).")
            print("   Pulsa Publicar en Facebook si todo está bien.")
            resp = input("   [ENTER] = marcar publicado y seguir | [s] = saltar | [q] = salir: ").strip().lower()
            if resp == "q":
                return "salir"
            if resp == "s":
                return "omitido"
            return "publicado"

        if control and not control.esperar_si_pausado(page, "antes de pulsar Publicar"):
            return "salir"

        pulsar_boton_publicar(page, timeout_ms=12000)

        # Esperar hasta 18s a que Facebook confirme (redirija URL, muestre aviso o cierre el botón Publicar)
        fin_envio = time.time() + 18.0
        ultimo_estado = "sin_cambios"
        while time.time() < fin_envio:
            if control and control.detener:
                return "salir"
            estado = _estado_post_publicacion(page)
            ultimo_estado = estado
            if estado.startswith("error:"):
                raise RuntimeError(f"Facebook mostró un aviso al publicar: {estado.split(':', 1)[1]}")
            if estado.startswith("publicado:"):
                razon = estado.split(":", 1)[1]
                print(f"   ✓ Publicación confirmada ({razon})")
                pausa_humana(1.0, 1.8, page=page, control=control)
                return "publicado"
            if control:
                control.actualizar_ui(page)
                control._tick(page, 0.8)
            else:
                time.sleep(0.8)

        if ultimo_estado == "procesando":
            print("   ✓ Envío aceptado por Facebook (aún procesando en segundo plano)")
            pausa_humana(1.5, 2.5, page=page, control=control)
            return "publicado"

        raise RuntimeError(
            "El botón 'Publicar' sigue activo en /marketplace/create tras 18s. "
            "Revisa la captura en errores_fb/."
        )


def main() -> None:
    args = sys.argv[1:]
    dry_run = "--dry-run" in args
    forzar = "--forzar" in args
    sin_preguntas = "--sin-preguntas" in args

    auto_publicar = AUTO_PUBLICAR_INICIAL
    if "--auto-publicar" in args:
        auto_publicar = True
    if "--solo-llenar" in args:
        auto_publicar = False

    titulo_arg = leer_arg(args, "--titulo")
    if titulo_arg:
        t_low = titulo_arg.strip().lower().replace("-", "_")
        if t_low in ("sin_marca", "solo", "limpio"):
            globals()["FORMATO_TITULO_FB"] = "sin_marca"
        elif t_low in ("codigo", "con_codigo"):
            globals()["FORMATO_TITULO_FB"] = "codigo"
        elif t_low in ("marca", "marca_espacio"):
            globals()["FORMATO_TITULO_FB"] = "marca_espacio"

    carpeta_arg = leer_arg(args, "--carpeta")
    base = resolver_carpeta_origen(carpeta_arg)

    marca_arg = leer_arg(args, "--marca")
    filtro_marca = marca_arg if marca_arg is not None else FILTRO_MARCA_INICIAL

    limite_arg = leer_arg(args, "--limite")
    limite = int(limite_arg) if limite_arg is not None and limite_arg.isdigit() else LIMITE_POR_TANDA

    tanda_arg = leer_arg(args, "--tanda")
    cada_cuantas = int(tanda_arg) if tanda_arg is not None and tanda_arg.isdigit() else PAUSAR_CADA_PUBLICACIONES

    pausa_tanda_arg = leer_arg(args, "--pausa-tanda-min")
    try:
        pausa_tanda_min = float(str(pausa_tanda_arg).replace(",", ".")) if pausa_tanda_arg is not None else float(PAUSA_TANDA_MIN)
    except ValueError:
        pausa_tanda_min = float(PAUSA_TANDA_MIN)
    pausa_tanda_min = max(0.1, pausa_tanda_min)

    try:
        todos = descubrir_carpetas(base, filtro_marca)
    except FileNotFoundError as exc:
        print(f"\\n❌ {exc}")
        print(
            "   Guarda y ejecuta este archivo .py DENTRO de la carpeta "
            f"'{CARPETA_ORIGEN.name}' (generada en el Paso 4)."
        )
        sys.exit(1)

    registro = cargar_registro()

    if not filtro_marca and marca_arg is None and not dry_run and not sin_preguntas and _debe_pausar():
        elegida = preguntar_marca_interactiva(todos, registro)
        if elegida:
            filtro_marca = elegida
            filtros_set = {f.strip().upper() for f in elegida.split(",") if f.strip()}
            todos = [
                p for p in todos
                if p["marca"].upper() in filtros_set
                or bool(filtros_set & {part.upper() for part in p["key"].split("/")})
            ]

    permitir_sin_fotos = "--permitir-sin-fotos" in args
    pendientes_brutos = [
        p for p in todos
        if forzar or registro.get(p["key"], {}).get("estado") != "publicado"
    ]
    sin_fotos_omitidas = [p for p in pendientes_brutos if len(p["fotos"]) == 0]
    pendientes = pendientes_brutos if permitir_sin_fotos else [p for p in pendientes_brutos if len(p["fotos"]) > 0]

    foto_cierre = obtener_foto_cierre(base)
    print("🚀 TwoStock Paso 5 v2.19 (modo maestro · registro fotos_subidas · protección sin fotos)")
    print(f"📂 Origen: {base.resolve()}")
    print(f"📋 Carpetas detectadas: {len(todos)} | Pendientes con fotos: {len(pendientes)}")
    if sin_fotos_omitidas and not permitir_sin_fotos:
        print(f"⚠ ATENCIÓN: Se omitieron {len(sin_fotos_omitidas)} carpeta(s) SIN fotos de producto para no publicar solo el flyer:")
        for sf in sin_fotos_omitidas[:10]:
            print(f"   • {sf['key']}")
        if len(sin_fotos_omitidas) > 10:
            print(f"   ... y {len(sin_fotos_omitidas) - 10} más.")
        print("   Descarga sus fotos en el Paso 3/4 y vuelve a ejecutar (o usa --permitir-sin-fotos).")
    print(f"⚙ Modo: {'AUTO-PUBLICAR' if auto_publicar else 'REVISAR ANTES DE PUBLICAR'} | Precio: {MODO_PRECIO}")
    if foto_cierre:
        print(f"🖼 Foto final automática (última): {foto_cierre.name}")

    if not pendientes:
        print("✅ No hay carpetas pendientes con fotos por publicar. Usa --forzar para reprocesar.")
        return

    if not dry_run and not sin_preguntas and _debe_pausar():
        limite, cada_cuantas, pausa_tanda_min = preguntar_plan_publicacion(
            len(pendientes), limite, cada_cuantas, pausa_tanda_min
        )

    control = ControlEjecucion(limite_total=limite, cada_cuantas=cada_cuantas, pausa_tanda_min=pausa_tanda_min)
    control.pendientes_total = len(pendientes)
    control.set_registro_snapshot(registro)
    meta_inicial = control.meta_actual(len(pendientes))
    tanda = pendientes[:meta_inicial]

    tanda_resumen = (
        f"cada {cada_cuantas} pausa {_formatear_min(pausa_tanda_min)} min"
        if cada_cuantas > 0
        else "sin pausa larga entre tandas"
    )
    print(f"🎯 Meta inicial: {len(tanda)} de {len(pendientes)} pendientes | Tandas: {tanda_resumen}")

    if dry_run:
        print("\\n--- SIMULACIÓN (--dry-run) ---")
        for i, p in enumerate(tanda, start=1):
            precio_txt = f"\${p['precio_fb']}" if p["precio_fb"] else "sin precio"
            nota_cierre = " (+1 foto final)" if foto_cierre else ""
            total_fotos = min(len(p["fotos"]), 9) + 1 if foto_cierre else min(len(p["fotos"]), 10)
            print(f"[{i:02d}] {p['titulo']} | {precio_txt} | {total_fotos} fotos{nota_cierre} | {p['key']}")
            if cada_cuantas > 0 and i % cada_cuantas == 0 and i < len(tanda):
                print(f"     ☕ --- Pausa programada de {_formatear_min(pausa_tanda_min)} min ---")
        print("\\nSimulación completada. Ejecuta sin --dry-run para abrir el navegador.")
        return

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print(
            "\\n❌ Falta instalar Playwright. Abre una consola (CMD o PowerShell) y ejecuta:\\n"
            "   pip install playwright pillow\\n"
            "   playwright install chromium"
        )
        sys.exit(1)

    CARPETA_ERRORES.mkdir(parents=True, exist_ok=True)
    PERFIL_CHROME.mkdir(parents=True, exist_ok=True)

    publicados = 0
    omitidos = 0
    errores = 0
    errores_pendientes = 0

    with sync_playwright() as p:
        context = None
        browser_cdp = None
        ultimo_error = None
        modo_iniciado = ""

        # 1) Método principal: Chrome/Edge real como proceso normal + CDP (evita bloqueos de login de Meta)
        if "--playwright" not in args:
            try:
                browser_cdp, context, modo_iniciado = _iniciar_chrome_real_cdp(p, PERFIL_CHROME, PUERTO_CHROME_CDP)
            except Exception as exc_cdp:
                ultimo_error = exc_cdp
                browser_cdp = None
                context = None

        # 2) Respaldo: Playwright persistent context si no hay Chrome/Edge instalado en rutas estándar
        if context is None:
            base_kwargs = {
                "user_data_dir": str(PERFIL_CHROME.resolve()),
                "headless": False,
                "viewport": None,
                "args": ["--disable-blink-features=AutomationControlled", "--start-maximized", "--no-first-run"],
                "locale": "es-VE",
            }
            sandbox_clean = {
                **base_kwargs,
                "chromium_sandbox": True,
                "ignore_default_args": ["--enable-automation", "--no-sandbox"],
            }
            sandbox_only = {
                **base_kwargs,
                "chromium_sandbox": True,
            }
            intentos = [
                ("chrome (sandbox=True, sin flags de aviso)", {"channel": "chrome", **sandbox_clean}),
                ("chromium (sandbox=True, sin flags de aviso)", sandbox_clean),
                ("chrome (sandbox=True)", {"channel": "chrome", **sandbox_only}),
                ("chromium (sandbox=True)", sandbox_only),
            ]
            if sys.platform == "linux":
                intentos.extend([
                    ("chrome (fallback linux)", {"channel": "chrome", **base_kwargs}),
                    ("chromium (fallback linux)", base_kwargs),
                ])

            for etiqueta, opts in intentos:
                try:
                    context = p.chromium.launch_persistent_context(**opts)
                    modo_iniciado = etiqueta
                    break
                except Exception as exc_nav:
                    ultimo_error = exc_nav

        if context is None:
            print(
                "\\n❌ No se pudo abrir Google Chrome ni Chromium de Playwright.\\n"
                "   Si dejaste abierta otra ventana de Chrome de TwoStock, ciérrala e intenta de nuevo.\\n"
                "   Si aún no instalaste Chromium de respaldo, ejecuta en consola:\\n"
                "   playwright install chromium\\n"
                f"   Detalle técnico: {ultimo_error}"
            )
            sys.exit(1)

        if browser_cdp is None:
            try:
                context.add_init_script("Object.defineProperty(navigator, 'webdriver', { get: () => undefined });")
            except Exception:
                pass

        print(f"🌐 Navegador iniciado: {modo_iniciado}")
        print(f"🗂 Perfil guardado en: {PERFIL_CHROME}")

        page = context.pages[0] if context.pages else context.new_page()
        hilo_consola = None
        servidor_puente = None
        try:
            servidor_puente = iniciar_servidor_puente(control)
            esperar_sesion_fb(page)
            instalar_panel_control(context, page, control)
            if auto_publicar and sys.stdin and sys.stdin.isatty():
                imprimir_ayuda_consola()
                hilo_consola = iniciar_lector_consola(control)
            else:
                print("ℹ Usa el botón flotante de Pausa/Reanudar arriba a la derecha del navegador.")

            lote_actual = pendientes
            ronda = 0
            interrumpido = False
            while True:
                ronda += 1
                es_reintento = ronda > 1
                fallidos_ronda: list[dict] = []
                fallidos_keys: set[str] = set()
                if es_reintento:
                    print(f"\\n🔁 === Reintento #{ronda - 1} ({len(lote_actual)} publicación(es) con error) ===")
                idx = 0
                while idx < len(lote_actual):
                    meta = control.meta_actual(len(lote_actual))
                    if idx >= meta or control.detener:
                        if control.detener:
                            interrumpido = True
                        break
                    if not control.esperar_si_pausado(page):
                        interrumpido = True
                        break
                    meta = control.meta_actual(len(lote_actual))
                    if idx >= meta or control.detener:
                        if control.detener:
                            interrumpido = True
                        break

                    pub = lote_actual[idx]
                    idx += 1
                    with control._lock:
                        control.idx_actual = idx
                        control.titulo_actual = str(pub.get("titulo") or "")
                        control.codigo_actual = str(pub.get("codigo") or "")
                    control.actualizar_ui(page, forzar=True)

                    prefijo_ronda = f"[Reintento {ronda - 1}] " if es_reintento else ""
                    print(f"\\n▶ {prefijo_ronda}[{idx}/{meta}] {pub['titulo']} — \${pub['precio_fb']} ({pub['key']})")
                    try:
                        resultado = publicar_item(
                            page,
                            pub,
                            auto_publicar=auto_publicar,
                            foto_cierre=foto_cierre,
                            control=control,
                        )
                        if resultado == "salir" or control.detener:
                            print("⏹ Detenido por el usuario.")
                            interrumpido = True
                            break
                        if resultado == "omitido":
                            omitidos += 1
                            control.omitidos_sesion = omitidos
                            control.actualizar_ui(page, forzar=True)
                            registro[pub["key"]] = {
                                "estado": "omitido",
                                "codigo": pub["codigo"],
                                "titulo": pub["titulo"],
                                "precio": pub["precio"],
                                "fecha": datetime.now().isoformat(timespec="seconds"),
                            }
                            guardar_registro(registro)
                            control.set_registro_snapshot(registro)
                            continue

                        publicados += 1
                        control.publicados_sesion = publicados
                        control.publicados_en_racha += 1
                        registro[pub["key"]] = {
                            "estado": "publicado",
                            "codigo": pub["codigo"],
                            "marca": pub["marca"],
                            "titulo": pub["titulo"],
                            "precio": pub["precio"],
                            "fotos": len(pub["fotos"]),
                            "fotos_subidas": int(pub.get("_fotos_subidas") or len(pub["fotos"])),
                            "fotos_esperadas": int(pub.get("_fotos_esperadas") or len(pub["fotos"])),
                            "version_script": "2.19",
                            "fecha": datetime.now().isoformat(timespec="seconds"),
                        }
                        guardar_registro(registro)
                        control.set_registro_snapshot(registro)
                        control.actualizar_ui(page, forzar=True)
                        print(f"   ✅ Registrado como publicado en {ARCHIVO_REGISTRO}")
                        print(f"   📊 Publicación {idx} de {meta} | ✅ {publicados} exitosas | ❌ {errores} con error")

                        meta = control.meta_actual(len(lote_actual))
                        if idx < meta and not control.detener:
                            if control.cada_cuantas > 0 and control.publicados_en_racha >= control.cada_cuantas:
                                control.publicados_en_racha = 0
                                mins_rest = control.pausa_tanda_min
                                vuelta = datetime.now() + timedelta(seconds=mins_rest * 60)
                                print(
                                    f"\\n☕ Tanda completada. Pausando {_formatear_min(mins_rest)} min "
                                    f"(vuelve aprox. {vuelta.strftime('%H:%M:%S')})."
                                )
                                print(f"   {RECORDATORIO_CONSOLA}")
                                if not control.dormir_interrumpible(mins_rest * 60.0, motivo="descanso_tanda", page=page):
                                    interrumpido = True
                                    break
                            else:
                                espera = random.randint(PAUSA_MIN_SEG, PAUSA_MAX_SEG)
                                print(f"   ⏳ Pausa de seguridad ({espera}s) antes del siguiente...")
                                print(f"   {RECORDATORIO_CONSOLA}")
                                if not control.dormir_interrumpible(espera, motivo="espera_seguridad", page=page):
                                    interrumpido = True
                                    break

                    except KeyboardInterrupt:
                        print("\\n⏹ Interrumpido por el usuario. Tu progreso quedó guardado.")
                        interrumpido = True
                        break
                    except Exception as exc:
                        errores += 1
                        control.errores_sesion = errores
                        control.actualizar_ui(page, forzar=True)
                        if pub["key"] not in fallidos_keys:
                            fallidos_keys.add(pub["key"])
                            fallidos_ronda.append(pub)
                        print(f"   ❌ Error en {pub['key']}: {exc}")
                        print(f"   📊 Publicación {idx} de {meta} | ✅ {publicados} exitosas | ❌ {errores} con error")
                        captura = CARPETA_ERRORES / f"error_r{ronda}_{idx:03d}.png"
                        try:
                            page.screenshot(path=str(captura), full_page=True)
                            print(f"   🖼 Captura guardada en {captura}")
                        except Exception:
                            pass
                        registro[pub["key"]] = {
                            "estado": "error",
                            "codigo": pub["codigo"],
                            "titulo": pub["titulo"],
                            "error": str(exc),
                            "fecha": datetime.now().isoformat(timespec="seconds"),
                        }
                        guardar_registro(registro)

                if interrumpido or not fallidos_ronda:
                    errores_pendientes = len(fallidos_ronda)
                    break

                if not (sys.stdin and sys.stdin.isatty()) or sin_preguntas:
                    errores_pendientes = len(fallidos_ronda)
                    break

                # Detener lector no bloqueante para leer limpiamente la respuesta del usuario
                control.consola_activa = False
                if hilo_consola is not None:
                    hilo_consola.join(timeout=0.5)
                    hilo_consola = None

                print(f"\\n🔁 Hubo {len(fallidos_ronda)} publicación(es) con error en esta pasada:")
                for item_err in fallidos_ronda[:10]:
                    print(f"   • {item_err['titulo']} ({item_err['key']})")
                if len(fallidos_ronda) > 10:
                    print(f"   ... y {len(fallidos_ronda) - 10} más.")

                try:
                    resp_retry = input("\\n¿Deseas intentar volver a publicar las que tuvieron error? [s/N]: ").strip().lower()
                except (EOFError, KeyboardInterrupt):
                    resp_retry = "n"

                if resp_retry not in ("s", "si", "sí", "y", "yes"):
                    errores_pendientes = len(fallidos_ronda)
                    break

                lote_actual = fallidos_ronda
                with control._lock:
                    control.limite_total = len(lote_actual)
                    control.detener = False
                    control.pausado = False
                    control.saltar_espera = False
                    control.publicados_en_racha = 0
                    control.pendientes_total = len(lote_actual)
                    control.fase = "activo"
                    control.espera_hasta = None
                    control._ui_sucio = True
                control.actualizar_ui(page, forzar=True)
                if auto_publicar and sys.stdin and sys.stdin.isatty():
                    hilo_consola = iniciar_lector_consola(control)
        finally:
            with control._lock:
                control.fase = "finalizado"
                control.espera_hasta = None
                control.consola_activa = False
            if hilo_consola is not None:
                hilo_consola.join(timeout=0.5)
            if servidor_puente is not None:
                try:
                    servidor_puente.shutdown()
                    servidor_puente.server_close()
                except Exception:
                    pass
            try:
                if browser_cdp is not None:
                    browser_cdp.close()
                else:
                    context.close()
            except Exception:
                pass

    print(
        f"\\n🏁 Resumen: {publicados} publicados, {omitidos} omitidos, "
        f"{errores_pendientes} con error pendiente ({errores} intentos fallidos en total) "
        f"| Log: {ARCHIVO_REGISTRO.resolve()}"
    )


def _debe_pausar() -> bool:
    return (
        "--sin-pausa" not in sys.argv
        and "--dry-run" not in sys.argv
        and bool(sys.stdin)
        and sys.stdin.isatty()
    )


if __name__ == "__main__":
    try:
        main()
    except SystemExit as exc:
        if exc.code not in (0, None) and _debe_pausar():
            input("\\nPulsa ENTER para cerrar esta ventana... ")
        raise
    except Exception:
        print("\\n❌ Ocurrió un error inesperado al ejecutar el script:\\n")
        traceback.print_exc()
        if _debe_pausar():
            input("\\nPulsa ENTER para cerrar esta ventana... ")
        sys.exit(1)
    else:
        if _debe_pausar():
            input("\\nProceso finalizado. Pulsa ENTER para cerrar esta ventana... ")
`;

  return { pythonCode, filename };
}

export function buildBrandStats(items: CatalogItem[]): { marca: string; count: number; avgP1: number; lowStock: number }[] {
  const map = new Map<string, { count: number; sumP1: number; lowStock: number }>();
  for (const it of items) {
    const cur = map.get(it.marca) ?? { count: 0, sumP1: 0, lowStock: 0 };
    cur.count += 1;
    cur.sumP1 += it.precio_1_dolares;
    if (it.existenciaNum <= 3) cur.lowStock += 1;
    map.set(it.marca, cur);
  }
  return [...map.entries()]
    .map(([marca, v]) => ({
      marca,
      count: v.count,
      avgP1: round2(v.sumP1 / v.count),
      lowStock: v.lowStock,
    }))
    .sort((a, b) => b.count - a.count);
}

export function buildCombinedPhotoOrganizerFilename(marca: string, suffix = ''): string {
  const cleanMarca = normalizeToken(marca || 'TODAS') || 'TODAS';
  const cleanSuffix = suffix ? `_${normalizeToken(suffix)}` : '';
  return `paso3y4_fotos_y_carpetas_${cleanMarca.toLowerCase()}${cleanSuffix.toLowerCase()}.py`;
}

export function buildCombinedPhotoOrganizerScript(
  items: CatalogItem[],
  options: {
    fecha_catalogo: string;
    factor_venta: number;
    marca: string;
    fotos_por_item?: number;
    carpeta_destino?: string;
    nota_publicacion?: string;
    ids?: string[];
  }
): { pythonCode: string; filename: string; jsonFilename: string; count: number } {
  const {
    fecha_catalogo,
    factor_venta,
    marca,
    fotos_por_item = 3,
    carpeta_destino = 'publicaciones por publicar',
    nota_publicacion = DEFAULT_NOTA_PUBLICACION,
    ids,
  } = options;

  const marcaSlug = normalizeToken(marca) || 'MARCA';
  const filename = buildCombinedPhotoOrganizerFilename(marca);
  const jsonFilename = `paso3_catalogo_${marcaSlug}.json`;
  const safeFotos = Math.max(1, Math.min(10, Math.round(fotos_por_item)));

  const formattedItems = items.map((row, idx) => {
    const idStr = ids?.[idx] ? String(ids[idx]).padStart(3, '0') : padId(idx + 1);
    return {
      id: idStr,
      codigo: row.codigo,
      marca: row.marca,
      item: row.item,
      precio_1_dolares: row.precio_1_dolares,
      precio_2_bolivares: row.precio_2_bolivares,
      precio_usd_venta: calcSalePrice(row.precio_1_dolares, factor_venta),
      precio_bs_venta: calcSalePrice(row.precio_2_bolivares, factor_venta),
      carpeta_unificada: buildCarpetaUnificada(idStr, row.marca, row.item),
    };
  });

  const metadataObj = {
    fecha_catalogo,
    factor_venta,
    marca,
    total: formattedItems.length,
    generado: new Date().toISOString(),
  };

  const pythonCode = `# -*- coding: utf-8 -*-
"""
TwoStock — Script TODO-EN-UNO (Paso 3 + Paso 4): Busca fotos HD y arma carpetas.
Marca / selección: ${marca.replace(/"""/g, "'''")}
Fecha catálogo: ${fecha_catalogo.replace(/"""/g, "'''")}
Total de repuestos: ${formattedItems.length}

Por defecto busca directo en la web (sin login ni captcha de Mercado Libre) abriendo
Chrome con Playwright, priorizando fotos de repuestos limpias y de Mercado Libre cuando
aparecen indexadas. Además guarda '${jsonFilename}' y genera 'revisar_fotos.html'.

Uso normal (recomendado — sin captchas ni login):
  python ${filename}

Opciones útiles:
  python ${filename} --solo-sin-fotos     # solo busca y descarga las carpetas que aún tienen 0 fotos
  python ${filename} --reemplazar-fotos   # re-descarga todas en HD original
  python ${filename} --desde 297 --hasta 327   # procesa únicamente ese rango por número (#)
  python ${filename} --ml                 # intenta entrar directo a Mercado Libre (puede pedir captcha)
  python ${filename} --sin-fotos          # solo crea carpetas, info.txt y datos.json
"""

from __future__ import annotations

import html as _html
import json
import random
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

CARPETA_SALIDA = Path(${escapePythonString(carpeta_destino.trim() || 'publicaciones por publicar')})
JSON_SALIDA = Path(${escapePythonString(jsonFilename)})
NOTA_PUBLICACION = ${escapePythonString(nota_publicacion.trim() || DEFAULT_NOTA_PUBLICACION)}
FOTOS_POR_ITEM = ${safeFotos}
FACTOR_VENTA = ${factor_venta}
TIMEOUT_SEGUNDOS = 22
MIN_BYTES_HD = 3000
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

ABREVIATURAS_REPUESTOS = {
    "EMPAC": "EMPACADURA",
    "EMPAQ": "EMPACADURA",
    "VALV": "VALVULA",
    "MANG": "MANGUERA",
    "RODAM": "RODAMIENTO",
    "REPAR": "REPARACION",
    "BOM": "BOMBA",
    "CAM": "CAMARA",
    "INYECT": "INYECTOR",
    "ALTERN": "ALTERNADOR",
    "FILT": "FILTRO",
    "MECAN": "MECANICO",
    "E-ETCH": "E-TECH",
}

METADATA = ${toPythonLiteral(metadataObj, 0)}

ITEMS = ${toPythonLiteral(formattedItems, 0)}


def _quitar_acentos(txt: str) -> str:
    norm = unicodedata.normalize("NFD", str(txt or ""))
    return "".join(c for c in norm if not unicodedata.combining(c))


def limpiar_consulta(txt: str) -> str:
    s = _quitar_acentos(txt).replace("\\n", " ")
    s = re.sub(r"\\bC/ESQUINA\\b", " ", s, flags=re.IGNORECASE)
    s = re.sub(r"\\bS/P\\b", " ", s, flags=re.IGNORECASE)
    s = re.sub(r"\\([^)]*\\)", " ", s)
    s = re.sub(r"\\[[^\\]]*\\]", " ", s)
    s = re.sub(r"(\\d),(\\d)", r"\\1.\\2", s)
    s = re.sub(r"[^a-zA-Z0-9.\\s/-]+", " ", s)
    s = re.sub(r"[-_/]+", " ", s)
    s = re.sub(r"\\s+", " ", s).strip()
    tokens = []
    for tok in s.split(" "):
        clean_tok = tok.strip(".")
        if not clean_tok:
            continue
        reempl = ABREVIATURAS_REPUESTOS.get(clean_tok.upper(), clean_tok)
        tokens.append(reempl)
    return " ".join(tokens).strip()


def extraer_codigo_oem(raw_item: str) -> str:
    tokens = re.sub(r"[^A-Z0-9-]+", " ", _quitar_acentos(raw_item).upper()).split()
    for tok in tokens:
        if len(tok) >= 5 and any(ch.isalpha() for ch in tok) and any(ch.isdigit() for ch in tok):
            if tok not in ("E-TECH", "MP8", "STD"):
                return tok
    return ""


def armar_consultas(item_marca: str, raw_item: str) -> list[str]:
    sin_paren = str(raw_item or "").split("(")[0].strip()
    limpio_item = limpiar_consulta(sin_paren or raw_item)
    limpio_full = limpiar_consulta(raw_item)
    limpio_marca = limpiar_consulta(item_marca)
    oem = extraer_codigo_oem(raw_item)

    contiene_marca = bool(limpio_marca) and limpio_marca.upper() in limpio_item.upper()
    completo = limpio_item if (contiene_marca or not limpio_marca) else f"{limpio_marca} {limpio_item}"
    full_con_marca = limpio_full if (contiene_marca or not limpio_marca) else f"{limpio_marca} {limpio_full}"
    palabras = [p for p in completo.split(" ") if p]
    palabras_item = [p for p in limpio_item.split(" ") if p]

    candidatas = [
        completo,
        f"{limpio_marca} {oem}".strip() if oem else "",
        full_con_marca,
        " ".join(palabras[:5]),
        " ".join(palabras[:4]),
        " ".join(palabras[:3]),
        " ".join(palabras_item[:4]),
    ]
    resultado: list[str] = []
    vistas: set[str] = set()
    for c in candidatas:
        q = c.strip()
        if len(q) >= 4 and q not in vistas:
            vistas.add(q)
            resultado.append(q)
    return resultado


def elegir_src_desde_atributos(attrs: dict[str, str]) -> str:
    srcset = attrs.get("data-srcset") or attrs.get("srcset") or ""
    if srcset:
        mejor_url = ""
        mejor_puntaje = -1.0
        for entrada in srcset.split(","):
            partes = entrada.strip().split()
            if not partes:
                continue
            url = partes[0].strip()
            if not url or url.startswith("data:"):
                continue
            desc = (partes[1] if len(partes) > 1 else "").lower()
            puntaje = 1.0
            try:
                if desc.endswith("w"):
                    puntaje = float(desc[:-1])
                elif desc.endswith("x"):
                    puntaje = float(desc[:-1]) * 1000.0
            except ValueError:
                puntaje = 1.0
            if puntaje > mejor_puntaje:
                mejor_puntaje = puntaje
                mejor_url = url
        if mejor_url:
            return mejor_url
    raw = attrs.get("data-src") or attrs.get("src") or ""
    if not raw or raw.startswith("data:") or "frontend-assets" in raw.lower() or raw.lower().endswith(".svg"):
        return ""
    return raw


def mejorar_url_ml(raw: str) -> str:
    if not raw or raw.startswith("data:"):
        return ""
    if "mlstatic.com" not in raw.lower():
        return raw
    u = re.sub(r"/D_Q_NP_(?:2X_)?", "/D_NQ_NP_", raw, flags=re.IGNORECASE)
    u = re.sub(r"-[A-Za-z]{1,2}\\.(jpg|jpeg|webp|png)(\\?.*)?$", r"-O.\\1\\2", u, flags=re.IGNORECASE)
    return u


class MLCardParser(HTMLParser):
    """Extrae enlaces, títulos e imágenes de tarjetas de listado Mercado Libre (respaldo HTML)."""

    def __init__(self) -> None:
        super().__init__()
        self.in_card = False
        self.card_depth = 0
        self.card_tag = ""
        self.cur_link = ""
        self.cur_title = ""
        self.cur_raw_img = ""
        self.capture_title = False
        self.results: list[dict] = []

    def _is_card_start(self, tag: str, cls: str) -> bool:
        return (
            "ui-search-layout__item" in cls
            or "poly-card" in cls
            or ("ui-search-result__wrapper" in cls)
        )

    def handle_starttag(self, tag: str, attrs_list: list[tuple[str, str | None]]) -> None:
        attrs = {k.lower(): (v or "") for k, v in attrs_list}
        cls = attrs.get("class", "")
        if not self.in_card and tag in ("li", "div", "section", "article") and self._is_card_start(tag, cls):
            self.in_card = True
            self.card_tag = tag
            self.card_depth = 1
            self.cur_link = ""
            self.cur_title = ""
            self.cur_raw_img = ""
            self.capture_title = False
            return

        if not self.in_card:
            return

        if tag == self.card_tag:
            self.card_depth += 1

        if tag == "a":
            href = attrs.get("href", "")
            if href and ("mercadolibre.com" in href or href.startswith("http")) and not self.cur_link:
                self.cur_link = href
                if "ui-search-link" in cls or "poly-component__title" in cls:
                    self.capture_title = True

        if tag in ("h2", "h3") or "poly-component__title" in cls:
            self.capture_title = True

        if tag == "img" and not self.cur_raw_img:
            src = elegir_src_desde_atributos(attrs)
            if src:
                self.cur_raw_img = src
                if not self.cur_title and attrs.get("alt"):
                    self.cur_title = attrs["alt"].strip()

    def handle_data(self, data: str) -> None:
        if self.in_card and self.capture_title:
            txt = data.strip()
            if txt and len(txt) > len(self.cur_title):
                self.cur_title = txt

    def handle_endtag(self, tag: str) -> None:
        if not self.in_card:
            return
        if tag in ("h2", "h3", "a"):
            self.capture_title = False
        if tag == self.card_tag:
            self.card_depth -= 1
            if self.card_depth <= 0:
                if self.cur_link and self.cur_raw_img:
                    self.results.append({
                        "link": self.cur_link,
                        "titulo": (self.cur_title or "Repuesto").strip(),
                        "raw_img": self.cur_raw_img,
                    })
                self.in_card = False


def fetch_html_http(url: str) -> str:
    esperas = [0.0, 2.5, 5.0]
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "es-VE,es;q=0.9,en;q=0.8",
    }
    ultimo_exc: Exception | None = None
    for pausa in esperas:
        if pausa > 0:
            time.sleep(pausa)
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT_SEGUNDOS) as resp:
                return resp.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as exc:
            ultimo_exc = exc
            if exc.code == 429 or exc.code >= 500:
                continue
            raise
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            ultimo_exc = exc
    if ultimo_exc:
        raise ultimo_exc
    raise RuntimeError("Error de red consultando Mercado Libre")


def es_bloqueo_ml(html_text: str, url_actual: str = "") -> bool:
    bajo = (html_text or "").lower()
    u = (url_actual or "").lower()
    return (
        "suspicious-traffic" in bajo
        or "account-verification" in bajo
        or "/gz/" in u
        or "/jms/" in u
        or "/lgz/" in u
        or "login" in u
        or "auth.mercadolibre" in u
        or "captcha" in bajo
        or "recaptcha" in bajo
        or "arkose" in bajo
        or "negativa de acceso" in bajo
        or "inicia sesion" in bajo
        or "inicia sesión" in bajo
        or ("soy humano" in bajo and "mlstatic" in bajo)
    )


def extraer_tarjetas_html(html_text: str) -> tuple[list[dict], bool]:
    parser = MLCardParser()
    parser.feed(html_text)
    cards = parser.results
    bloqueado = len(cards) == 0 and (es_bloqueo_ml(html_text) or len(html_text) < 4500)
    return cards, bloqueado


def extraer_tarjetas_playwright(pw_page) -> list[dict]:
    """Extrae tarjetas directamente del DOM vivo de Chrome (misma lógica robusta que el JS de Paso 3)."""
    try:
        items = pw_page.evaluate(
            r"""() => {
                const elegirImg = (el) => {
                    const imgs = [...el.querySelectorAll("img")];
                    for (const img of imgs) {
                        const srcset = img.getAttribute("data-srcset") || img.getAttribute("srcset") || "";
                        if (srcset) {
                            let bestUrl = "";
                            let bestScore = -1;
                            for (const ent of srcset.split(",")) {
                                const parts = ent.trim().split(/\\s+/);
                                const u = parts[0] || "";
                                if (!u || u.startsWith("data:") || /frontend-assets|\\.svg/i.test(u)) continue;
                                const d = (parts[1] || "").toLowerCase();
                                let sc = 1;
                                if (d.endsWith("w")) sc = parseFloat(d) || 1;
                                else if (d.endsWith("x")) sc = (parseFloat(d) || 1) * 1000;
                                if (sc > bestScore) { bestScore = sc; bestUrl = u; }
                            }
                            if (bestUrl) return bestUrl;
                        }
                        const raw = img.getAttribute("data-src") || img.currentSrc || img.getAttribute("src") || "";
                        if (!raw || raw.startsWith("data:") || /frontend-assets|\\.svg/i.test(raw)) continue;
                        if (raw.includes("mlstatic.com") || (img.naturalWidth || 100) >= 60) return raw;
                    }
                    return "";
                };

                let cards = [...document.querySelectorAll('.ui-search-layout__item, [class*="poly-card"], .ui-search-result__wrapper')];
                const out = [];
                const vistas = new Set();

                for (const el of cards) {
                    const a = el.querySelector("a.ui-search-link, a[class*='poly-component__title'], a[href*='articulo.mercadolibre'], a[href*='mercadolibre.com']");
                    const h = el.querySelector("h2, h3, [class*='poly-component__title']");
                    const link = a?.href || "";
                    const titulo = (h?.innerText || a?.innerText || "").trim().split("\\n")[0];
                    const raw_img = elegirImg(el);
                    if (!link || !raw_img || vistas.has(link)) continue;
                    vistas.add(link);
                    out.push({ link, titulo: titulo || "Repuesto", raw_img });
                }

                if (out.length === 0) {
                    const anchors = [...document.querySelectorAll("a[href*='articulo.mercadolibre'], a[href*='mercadolibre.com.ve/MLV']")];
                    for (const a of anchors) {
                        const card = a.closest("li, article, section, div") || a.parentElement;
                        if (!card) continue;
                        const raw_img = elegirImg(card);
                        const link = a.href || "";
                        if (!link || !raw_img || vistas.has(link)) continue;
                        vistas.add(link);
                        const titulo = (a.innerText || card.querySelector("h2,h3")?.innerText || "Repuesto").trim().split("\\n")[0];
                        out.push({ link, titulo, raw_img });
                    }
                }
                return out;
            }"""
        )
        return items if isinstance(items, list) else []
    except Exception:
        return []


def tarjetas_a_fotos(cards: list[dict]) -> list[dict]:
    vistas: set[str] = set()
    fotos: list[dict] = []
    for c in cards:
        raw_src = c.get("raw_img") or ""
        url_hd = mejorar_url_ml(raw_src)
        if not url_hd:
            continue
        clave = url_hd.split("?", 1)[0]
        if clave in vistas:
            continue
        vistas.add(clave)
        ext = ".webp"
        m_ext = re.search(r"\\.(jpg|jpeg|png|webp)(?:\\?|$)", url_hd, re.IGNORECASE)
        if m_ext:
            ext = "." + m_ext.group(1).lower()
            if ext == ".jpeg":
                ext = ".jpg"
        entry = {
            "archivo": f"foto_{len(fotos) + 1:02d}{ext}",
            "url_hd": url_hd,
            "url_publicacion": c.get("link") or url_hd,
            "titulo_origen": c.get("titulo") or "Repuesto",
        }
        if raw_src and raw_src != url_hd:
            entry["url_fallback"] = raw_src
        fotos.append(entry)
        if len(fotos) >= FOTOS_POR_ITEM:
            break
    return fotos


def esperar_verificacion_ml_si_hace_falta(pw_page) -> str:
    """Pausa SIN refrescar ni tocar Chrome hasta que el usuario inicie sesión y pulse ENTER (o elija 'w' para web)."""
    try:
        html_txt = pw_page.content()
        url_actual = pw_page.url
    except Exception:
        return "seguir"

    if not es_bloqueo_ml(html_txt, url_actual):
        return "seguir"

    try:
        pw_page.bring_to_front()
    except Exception:
        pass
    print("\\n⏸ Mercado Libre pidió iniciar sesión o resolver un captcha en Chrome.")
    print("   1) Completa el login y captcha tranquilo en Chrome (la página NO se refrescará).")
    print("   2) Cuando ya veas Mercado Libre abierto normalmente, vuelve aquí y pulsa ENTER.")
    print("   👉 O escribe 'w' + ENTER para buscar las fotos directo en la web sin login de ML.")
    try:
        resp = input("   [ENTER = listo, ya entré a ML | w = buscar directo en web]: ").strip().lower()
    except (EOFError, KeyboardInterrupt):
        return "web"
    if resp in ("w", "web"):
        return "web"
    return "reintentar"


def buscar_fotos_bing_pw(pw_page, q: str, agregar_repuesto: bool = True) -> list[dict]:
    """Busca fotos de repuestos en Bing Imágenes sin captchas ni inicio de sesión."""
    if pw_page is None:
        return []
    consulta_web = f"{q} repuesto" if (agregar_repuesto and "repuesto" not in q.lower()) else q
    url = f"https://www.bing.com/images/search?q={urllib.parse.quote(consulta_web)}"
    try:
        pw_page.goto(url, wait_until="domcontentloaded", timeout=20000)
        pw_page.wait_for_selector("a.iusc, img.mimg", timeout=6000)
        time.sleep(0.55)
        items = pw_page.evaluate(
            r"""() => {
                const out = [];
                const vistos = new Set();
                for (const a of document.querySelectorAll("a.iusc")) {
                    const mAttr = a.getAttribute("m");
                    if (!mAttr) continue;
                    try {
                        const info = JSON.parse(mAttr);
                        const murl = info.murl || "";
                        const turl = info.turl || "";
                        if (!murl || !murl.startsWith("http")) continue;
                        if (/facebook\\.com|instagram\\.com|tiktok\\.com|youtube\\.com|pinterest\\.|shutterstock\\.|istockphoto\\.|alamy\\.|dreamstime\\.|123rf\\.|depositphotos\\./i.test(murl)) continue;
                        if (vistos.has(murl)) continue;
                        vistos.add(murl);
                        const esMl = /mlstatic\\.com|mercadolibre/i.test(murl + " " + (info.purl || ""));
                        out.push({ link: info.purl || murl, titulo: info.t || "Repuesto", raw_img: murl, fallback: turl, prio: esMl ? 0 : 1 });
                    } catch {}
                }
                out.sort((a, b) => (a.prio ?? 1) - (b.prio ?? 1));
                if (out.length === 0) {
                    for (const img of document.querySelectorAll("img.mimg")) {
                        const src = img.getAttribute("src") || img.getAttribute("data-src") || "";
                        if (!src || !src.startsWith("http") || vistos.has(src)) continue;
                        vistos.add(src);
                        out.push({ link: src, titulo: img.alt || "Repuesto", raw_img: src, fallback: "" });
                    }
                }
                return out;
            }"""
        )
    except Exception:
        return []

    fotos: list[dict] = []
    for c in (items or []):
        u = str(c.get("raw_img") or "").strip()
        if not u:
            continue
        ext = ".jpg"
        m_ext = re.search(r"\\.(jpg|jpeg|png|webp)(?:\\?|$)", u, re.IGNORECASE)
        if m_ext:
            ext = "." + m_ext.group(1).lower()
            if ext == ".jpeg":
                ext = ".jpg"
        entry = {
            "archivo": f"foto_{len(fotos) + 1:02d}{ext}",
            "url_hd": u,
            "url_publicacion": str(c.get("link") or u),
            "titulo_origen": str(c.get("titulo") or "Repuesto"),
        }
        if c.get("fallback"):
            entry["url_fallback"] = str(c["fallback"])
        fotos.append(entry)
        if len(fotos) >= FOTOS_POR_ITEM:
            break
    return fotos


def buscar_fotos_ml(
    item_marca: str,
    raw_item: str,
    pw_page=None,
    permitir_respaldo_web: bool = True,
    solo_web: bool = False,
) -> tuple[list[dict], str, bool, bool]:
    consultas = armar_consultas(item_marca, raw_item)
    mejor: list[dict] = []
    consulta_usada = consultas[0] if consultas else raw_item
    vio_bloqueo = False
    cambio_a_web = solo_web

    if solo_web and pw_page is not None and consultas:
        for q_web in consultas[:3]:
            respaldo = buscar_fotos_bing_pw(pw_page, q_web, agregar_repuesto=True)
            if not respaldo:
                respaldo = buscar_fotos_bing_pw(pw_page, q_web, agregar_repuesto=False)
            if respaldo:
                return respaldo, f"{q_web} (web)", False, True
        return [], consulta_usada, False, True

    for q in consultas:
        url = f"https://listado.mercadolibre.com.ve/{urllib.parse.quote(q)}"
        cards: list[dict] = []
        if pw_page is not None:
            pw_page.goto(url, wait_until="domcontentloaded", timeout=35000)
            try:
                pw_page.wait_for_selector(
                    ".ui-search-layout__item, [class*='poly-card'], .ui-search-result__wrapper",
                    timeout=5500,
                )
            except Exception:
                pass
            try:
                pw_page.evaluate("window.scrollBy(0, 500)")
            except Exception:
                pass
            time.sleep(0.9)
            cards = extraer_tarjetas_playwright(pw_page)
            if not cards:
                try:
                    html_txt = pw_page.content()
                except Exception:
                    html_txt = ""
                if es_bloqueo_ml(html_txt, pw_page.url):
                    vio_bloqueo = True
                    accion = esperar_verificacion_ml_si_hace_falta(pw_page)
                    if accion == "web":
                        cambio_a_web = True
                        break
                    if accion == "reintentar":
                        pw_page.goto(url, wait_until="domcontentloaded", timeout=35000)
                        try:
                            pw_page.wait_for_selector(
                                ".ui-search-layout__item, [class*='poly-card'], .ui-search-result__wrapper",
                                timeout=6000,
                            )
                        except Exception:
                            pass
                        time.sleep(0.9)
                        cards = extraer_tarjetas_playwright(pw_page)
                if not cards and html_txt:
                    cards, _ = extraer_tarjetas_html(html_txt)
        else:
            html_txt = fetch_html_http(url)
            cards, bloq = extraer_tarjetas_html(html_txt)
            if bloq:
                vio_bloqueo = True
                break

        encontradas = tarjetas_a_fotos(cards)
        if len(encontradas) > len(mejor):
            mejor = encontradas
            consulta_usada = q
        if len(mejor) >= FOTOS_POR_ITEM:
            break
        time.sleep(random.uniform(0.55, 0.95))

    if len(mejor) == 0 and (permitir_respaldo_web or cambio_a_web) and pw_page is not None and consultas:
        for q_web in consultas[:3]:
            respaldo = buscar_fotos_bing_pw(pw_page, q_web)
            if respaldo:
                return respaldo, f"{q_web} (web)", vio_bloqueo, cambio_a_web

    return mejor, consulta_usada, vio_bloqueo, cambio_a_web


def generar_urls_hd(url: str, fallback: str = "") -> list[str]:
    candidatas: list[str] = []
    vistas: set[str] = set()

    def agregar(u: str) -> None:
        limpia = (u or "").strip()
        if limpia and limpia not in vistas:
            vistas.add(limpia)
            candidatas.append(limpia)

    for base in (url, fallback):
        limpia = (base or "").strip()
        if not limpia:
            continue
        if "mlstatic.com" in limpia.lower():
            partes = limpia.split("?", 1)
            sin_q = partes[0]
            cola_q = f"?{partes[1]}" if len(partes) > 1 else ""
            m = re.search(r"-([A-Za-z]{1,2})\\.(jpg|jpeg|webp|png)$", sin_q, re.IGNORECASE)
            if m:
                ext_orig = m.group(2).lower()
                ext_alt = "jpg" if ext_orig == "webp" else "webp"
                prefijo = sin_q[: m.start()]
                pref_nq = re.sub(r"/D_Q_NP_", "/D_NQ_NP_", prefijo, flags=re.IGNORECASE)
                pref_nq_1x = re.sub(r"/D_NQ_NP_2X_", "/D_NQ_NP_", pref_nq, flags=re.IGNORECASE)
                pref_nq_2x = (
                    pref_nq
                    if "/D_NQ_NP_2X_" in pref_nq.upper()
                    else re.sub(r"/D_NQ_NP_", "/D_NQ_NP_2X_", pref_nq, count=1, flags=re.IGNORECASE)
                )
                agregar(f"{pref_nq_1x}-O.{ext_orig}{cola_q}")
                agregar(f"{pref_nq_1x}-O.{ext_alt}{cola_q}")
                agregar(f"{pref_nq_2x}-O.{ext_orig}{cola_q}")
                agregar(f"{pref_nq_2x}-F.{ext_orig}{cola_q}")
                agregar(f"{pref_nq_2x}-F.{ext_alt}{cola_q}")
        agregar(limpia)

    return candidatas


def descargar_imagen(url: str, destino: Path, fallback: str = "", reemplazar: bool = False) -> bool:
    if not reemplazar and destino.is_file() and destino.stat().st_size > 0:
        return True
    mejor_data = b""
    ultimo_exc: Exception | None = None
    for candidata in generar_urls_hd(url, fallback):
        headers = {
            "User-Agent": USER_AGENT,
            "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        }
        es_ml_cdn = "mlstatic.com" in candidata.lower() or "mercadolibre" in candidata.lower()
        if es_ml_cdn:
            headers["Referer"] = "https://www.mercadolibre.com.ve/"
        req = urllib.request.Request(candidata, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=(TIMEOUT_SEGUNDOS if es_ml_cdn else 10)) as resp:
                ct = (resp.headers.get("Content-Type") or "").lower()
                if "text/html" in ct or "application/json" in ct:
                    continue
                data = resp.read()
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            ultimo_exc = exc
            continue
        if not data or data[:15].lstrip().lower().startswith((b"<!doctype", b"<html")):
            continue
        if len(data) >= MIN_BYTES_HD:
            destino.write_bytes(data)
            return True
        if len(data) > len(mejor_data):
            mejor_data = data
    if mejor_data:
        destino.write_bytes(mejor_data)
        return True
    if ultimo_exc:
        raise ultimo_exc
    return False


def limpiar_nombre_carpeta(nombre: str) -> str:
    limpio = str(nombre or "").strip()
    limpio = re.sub(r'[<>:"/\\\\|?*]+', "_", limpio)
    limpio = re.sub(r"\\s+", " ", limpio).strip(" .")
    return limpio[:140] or "sin_nombre"


def slug_mayus(texto: str) -> str:
    txt = _quitar_acentos(texto)
    txt = re.sub(r"[^a-zA-Z0-9]+", "_", txt).strip("_").upper()
    return txt or "SIN_NOMBRE"


def fmt_precio(valor) -> str:
    if valor is None or valor == "":
        return "0.00"
    try:
        return f"{float(valor):.2f}"
    except (TypeError, ValueError):
        return str(valor)


def leer_arg(args: list[str], bandera: str) -> str | None:
    for i, a in enumerate(args):
        if a == bandera and i + 1 < len(args):
            return args[i + 1]
        if a.startswith(bandera + "="):
            return a.split("=", 1)[1]
    return None


def construir_info_txt(pub: dict, fotos: list[dict]) -> str:
    raw_item = str(pub.get("item") or "").strip()
    raw_marca = str(pub.get("marca") or "").strip()
    item_sin_par = re.sub(rf"\\s*[\\(\\[]\\s*{re.escape(raw_marca)}\\s*[\\)\\]]", "", raw_item, flags=re.IGNORECASE).strip() if raw_marca else raw_item
    titulo_limpio = item_sin_par if (not raw_marca or raw_marca.upper() in item_sin_par.upper()) else f"{item_sin_par} {raw_marca}"
    lineas = [
        f"TITULO: {raw_item}",
        f"MARCA: {raw_marca}",
        f"CODIGO: {pub['codigo']}",
        f"PRECIO 1 ($ COSTO): {fmt_precio(pub['precio_1_dolares'])}",
        f"PRECIO 1 ($ VENTA): {fmt_precio(pub['precio_usd_venta'])}",
        f"PRECIO 2 (BS COSTO): {fmt_precio(pub['precio_2_bolivares'])}",
        f"PRECIO 2 (BS VENTA): {fmt_precio(pub['precio_bs_venta'])}",
        "",
        "--- TEXTO PARA PUBLICAR ---",
        titulo_limpio,
        f"Marca: {raw_marca}",
        f"Código: {pub['codigo']}",
    ]
    if NOTA_PUBLICACION:
        lineas.extend(["", NOTA_PUBLICACION])
    if fotos:
        lineas.extend(["", "--- FOTOS DE ORIGEN ---"])
        for f in fotos:
            lineas.append(f"- {f['archivo']}: {f.get('url_publicacion') or f.get('url_hd', '')}")
    return "\\n".join(lineas) + "\\n"


def generar_revisar_fotos_html(carpeta_salida: Path, resumen_items: list[dict]) -> Path:
    tarjetas_json = json.dumps(resumen_items, ensure_ascii=False)
    html_doc = f"""<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Revisor de fotos — TwoStock</title>
<style>
  :root {{ color-scheme: dark; }}
  body {{ margin:0; font-family: system-ui, -apple-system, Segoe UI, sans-serif; background:#111215; color:#F4F6F9; }}
  header {{ position:sticky; top:0; z-index:10; background:#16181D; border-bottom:1px solid #282C35; padding:14px 20px; display:flex; flex-wrap:wrap; gap:12px; align-items:center; justify-content:space-between; }}
  h1 {{ margin:0; font-size:18px; }}
  .stats {{ font-size:13px; color:#98A1B0; font-family:ui-monospace, monospace; }}
  .controls {{ display:flex; flex-wrap:wrap; gap:8px; align-items:center; }}
  button {{ background:#1B1E24; color:#D2D7E0; border:1px solid #2C313C; border-radius:8px; padding:7px 12px; font-size:12.5px; cursor:pointer; }}
  button.active {{ background:#33C6F4; color:#0B0D11; border-color:#33C6F4; font-weight:700; }}
  input {{ background:#111215; color:#F4F6F9; border:1px solid #2C313C; border-radius:8px; padding:7px 11px; font-size:12.5px; min-width:220px; }}
  main {{ padding:18px 20px; display:grid; grid-template-columns:repeat(auto-fill, minmax(290px, 1fr)); gap:14px; }}
  .card {{ background:#16181D; border:1px solid #282C35; border-radius:12px; padding:12px; display:flex; flex-direction:column; gap:10px; }}
  .card.cero {{ border-color:rgba(239,68,68,0.55); background:#1D1417; }}
  .card.una {{ border-color:rgba(245,158,11,0.5); }}
  .top {{ display:flex; justify-content:space-between; gap:8px; align-items:flex-start; }}
  .code {{ font-family:ui-monospace, monospace; font-size:12px; color:#33C6F4; }}
  .badge {{ font-family:ui-monospace, monospace; font-size:11px; padding:2px 7px; border-radius:6px; background:#1B1E24; color:#34D399; }}
  .card.cero .badge {{ background:rgba(239,68,68,0.18); color:#FCA5A5; }}
  .card.una .badge {{ background:rgba(245,158,11,0.18); color:#FCD34D; }}
  .title {{ font-size:13px; font-weight:600; line-height:1.35; }}
  .thumbs {{ display:grid; grid-template-columns:repeat(3,1fr); gap:6px; }}
  .thumbs a {{ display:block; background:#0B0D11; border:1px solid #232730; border-radius:8px; overflow:hidden; aspect-ratio:1/1; }}
  .thumbs img {{ width:100%; height:100%; object-fit:cover; display:block; }}
  .empty {{ padding:18px 8px; text-align:center; font-size:12px; color:#FCA5A5; border:1px dashed rgba(239,68,68,0.4); border-radius:8px; }}
  .foot {{ display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:11.5px; color:#8E97A6; margin-top:auto; }}
  .ml {{ color:#33C6F4; text-decoration:none; font-weight:600; }}
</style>
</head>
<body>
<header>
  <div>
    <h1>Revisor de fotos — TwoStock</h1>
    <div class="stats" id="stats"></div>
  </div>
  <div class="controls">
    <button data-f="todas" class="active">Todas</button>
    <button data-f="cero">Sin fotos (0)</button>
    <button data-f="una">Solo 1 foto</button>
    <button data-f="ok">Completas (2+)</button>
    <input id="q" type="search" placeholder="Buscar código, marca o repuesto..." />
  </div>
</header>
<main id="grid"></main>
<script>
const ITEMS = {tarjetas_json};
let filtro = 'todas';
const grid = document.getElementById('grid');
const stats = document.getElementById('stats');
const qInput = document.getElementById('q');
const ceroCount = ITEMS.filter(x => x.fotos.length === 0).length;
const unaCount = ITEMS.filter(x => x.fotos.length === 1).length;
const okCount = ITEMS.filter(x => x.fotos.length >= 2).length;
stats.textContent = ITEMS.length + ' carpetas · ' + okCount + ' completas · ' + unaCount + ' con 1 foto · ' + ceroCount + ' sin fotos';

function esc(s) {{ return String(s||'').replace(/[&<>"]/g, c => ({{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}})[c]); }}
function render() {{
  const q = qInput.value.trim().toLowerCase();
  const list = ITEMS.filter(it => {{
    if (filtro === 'cero' && it.fotos.length !== 0) return false;
    if (filtro === 'una' && it.fotos.length !== 1) return false;
    if (filtro === 'ok' && it.fotos.length < 2) return false;
    if (!q) return true;
    return (it.codigo + ' ' + it.marca + ' ' + it.titulo + ' ' + it.id).toLowerCase().includes(q);
  }});
  grid.innerHTML = list.map(it => {{
    const cls = it.fotos.length === 0 ? 'cero' : (it.fotos.length === 1 ? 'una' : '');
    const thumbs = it.fotos.length
      ? '<div class="thumbs">' + it.fotos.map(f => '<a href="' + f.href + '" target="_blank"><img loading="lazy" src="' + f.href + '" alt="" /></a>').join('') + '</div>'
      : '<div class="empty">Sin fotos descargadas</div>';
    return '<article class="card ' + cls + '">' +
      '<div class="top"><span class="code">#' + esc(it.id) + ' · ' + esc(it.codigo) + ' · ' + esc(it.marca) + '</span><span class="badge">' + it.fotos.length + ' foto(s)</span></div>' +
      '<div class="title">' + esc(it.titulo) + '</div>' +
      thumbs +
      '<div class="foot"><span>Venta: $' + esc(it.precio) + '</span><a class="ml" href="' + it.ml_url + '" target="_blank">Buscar en ML ↗</a></div>' +
      '</article>';
  }}).join('');
}}
document.querySelectorAll('button[data-f]').forEach(btn => btn.addEventListener('click', () => {{
  document.querySelectorAll('button[data-f]').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  filtro = btn.dataset.f;
  render();
}}));
qInput.addEventListener('input', render);
render();
</script>
</body>
</html>"""
    ruta_html = carpeta_salida / "revisar_fotos.html"
    ruta_html.write_text(html_doc, encoding="utf-8")
    return ruta_html


def abrir_navegador_playwright():
    from playwright.sync_api import sync_playwright

    pw_mgr = sync_playwright().start()
    perfil_ml = Path(__file__).resolve().parent / "perfil_ml_twostock"
    perfil_ml.mkdir(parents=True, exist_ok=True)
    args_chrome = ["--start-maximized", "--disable-blink-features=AutomationControlled", "--no-first-run"]

    ultimo_exc = None
    # Abre Chrome maximizado con no_viewport=True (evita captchas cortados/torcidos) y sin silenciar audio
    for kwargs in (
        {"user_data_dir": str(perfil_ml), "channel": "chrome", "headless": False, "no_viewport": True, "locale": "es-VE", "args": args_chrome, "ignore_default_args": ["--enable-automation", "--mute-audio"]},
        {"user_data_dir": str(perfil_ml), "headless": False, "no_viewport": True, "locale": "es-VE", "args": args_chrome, "ignore_default_args": ["--enable-automation", "--mute-audio"]},
        {"user_data_dir": str(perfil_ml), "channel": "msedge", "headless": False, "no_viewport": True, "locale": "es-VE", "args": args_chrome, "ignore_default_args": ["--enable-automation", "--mute-audio"]},
        {"user_data_dir": str(perfil_ml), "headless": False, "no_viewport": True, "locale": "es-VE", "args": args_chrome},
    ):
        try:
            ctx = pw_mgr.chromium.launch_persistent_context(**kwargs)
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            try:
                page.add_init_script("Object.defineProperty(navigator, 'webdriver', { get: () => undefined });")
            except Exception:
                pass
            return pw_mgr, ctx, page
        except Exception as exc:
            ultimo_exc = exc
            continue
    pw_mgr.stop()
    raise RuntimeError(str(ultimo_exc or "No se pudo abrir Chrome con Playwright"))


def main() -> None:
    args = sys.argv[1:]
    sin_fotos = "--sin-fotos" in args
    reemplazar_fotos = "--reemplazar-fotos" in args
    solo_sin_fotos = "--solo-sin-fotos" in args
    solo_ml = "--solo-ml" in args
    modo_web = ("--ml" not in args and not solo_ml) or ("--web" in args)
    usar_navegador = ("--http" not in args and "--sin-navegador" not in args) or ("--navegador" in args)

    desde_arg = leer_arg(args, "--desde")
    hasta_arg = leer_arg(args, "--hasta")
    desde_n = int(desde_arg) if desde_arg and desde_arg.isdigit() else None
    hasta_n = int(hasta_arg) if hasta_arg and hasta_arg.isdigit() else None

    CARPETA_SALIDA.mkdir(parents=True, exist_ok=True)
    lista = list(ITEMS)
    if desde_n is not None or hasta_n is not None:
        lo = desde_n or 1
        hi = hasta_n or 999999
        lista = [it for it in lista if lo <= int(it["id"]) <= hi]

    pw_ctx = None
    pw_mgr = None
    pw_page = None
    if usar_navegador and not sin_fotos:
        try:
            msg_nav = "🌐 Abriendo Chrome (búsqueda web directa sin captchas)..." if modo_web else "🌐 Abriendo Chrome (modo Mercado Libre)..."
            print(msg_nav)
            pw_mgr, pw_ctx, pw_page = abrir_navegador_playwright()
        except Exception as exc:
            print(f"⚠ No se pudo abrir Playwright/Chrome ({exc}). Probando HTTP directo...")
            pw_page = None

    catalogo_json: list[dict] = []
    sin_fotos_carpetas: list[str] = []
    resumen_html: list[dict] = []
    fotos_ok = 0
    fotos_err = 0
    bloqueos_ml = 0

    print(f"▶ TwoStock Paso 3+4 unificado: {len(lista)} repuestos -> '{CARPETA_SALIDA}/' (factor x{FACTOR_VENTA:.2f})")

    try:
        for idx, pub in enumerate(lista, start=1):
            id_str = str(pub["id"])
            marca = str(pub["marca"])
            codigo = str(pub["codigo"])
            titulo = str(pub["item"])
            precio_label = fmt_precio(pub["precio_usd_venta"])
            carpeta_nombre = limpiar_nombre_carpeta(f"{pub['carpeta_unificada']} - \${precio_label}")
            sub_marca = limpiar_nombre_carpeta(slug_mayus(marca))
            destino = CARPETA_SALIDA / sub_marca / carpeta_nombre
            destino.mkdir(parents=True, exist_ok=True)

            locales_previas = sorted(
                f for f in destino.iterdir()
                if f.is_file() and f.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"} and f.stat().st_size > 0
            )
            if solo_sin_fotos and len(locales_previas) > 0:
                resumen_html.append({
                    "id": id_str,
                    "codigo": codigo,
                    "marca": marca,
                    "titulo": titulo,
                    "precio": precio_label,
                    "fotos": [{"nombre": f.name, "href": urllib.parse.quote(f"{sub_marca}/{destino.name}/{f.name}", safe="/")} for f in locales_previas],
                    "ml_url": f"https://listado.mercadolibre.com.ve/{urllib.parse.quote(f'{marca} {titulo}'.strip())}",
                })
                continue

            fotos: list[dict] = []
            consulta_usada = ""
            error_msg = None
            descargadas_item = 0

            if not sin_fotos:
                try:
                    fotos, consulta_usada, bloqueado, cambio_a_web = buscar_fotos_ml(
                        marca,
                        titulo,
                        pw_page=pw_page,
                        permitir_respaldo_web=(not solo_ml),
                        solo_web=modo_web,
                    )
                    if cambio_a_web:
                        modo_web = True
                    if bloqueado:
                        bloqueos_ml += 1
                except Exception as exc:
                    error_msg = str(exc)

                for _f_idx, foto in enumerate(fotos, start=1):
                    nombre_archivo = limpiar_nombre_carpeta(foto["archivo"])
                    ultimo_exc = None
                    for intento in range(2):
                        try:
                            if descargar_imagen(foto["url_hd"], destino / nombre_archivo, fallback=foto.get("url_fallback", ""), reemplazar=reemplazar_fotos):
                                fotos_ok += 1
                                descargadas_item += 1
                            ultimo_exc = None
                            break
                        except Exception as exc:
                            ultimo_exc = exc
                            if intento == 0:
                                time.sleep(1.2)
                    if ultimo_exc is not None:
                        fotos_err += 1
                    time.sleep(0.15)

                if descargadas_item == 0:
                    sin_fotos_carpetas.append(f"[{id_str}] {sub_marca}/{destino.name}")

            (destino / "info.txt").write_text(construir_info_txt(pub, fotos), encoding="utf-8")
            datos_ordenados = {
                "id": id_str,
                "codigo": codigo,
                "marca": marca,
                "titulo": titulo,
                "precio_1_dolares": pub["precio_1_dolares"],
                "precio_1_venta_usd": pub["precio_usd_venta"],
                "precio_2_bolivares": pub["precio_2_bolivares"],
                "precio_2_venta_bs": pub["precio_bs_venta"],
                "carpeta": str(destino),
                "fotos": fotos,
            }
            (destino / "datos.json").write_text(json.dumps(datos_ordenados, ensure_ascii=False, indent=2), encoding="utf-8")

            catalogo_json.append({**pub, "fotos": fotos, "error": error_msg})
            archivos_locales = sorted(
                f.name for f in destino.iterdir()
                if f.is_file() and f.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"} and f.stat().st_size > 0
            )
            resumen_html.append({
                "id": id_str,
                "codigo": codigo,
                "marca": marca,
                "titulo": titulo,
                "precio": precio_label,
                "fotos": [{"nombre": fn, "href": urllib.parse.quote(f"{sub_marca}/{destino.name}/{fn}", safe="/")} for fn in archivos_locales],
                "ml_url": f"https://listado.mercadolibre.com.ve/{urllib.parse.quote(f'{marca} {titulo}'.strip())}",
            })
            estado_ico = "✅" if (descargadas_item > 0 or len(archivos_locales) > 0 or sin_fotos) else "⚠"
            extra = f" (prueba: {consulta_usada})" if (descargadas_item == 0 and not sin_fotos and consulta_usada) else ""
            print(f"{estado_ico} [{idx:03d}/{len(lista):03d}] #{id_str} {destino.name} ({descargadas_item} nuevas, {len(archivos_locales)} total){extra}")
            if not sin_fotos:
                time.sleep(random.uniform(0.7, 1.15))
    finally:
        if pw_ctx is not None:
            try:
                pw_ctx.close()
            except Exception:
                pass
        if pw_mgr is not None:
            try:
                pw_mgr.stop()
            except Exception:
                pass

    JSON_SALIDA.write_text(
        json.dumps({"metadata": METADATA, "catalogo": catalogo_json}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    ruta_html = generar_revisar_fotos_html(CARPETA_SALIDA, resumen_html)

    print(f"\\n🏁 Finalizado: {len(lista)} ítems | {fotos_ok} fotos HD descargadas | {fotos_err} errores")
    print(f"📄 JSON generado (puedes subirlo en el Paso 3B de TwoStock): {JSON_SALIDA.resolve()}")
    print(f"🖼 Revisor visual generado (ábrelo con doble clic antes de publicar): {ruta_html.resolve()}")
    if bloqueos_ml > 0:
        if pw_page is None:
            print("\\n🚨 Mercado Libre bloqueó la descarga HTTP directa (suspicious-traffic).")
            print("   👉 Solución: ejecuta la opción [1] de 00_INICIAR_TWOSTOCK.bat (pip install --upgrade playwright pillow && playwright install chromium)")
            print("   👉 O usa el Paso 3 clásico pegando el script JS dentro de tu Chrome ya logueado en mercadolibre.com.ve.")
        else:
            print("\\nℹ Mercado Libre mostró verificación en alguna consulta; si quedó alguna en 0 fotos, inicia sesión en esa ventana de Chrome y vuelve a correr con --solo-sin-fotos.")
    if sin_fotos_carpetas:
        print(f"\\n⚠ {len(sin_fotos_carpetas)} carpeta(s) sin fotos:")
        for sf in sin_fotos_carpetas[:15]:
            print(f"   • {sf}")
        if len(sin_fotos_carpetas) > 15:
            print(f"   ... y {len(sin_fotos_carpetas) - 15} más.")


if __name__ == "__main__":
    main()
`;

  return {
    pythonCode,
    filename,
    jsonFilename,
    count: formattedItems.length,
  };
}

export function buildWindowsLauncherBat(options: {
  combinedScript?: string;
  step4Script?: string;
  jsonFilename?: string;
  step5Script?: string;
  autoReplyScript?: string;
  carpetaDestino?: string;
}): { batCode: string; filename: string } {
  const combined = options.combinedScript || 'paso3y4_fotos_y_carpetas.py';
  const step4 = options.step4Script || 'paso4_organizar.py';
  const jsonFile = options.jsonFilename || 'paso3_catalogo.json';
  const step5 = options.step5Script || 'paso5_publicar_fb.py';
  const autoReply = options.autoReplyScript || 'bot_respuestas_fb.py';
  const carpeta = options.carpetaDestino?.trim() || 'publicaciones por publicar';

  const batCode = `@echo off
chcp 65001 >nul
cd /d "%~dp0"
title TwoStock — Panel rapido en Windows

set "PYCMD="
where python >nul 2>nul && set "PYCMD=python"
if "%PYCMD%"=="" (
  where py >nul 2>nul && set "PYCMD=py"
)
if "%PYCMD%"=="" (
  echo [ERROR] No se encontro Python 3 instalado en esta PC.
  echo Descargalo desde https://www.python.org/downloads/ marcando "Add Python to PATH".
  pause
  exit /b 1
)

:MENU
cls
echo ============================================================
echo   TWOSTOCK — ASISTENTE DE OPERACION DIARIA
echo   Carpeta actual: %CD%
echo ============================================================
echo.
echo   [1] Instalar o actualizar herramientas (playwright + pillow)
echo   [2] Buscar fotos HD y crear carpetas (Todo-en-uno: ${combined})
echo   [3] Solo re-descargar fotos en HD desde JSON (${step4})
echo   [4] Abrir revisor visual de fotos (${carpeta}\\revisar_fotos.html)
echo   [5] Simular publicacion en Facebook (--dry-run)
echo   [6] Publicar en Facebook Marketplace (${step5})
echo   [7] Iniciar Bot Auto-Respuestas FB (${autoReply})
echo   [0] Salir
echo.
set /p OP="Elige una opcion y pulsa ENTER: "

if "%OP%"=="1" (
  %PYCMD% -m pip install --upgrade playwright pillow
  %PYCMD% -m playwright install chromium
  pause
  goto MENU
)
if "%OP%"=="2" (
  if exist "${combined}" (
    %PYCMD% "${combined}"
  ) else (
    echo No se encontro "${combined}" en esta carpeta. Descargalo desde TwoStock.
  )
  pause
  goto MENU
)
if "%OP%"=="3" (
  if exist "${step4}" (
    %PYCMD% "${step4}" "${jsonFile}" --reemplazar-fotos
  ) else (
    echo No se encontro "${step4}" en esta carpeta. Descargalo desde el Paso 4.
  )
  pause
  goto MENU
)
if "%OP%"=="4" (
  if exist "${carpeta}\\revisar_fotos.html" (
    start "" "${carpeta}\\revisar_fotos.html"
  ) else if exist "revisar_fotos.html" (
    start "" "revisar_fotos.html"
  ) else (
    echo Aun no existe revisar_fotos.html. Ejecuta primero la opcion [2] o [3].
    pause
  )
  goto MENU
)
if "%OP%"=="5" (
  if exist "${carpeta}\\${step5}" (
    pushd "${carpeta}"
    %PYCMD% "${step5}" --dry-run
    popd
  ) else if exist "${step5}" (
    %PYCMD% "${step5}" --dry-run
  ) else (
    echo No se encontro "${step5}". Descargalo desde el Paso 5.
  )
  pause
  goto MENU
)
if "%OP%"=="6" (
  if exist "${carpeta}\\${step5}" (
    pushd "${carpeta}"
    %PYCMD% "${step5}"
    popd
  ) else if exist "${step5}" (
    %PYCMD% "${step5}"
  ) else (
    echo No se encontro "${step5}". Descargalo desde el Paso 5.
  )
  pause
  goto MENU
)
if "%OP%"=="7" (
  if exist "${autoReply}" (
    %PYCMD% "${autoReply}"
  ) else (
    echo No se encontro "${autoReply}". Descargalo desde Auto-Respuestas FB.
  )
  pause
  goto MENU
)
if "%OP%"=="0" exit /b 0
goto MENU
`.replace(/\n/g, '\r\n');

  return { batCode, filename: '00_INICIAR_TWOSTOCK.bat' };
}


