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
  }
): EnrichedCatalogJson {
  const { fecha_catalogo, factor_venta, marca, photosByCodigo, errorsByCodigo } = options;

  const catalogo: EnrichedCatalogItem[] = items.map((row, idx) => {
    const id = padId(idx + 1);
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
  const lines = [
    `${entry.item} (${entry.marca})`,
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
  }
): string {
  const { fecha_catalogo, factor_venta, marca, fotos_por_item = 3 } = options;
  const isMultiBrand = marca === 'TODAS' || new Set(items.map((i) => i.marca)).size > 1;

  const formattedItems = items.map((row) => {
    const base = {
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

    async function buscar(q) {
      const res = await fetch(\`https://listado.mercadolibre.com.ve/\${encodeURIComponent(q)}\`, { credentials: "include" });
      if (!res.ok) throw new Error(\`HTTP \${res.status}\`);
      const doc = new DOMParser().parseFromString(await res.text(), "text/html");
      const cards = [...doc.querySelectorAll('.ui-search-layout__item, [class*="poly-card"]')];
      const vistas = new Set(), fotos = [];
      for (const el of cards) {
        const a = el.querySelector("a.ui-search-link, a[href*='mercadolibre.com.ve']");
        const h = el.querySelector("h2, .poly-component__title");
        const img = el.querySelector("img");
        const link = a?.href || "", titulo = (h?.innerText || a?.innerText || "").trim().split("\\n")[0];
        const rawSrc = img?.getAttribute("data-src") || img?.getAttribute("src") || "";
        const url_hd = rawSrc && !rawSrc.startsWith("data:")
          ? rawSrc.replace(/-[IVSTQ]\\.(jpg|jpeg|webp|png)/i, "-O.$1") : "";
        if (!link || !titulo || !url_hd) continue;
        const clave = url_hd.split("?")[0];
        if (vistas.has(clave)) continue;
        vistas.add(clave);
        fotos.push({
          archivo: \`foto_\${String(fotos.length + 1).padStart(2, "0")}.webp\`,
          url_hd,
          url_publicacion: link,
          titulo_origen: titulo
        });
        if (fotos.length >= FOTOS_POR_ITEM) break;
      }
      return fotos;
    }

    const catalogo = [];
    console.log(\`▶ Procesando \${lista.length} ítems de \${marca}...\`);
    for (let i = 0; i < lista.length; i++) {
      const it = lista[i];
      const itemMarca = it.marca || marca;
      const id = String(i + 1).padStart(3, "0");
      const precio_usd_venta = it.venta_dolares ?? r2(it.precio_1_dolares * FACTOR_VENTA);
      const precio_bs_venta = it.venta_bolivares ?? r2(it.precio_2_bolivares * FACTOR_VENTA);
      let fotos = [], error = null;
      try {
        fotos = await buscar(\`\${itemMarca} \${it.item}\`);
        console.log(\`✅ [\${id}] \${it.item} -> \${fotos.length} fotos | Venta: \${precio_usd_venta} dólares / \${precio_bs_venta} bolívares\`);
      } catch (e) {
        error = e.message;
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
      await sleep(550);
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
    console.log(\`🏁 Listo -> \${outFile}\`);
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
"""

import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path

CARPETA_SALIDA = Path(${escapePythonString(carpetaDestino)})
JSON_ESPERADO = ${escapePythonString(expectedJsonName)}
JSON_LEGACY = ${escapePythonString(legacyJsonName)}
NOTA_PUBLICACION = ${escapePythonString(notaPublicacion)}
TIMEOUT_SEGUNDOS = 20
PAUSA_FOTOS_SEG = 0.15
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


def descargar_imagen(url: str, destino: Path) -> bool:
    if destino.is_file() and destino.stat().st_size > 0:
        return True
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=TIMEOUT_SEGUNDOS) as resp:
        data = resp.read()
    if not data:
        return False
    destino.write_bytes(data)
    return True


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

    lineas.extend([
        "",
        "--- TEXTO PARA PUBLICAR ---",
        f"{titulo} ({marca})",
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


def organizar_publicaciones(meta: dict, lista: list[dict], descargar_fotos: bool = True) -> None:
    CARPETA_SALIDA.mkdir(parents=True, exist_ok=True)
    factor = float(meta.get("factor_venta") or METADATA.get("factor_venta") or 1.6)
    marca_default = str(meta.get("marca") or METADATA.get("marca") or "GENERAL")

    total = len(lista)
    carpetas_ok = 0
    fotos_ok = 0
    fotos_err = 0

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
                if not url:
                    continue
                nombre_archivo = (
                    foto.get("archivo") if isinstance(foto, dict) and foto.get("archivo")
                    else f"foto_{f_idx:02d}.webp"
                )
                nombre_archivo = limpiar_nombre_carpeta(nombre_archivo)
                try:
                    if descargar_imagen(url, destino / nombre_archivo):
                        fotos_ok += 1
                        descargadas_item += 1
                    if PAUSA_FOTOS_SEG > 0:
                        time.sleep(PAUSA_FOTOS_SEG)
                except (urllib.error.URLError, TimeoutError, OSError) as exc:
                    fotos_err += 1
                    print(f"   ⚠ [{id_str}] No se pudo bajar {nombre_archivo}: {exc}")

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

    print(
        f"\\n🏁 Finalizado: {carpetas_ok} carpetas creadas, "
        f"{fotos_ok} fotos descargadas, {fotos_err} errores -> {CARPETA_SALIDA.resolve()}"
    )


def to_json(indent: int = 2) -> str:
    """Devuelve las publicaciones como JSON UTF-8 sin escapar acentos."""
    return json.dumps(
        {"metadata": METADATA, "items": PUBLICATIONS},
        ensure_ascii=False,
        indent=indent,
    )


if __name__ == "__main__":
    sin_fotos = "--sin-fotos" in sys.argv
    meta_loaded, items_loaded = cargar_fuente(sys.argv[1:])
    organizar_publicaciones(meta_loaded, items_loaded, descargar_fotos=not sin_fotos)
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
  pausa_min_seg?: number;
  pausa_max_seg?: number;
  redondear_precio?: boolean;
  factor_venta?: number;
}

export function buildFacebookScriptFilename(marca: string, suffix = ''): string {
  const cleanMarca = normalizeToken(marca || 'TODAS') || 'TODAS';
  const cleanSuffix = suffix ? `_${normalizeToken(suffix)}` : '';
  return `paso5_publicar_fb_${cleanMarca.toLowerCase()}${cleanSuffix.toLowerCase()}.py`;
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
  const marcaFiltro = (options.marca ?? 'TODAS').trim() || 'TODAS';
  const carpetaOrigen = options.carpeta_origen?.trim() || 'publicaciones por publicar';
  const autoPublicar = options.auto_publicar !== false;
  const modoPrecio = options.modo_precio === 'costo' ? 'costo' : 'venta';
  const categoriaFb = options.categoria_fb?.trim() || 'Autopartes y accesorios';
  const estadoFb = options.estado_fb || 'Nuevo';
  const ubicacionFb = options.ubicacion_fb?.trim() || '';
  const notaPublicacion = options.nota_publicacion?.trim() || DEFAULT_NOTA_PUBLICACION;
  const limite = Math.max(1, Math.min(200, Math.round(options.limite_por_tanda ?? 10)));
  const pausaMin = Math.max(5, Math.min(300, Math.round(options.pausa_min_seg ?? 25)));
  const pausaMax = Math.max(pausaMin + 5, Math.min(600, Math.round(options.pausa_max_seg ?? 55)));
  const redondear = options.redondear_precio !== false;
  const factorVenta =
    Number.isFinite(options.factor_venta) && (options.factor_venta ?? 0) > 0
      ? Number(options.factor_venta)
      : 1.6;

  const filename = buildFacebookScriptFilename(marcaFiltro);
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

  2) Ejecutar (la 1ra vez inicias sesión en Facebook en la ventana que se abre;
     las siguientes veces recuerda tu sesión automáticamente):
       python ${filename}

Opciones útiles:
  python ${filename} --marca WABCO --limite 5
  python ${filename} --solo-llenar        # llena todo y te pide ENTER para continuar
  python ${filename} --auto-publicar      # hace clic en Siguiente / Publicar solo
  python ${filename} --carpeta "ruta/a/publicaciones por publicar"
  python ${filename} --forzar             # vuelve a procesar carpetas ya publicadas

Nota: nunca guarda tu contraseña. Usa un perfil local de navegador en 'perfil_fb_twostock/'
y lleva registro en 'publicados_fb.json' dentro de '${carpetaOrigen.replace(/"""/g, "'''")}' para no duplicar anuncios.
"""

from __future__ import annotations

import base64
import json
import random
import re
import sys
import tempfile
import time
import traceback
import unicodedata
from datetime import datetime
from pathlib import Path

CARPETA_ORIGEN = Path(${escapePythonString(carpetaOrigen)})
FILTRO_MARCA_INICIAL = ${escapePythonString(marcaFiltro === 'TODAS' ? '' : marcaFiltro)}
AUTO_PUBLICAR_INICIAL = ${autoPublicar ? 'True' : 'False'}
MODO_PRECIO = ${escapePythonString(modoPrecio)}  # "venta" o "costo"
REDONDEAR_PRECIO = ${redondear ? 'True' : 'False'}
FACTOR_VENTA = ${factorVenta}

CATEGORIA_FB = ${escapePythonString(categoriaFb)}
ESTADO_FB = ${escapePythonString(estadoFb)}
UBICACION_FB = ${escapePythonString(ubicacionFb)}
NOTA_PUBLICACION = ${escapePythonString(notaPublicacion)}

LIMITE_POR_TANDA = ${limite}
PAUSA_MIN_SEG = ${pausaMin}
PAUSA_MAX_SEG = ${pausaMax}

SCRIPT_DIR = Path(__file__).resolve().parent
PERFIL_CHROME = SCRIPT_DIR / "perfil_fb_twostock"
ARCHIVO_REGISTRO = SCRIPT_DIR / "publicados_fb.json"
CARPETA_ERRORES = SCRIPT_DIR / "errores_fb"
CARPETAS_INTERNAS = {"perfil_fb_twostock", "errores_fb", "__pycache__"}
URL_CREAR_ITEM = "https://www.facebook.com/marketplace/create/item"
EXT_IMAGENES = {".jpg", ".jpeg", ".png", ".webp"}
FOTO_CIERRE_NOMBRE = ${escapePythonString(CLOSING_PHOTO_FILENAME)}
FOTO_CIERRE_BASE64 = ${escapePythonString(CLOSING_PHOTO_BASE64)}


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

    titulo_fb = f"{titulo} ({marca})" if marca and marca.upper() not in titulo.upper() else titulo
    titulo_fb = titulo_fb[:95].strip()

    partes_desc = [titulo_fb]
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

    filtro_up = filtro_marca.strip().upper()
    items: list[dict] = []
    for carpeta in sorted(candidatas, key=lambda p: str(p).lower()):
        pub = cargar_publicacion_carpeta(carpeta, base)
        if not pub:
            continue
        if filtro_up and filtro_up != "TODAS":
            marca_match = pub["marca"].upper() == filtro_up
            ruta_match = filtro_up in pub["key"].upper().split("/")
            if not (marca_match or ruta_match):
                continue
        items.append(pub)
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
    for idx, foto in enumerate(fotos[:limite_producto], start=1):
        if cierre_res and str(foto.resolve()) == cierre_res:
            continue
        if foto.suffix.lower() == ".webp" and tiene_pil:
            salida = tmp_dir / f"fb_foto_{idx:02d}.jpg"
            try:
                with Image.open(foto) as im:
                    im.convert("RGB").save(salida, "JPEG", quality=92)
                rutas.append(str(salida))
                continue
            except OSError:
                pass
        rutas.append(str(foto.resolve()))

    if cierre_res and cierre_res not in rutas:
        rutas.append(cierre_res)
    return rutas


def pausa_humana(a: float = 0.7, b: float = 1.6) -> None:
    time.sleep(random.uniform(a, b))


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


def _buscar_y_cliquear_opcion(page, textos_objetivo: list[str], nombre_menu: str) -> bool:
    """Busca la opción en menús/listas/diálogos flotantes de Facebook sin bloquear 30s."""
    objetivos_norm = [(t, normalizar_texto(t)) for t in textos_objetivo]

    # Contenedores típicos de dropdowns de Facebook Marketplace (Comet UI)
    selectores_opciones = [
        'div[role="listbox"] [role="option"]',
        'div[role="menu"] [role="menuitem"]',
        'div[role="menu"] [role="menuitemradio"]',
        'div[role="dialog"] [role="option"]',
        'div[role="dialog"] [role="menuitem"]',
        'div[role="dialog"] [role="button"]',
        'div[role="listbox"] span',
        '[role="option"]',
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
                        raw_txt = (el.inner_text(timeout=800) or "").strip()
                        if not raw_txt or len(raw_txt) > 90:
                            continue
                        # Ignorar el botón mismo del formulario ("Categoría", "Estado", etc.)
                        txt_norm = normalizar_texto(raw_txt)
                        if not txt_norm or txt_norm in (
                            "categoria", "category", "estado", "condicion", "condition",
                            "siguiente", "next", "cerrar", "close", "atras", "back",
                        ):
                            continue
                        if modo == "exacta" and len(muestras) < 12 and raw_txt not in muestras:
                            muestras.append(raw_txt)

                        for orig, obj_norm in objetivos_norm:
                            coincide = (
                                txt_norm == obj_norm
                                if modo == "exacta"
                                else (len(obj_norm) >= 4 and obj_norm in txt_norm)
                            )
                            if coincide:
                                try:
                                    el.scroll_into_view_if_needed(timeout=2000)
                                except Exception:
                                    pass
                                try:
                                    el.click(timeout=3000)
                                    print(f"   ✓ {nombre_menu}: {raw_txt}")
                                    pausa_humana(0.7, 1.3)
                                    return True, muestras
                                except Exception:
                                    try:
                                        el.click(force=True, timeout=2500)
                                        print(f"   ✓ {nombre_menu}: {raw_txt}")
                                        pausa_humana(0.7, 1.3)
                                        return True, muestras
                                    except Exception:
                                        continue
                    except Exception:
                        continue
        return False, muestras

    ok, muestras = intentar_clic()
    if ok:
        return True

    # Segundo intento desplazando la lista flotante hacia abajo por si la opción está oculta
    for contenedor_sel in ('div[role="listbox"]', 'div[role="dialog"]', 'div[role="menu"]'):
        cont = page.locator(contenedor_sel).last
        try:
            if cont.count() > 0 and cont.is_visible():
                cont.evaluate("el => { el.scrollTop = Math.min(el.scrollHeight, el.scrollTop + 500); }")
                pausa_humana(0.4, 0.7)
                ok, mas = intentar_clic()
                if ok:
                    return True
                for m in mas:
                    if m not in muestras and len(muestras) < 12:
                        muestras.append(m)
        except Exception:
            continue

    if muestras:
        print(f"   ℹ Opciones visibles en '{nombre_menu}': {', '.join(muestras[:8])}")
    return False


def elegir_opcion_menu(page, selectores_menu: list[str], textos_objetivo: list[str], nombre: str) -> bool:
    objetivos = _dedup_textos(textos_objetivo)
    combo = localizar_primero(page, selectores_menu, timeout_ms=6000)
    if not combo:
        print(f"   ⚠ No se encontró el menú '{nombre}'. Selecciónalo manualmente.")
        return False

    try:
        combo.scroll_into_view_if_needed(timeout=3000)
    except Exception:
        pass

    try:
        combo.click(timeout=4000)
    except Exception:
        try:
            combo.click(force=True, timeout=3000)
        except Exception as exc:
            print(f"   ⚠ No se pudo abrir el menú '{nombre}': {exc}")
            return False

    pausa_humana(0.7, 1.2)

    if _buscar_y_cliquear_opcion(page, objetivos, nombre):
        return True

    # Si el campo permite escribir para filtrar (input/combobox buscable), probamos con los primeros términos
    try:
        es_editable = combo.evaluate(
            "el => el.tagName === 'INPUT' || el.querySelector?.('input') !== null"
        )
    except Exception:
        es_editable = False

    if es_editable:
        input_interno = combo if combo.evaluate("el => el.tagName === 'INPUT'") else combo.locator("input").first
        for termino in objetivos[:3]:
            try:
                input_interno.fill(termino, timeout=2500)
                pausa_humana(0.6, 1.0)
                if _buscar_y_cliquear_opcion(page, objetivos, nombre):
                    return True
            except Exception:
                continue

    try:
        page.keyboard.press("Escape")
    except Exception:
        pass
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

            const candidatos = Array.from(document.querySelectorAll('div[role="button"], button, a[role="button"]'));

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


def avanzar_con_siguiente(page) -> bool:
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
            btn_sig.scroll_into_view_if_needed(timeout=2500)
        except Exception:
            pass

        if boton_esta_deshabilitado(btn_sig):
            print("   ⚠ El botón 'Siguiente' está deshabilitado (verifica si falta un campo obligatorio o terminan de subir las fotos).")
            break

        try:
            btn_sig.click(timeout=4000)
        except Exception:
            btn_sig.click(force=True, timeout=3000)

        avanzo = True
        print("   ✓ Clic en 'Siguiente'")
        pausa_humana(1.8, 3.0)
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


def esperar_sesion_fb(page) -> None:
    page.goto(URL_CREAR_ITEM, wait_until="domcontentloaded", timeout=60000)
    pausa_humana(2.0, 3.5)
    if "login" in page.url.lower() or page.locator('input[name="pass"]').count() > 0:
        print("\\n🔐 Inicia sesión en Facebook en la ventana del navegador que se abrió.")
        input("   Cuando ya veas Facebook Marketplace, pulsa ENTER aquí para continuar... ")
        page.goto(URL_CREAR_ITEM, wait_until="domcontentloaded", timeout=60000)
        pausa_humana(2.0, 3.0)


def publicar_item(page, pub: dict, auto_publicar: bool, foto_cierre: Path | None = None) -> str:
    """Devuelve 'publicado', 'omitido' o 'salir'."""
    page.goto(URL_CREAR_ITEM, wait_until="domcontentloaded", timeout=60000)
    pausa_humana(2.2, 3.6)

    with tempfile.TemporaryDirectory(prefix="twostock_fb_") as tmp:
        cierre = foto_cierre if (foto_cierre and foto_cierre.is_file()) else obtener_foto_cierre(tmp_dir=Path(tmp))
        rutas_fotos = preparar_fotos_compatibles(pub["fotos"], Path(tmp), foto_cierre=cierre)
        if rutas_fotos:
            input_fotos = page.locator('input[type="file"][accept*="image"]').first
            try:
                input_fotos.set_input_files(rutas_fotos, timeout=15000)
                detalle_cierre = " (incluye foto final al cierre)" if cierre else ""
                print(f"   📷 {len(rutas_fotos)} fotos cargadas{detalle_cierre}")
                pausa_humana(2.2, 3.8)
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
                'label[aria-label*="Categoría"]',
                'label[aria-label*="Categoria"]',
                'label[aria-label*="Category"]',
                '[role="combobox"][aria-label*="Categoría"]',
                '[role="combobox"][aria-label*="Category"]',
                'label:has-text("Categoría")',
                'label:has-text("Categoria")',
                'label:has-text("Category")',
                '[role="combobox"]:has-text("Categoría")',
                '[role="combobox"]:has-text("Category")',
                '[role="button"]:has-text("Categoría")',
                '[role="button"]:has-text("Category")',
            ],
            opciones_categoria,
            "Categoría",
        )

        opciones_estado = [ESTADO_FB]
        if ESTADO_FB == "Nuevo":
            opciones_estado.append("New")
        elif "Como nuevo" in ESTADO_FB:
            opciones_estado.append("Used - Like New")
        else:
            opciones_estado.append("Used - Good")

        elegir_opcion_menu(
            page,
            [
                'label[aria-label*="Estado"]',
                'label[aria-label*="Condición"]',
                'label[aria-label*="Condition"]',
                '[role="combobox"][aria-label*="Estado"]',
                '[role="combobox"][aria-label*="Condición"]',
                'label:has-text("Estado")',
                'label:has-text("Condición")',
                'label:has-text("Condition")',
                '[role="combobox"]:has-text("Estado")',
                '[role="combobox"]:has-text("Condición")',
                '[role="combobox"]:has-text("Condition")',
                '[role="button"]:has-text("Estado")',
                '[role="button"]:has-text("Condición")',
            ],
            opciones_estado,
            "Estado",
        )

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
        avanzar_con_siguiente(page)
        nuevos_grupos = marcar_grupos_marketplace(page)
        if nuevos_grupos > 0:
            pausa_humana(0.6, 1.1)

        if not auto_publicar:
            print(f"\\n   ✋ Revisa el anuncio en el navegador ({pub['titulo']} | \${pub['precio_fb']}).")
            print("   Pulsa Publicar en Facebook si todo está bien.")
            resp = input("   [ENTER] = marcar publicado y seguir | [s] = saltar | [q] = salir: ").strip().lower()
            if resp == "q":
                return "salir"
            if resp == "s":
                return "omitido"
            return "publicado"

        pulsar_boton_publicar(page, timeout_ms=12000)

        # Esperar hasta 18s a que Facebook confirme (redirija URL, muestre aviso o cierre el botón Publicar)
        fin_envio = time.time() + 18.0
        ultimo_estado = "sin_cambios"
        while time.time() < fin_envio:
            estado = _estado_post_publicacion(page)
            ultimo_estado = estado
            if estado.startswith("error:"):
                raise RuntimeError(f"Facebook mostró un aviso al publicar: {estado.split(':', 1)[1]}")
            if estado.startswith("publicado:"):
                razon = estado.split(":", 1)[1]
                print(f"   ✓ Publicación confirmada ({razon})")
                pausa_humana(1.0, 1.8)
                return "publicado"
            time.sleep(0.8)

        if ultimo_estado == "procesando":
            print("   ✓ Envío aceptado por Facebook (aún procesando en segundo plano)")
            pausa_humana(1.5, 2.5)
            return "publicado"

        raise RuntimeError(
            "El botón 'Publicar' sigue activo en /marketplace/create tras 18s. "
            "Revisa la captura en errores_fb/."
        )


def main() -> None:
    args = sys.argv[1:]
    dry_run = "--dry-run" in args
    forzar = "--forzar" in args

    auto_publicar = AUTO_PUBLICAR_INICIAL
    if "--auto-publicar" in args:
        auto_publicar = True
    if "--solo-llenar" in args:
        auto_publicar = False

    carpeta_arg = leer_arg(args, "--carpeta")
    base = resolver_carpeta_origen(carpeta_arg)

    marca_arg = leer_arg(args, "--marca")
    filtro_marca = marca_arg if marca_arg is not None else FILTRO_MARCA_INICIAL

    limite_arg = leer_arg(args, "--limite")
    limite = int(limite_arg) if limite_arg and limite_arg.isdigit() else LIMITE_POR_TANDA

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

    pendientes = [
        p for p in todos
        if forzar or registro.get(p["key"], {}).get("estado") != "publicado"
    ]
    tanda = pendientes[:limite]

    foto_cierre = obtener_foto_cierre(base)
    print("🚀 TwoStock Paso 5 v2.11 (sandbox activo · foto final · confirmación real de publicación)")
    print(f"📂 Origen: {base.resolve()}")
    print(f"📋 Carpetas detectadas: {len(todos)} | Pendientes: {len(pendientes)} | Esta tanda: {len(tanda)}")
    print(f"⚙ Modo: {'AUTO-PUBLICAR' if auto_publicar else 'REVISAR ANTES DE PUBLICAR'} | Precio: {MODO_PRECIO}")
    if foto_cierre:
        print(f"🖼 Foto final automática (última): {foto_cierre.name}")

    if not tanda:
        print("✅ No hay carpetas pendientes por publicar. Usa --forzar para reprocesar.")
        return

    if dry_run:
        print("\\n--- SIMULACIÓN (--dry-run) ---")
        for i, p in enumerate(tanda, start=1):
            precio_txt = f"\${p['precio_fb']}" if p["precio_fb"] else "sin precio"
            nota_cierre = " (+1 foto final)" if foto_cierre else ""
            total_fotos = min(len(p["fotos"]), 9) + 1 if foto_cierre else min(len(p["fotos"]), 10)
            print(f"[{i:02d}] {p['titulo']} | {precio_txt} | {total_fotos} fotos{nota_cierre} | {p['key']}")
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

    with sync_playwright() as p:
        base_kwargs = {
            "user_data_dir": str(PERFIL_CHROME.resolve()),
            "headless": False,
            "viewport": None,
            "args": ["--disable-blink-features=AutomationControlled", "--start-maximized"],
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

        context = None
        ultimo_error = None
        modo_iniciado = ""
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
                "   Ejecuta en consola:\\n"
                "   playwright install chromium\\n"
                f"   Detalle técnico: {ultimo_error}"
            )
            sys.exit(1)

        print(f"🌐 Navegador iniciado: {modo_iniciado}")

        page = context.pages[0] if context.pages else context.new_page()
        try:
            esperar_sesion_fb(page)

            for idx, pub in enumerate(tanda, start=1):
                print(f"\\n▶ [{idx}/{len(tanda)}] {pub['titulo']} — \${pub['precio_fb']} ({pub['key']})")
                try:
                    resultado = publicar_item(page, pub, auto_publicar=auto_publicar, foto_cierre=foto_cierre)
                    if resultado == "salir":
                        print("⏹ Detenido por el usuario.")
                        break
                    if resultado == "omitido":
                        omitidos += 1
                        registro[pub["key"]] = {
                            "estado": "omitido",
                            "codigo": pub["codigo"],
                            "titulo": pub["titulo"],
                            "precio": pub["precio"],
                            "fecha": datetime.now().isoformat(timespec="seconds"),
                        }
                        guardar_registro(registro)
                        continue

                    publicados += 1
                    registro[pub["key"]] = {
                        "estado": "publicado",
                        "codigo": pub["codigo"],
                        "marca": pub["marca"],
                        "titulo": pub["titulo"],
                        "precio": pub["precio"],
                        "fotos": len(pub["fotos"]),
                        "fecha": datetime.now().isoformat(timespec="seconds"),
                    }
                    guardar_registro(registro)
                    print(f"   ✅ Registrado como publicado en {ARCHIVO_REGISTRO}")

                    if idx < len(tanda):
                        espera = random.randint(PAUSA_MIN_SEG, PAUSA_MAX_SEG)
                        print(f"   ⏳ Pausa de seguridad ({espera}s) antes del siguiente...")
                        time.sleep(espera)

                except KeyboardInterrupt:
                    print("\\n⏹ Interrumpido por el usuario. Tu progreso quedó guardado.")
                    break
                except Exception as exc:
                    errores += 1
                    print(f"   ❌ Error en {pub['key']}: {exc}")
                    captura = CARPETA_ERRORES / f"error_{idx:03d}.png"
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
        finally:
            context.close()

    print(
        f"\\n🏁 Resumen: {publicados} publicados, {omitidos} omitidos, "
        f"{errores} errores | Log: {ARCHIVO_REGISTRO.resolve()}"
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

