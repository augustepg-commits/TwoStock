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
  let subieron = 0;
  let bajaron = 0;
  let cambioMixto = 0;
  let cambioStock = 0;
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

    let status: DiffStatus = 'sin_cambios';
    if (p1Changed || p2Changed) {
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
    subio: 1,
    bajo: 2,
    cambio_mixto: 3,
    cambio_stock: 4,
    eliminado: 5,
    sin_cambios: 6,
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
    subieron,
    bajaron,
    cambioMixto,
    cambioStock,
    eliminados,
    sinCambios,
    entries,
  };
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
  return `catalogo_${cleanMarca}${cleanSuffix}.json`;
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
    `Precio en $: $${entry.precio_usd_venta.toFixed(2)}`,
    `Precio en Bs ref.: ${entry.precio_bs_venta.toFixed(2)}`,
  ];
  if (settings.notaPublicacion.trim()) {
    lines.push('', settings.notaPublicacion.trim());
  }
  return lines.join('\n');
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
