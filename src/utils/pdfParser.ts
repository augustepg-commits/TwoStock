import type { CatalogItem, ParsedPdfResult } from '../types/catalog';

let pdfjsPromise: Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')> | null = null;

async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const [pdfjsLib, workerMod] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
      ]);
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
      return pdfjsLib;
    })();
  }
  return pdfjsPromise;
}

interface PdfCell {
  x: number;
  y: number;
  h: number;
  str: string;
}

const KNOWN_BRANDS = new Set([
  'WABCO',
  'TOYOTA',
  'MITSUBISHI',
  'MACK',
  'IVECO',
  'IZUSU',
  'ISUZU',
  'DCN PARTS',
  'CUMMINS',
  'GENERICOS',
  'GENÉRICOS',
  'FORD',
  'CHEVROLET',
  'JAC',
  'HINO',
  'MERCEDES',
  'MERCEDES BENZ',
  'VOLVO',
  'SCANIA',
  'CATERPILLAR',
  'PERKINS',
  'DETROIT',
  'INTERNATIONAL',
  'NAVISTAR',
  'DONGFENG',
  'KODIAK',
  'FREIGHTLINER',
  'KENWORTH',
  'PETERBILT',
  'SINOTRUK',
  'FOTON',
  'NISSAN',
  'KIA',
  'HYUNDAI',
]);

function parseLocalePrice(raw: string): number {
  const cleaned = raw.trim().replace(/[$\s]/g, '');
  if (!cleaned) return NaN;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  let normalized = cleaned;
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      // European format: 1.234,56
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // US format: 1,234.56
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    // Only comma present: decimal if 1-2 digits after last comma, else thousands separator
    normalized = /,\d{1,2}$/.test(cleaned)
      ? cleaned.replace(/,/g, (m, offset) => (offset === lastComma ? '.' : ''))
      : cleaned.replace(/,/g, '');
  } else if (lastDot > -1 && /\.\d{3}$/.test(cleaned) && !/\.\d{1,2}$/.test(cleaned)) {
    // e.g. 1.234 (thousands separator, no decimals)
    normalized = cleaned.replace(/\./g, '');
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : NaN;
}

function isPriceToken(str: string): boolean {
  return /^\d{1,5}(?:[.,]\d{3})*[.,]\d{2}$/.test(str.trim());
}

/**
 * Parses a DCN-style multi-brand PDF price list in the browser using pdfjs-dist.
 * Carries current brand (`marca`) and subcategory (`subcategoria`) across page breaks.
 */
export async function parseCatalogPdf(
  fileBuffer: ArrayBuffer,
  nombreArchivo: string,
  onProgress?: (page: number, total: number) => void
): Promise<ParsedPdfResult> {
  const pdfjsLib = await getPdfJs();
  const data = new Uint8Array(fileBuffer);
  const doc = await pdfjsLib.getDocument({ data, verbosity: 0 }).promise;
  const totalPaginas = doc.numPages;

  let fechaCatalogo = '';
  let proveedor = 'DCN Comercializadora C.A.';
  let currentBrand = 'SIN MARCA';
  let currentSub = '';
  const items: CatalogItem[] = [];
  const advertencias: string[] = [];
  const brandOrder: string[] = [];
  const brandSeen = new Set<string>();

  const registerBrand = (brand: string) => {
    const clean = brand.trim().replace(/\s+/g, ' ').toUpperCase();
    currentBrand = clean;
    currentSub = '';
    if (!brandSeen.has(clean)) {
      brandSeen.add(clean);
      brandOrder.push(clean);
    }
  };

  for (let p = 1; p <= totalPaginas; p++) {
    onProgress?.(p, totalPaginas);
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();

    const rowsMap = new Map<number, PdfCell[]>();
    for (const rawItem of tc.items) {
      if (!('str' in rawItem)) continue;
      const text = rawItem.str.trim();
      if (!text) continue;
      const yBucket = Math.round(rawItem.transform[5] / 2) * 2;
      const cell: PdfCell = {
        x: rawItem.transform[4],
        y: rawItem.transform[5],
        h: rawItem.height || 0,
        str: text,
      };
      const existing = rowsMap.get(yBucket);
      if (existing) existing.push(cell);
      else rowsMap.set(yBucket, [cell]);
    }

    const sortedYs = [...rowsMap.keys()].sort((a, b) => b - a);

    // Dynamically detect header X coordinates per page when table header is present
    let priceMinX = 385;
    let stockMinX = 515;
    let descMinX = 112;
    let codeMinX = 54;

    for (const y of sortedYs) {
      const cells = rowsMap.get(y)!.sort((a, b) => a.x - b.x);
      const joined = cells.map((c) => c.str).join(' ');
      if (/ITEMS/i.test(joined) && /CODIGO|CÓDIGO/i.test(joined) && /DESCRIPCI/i.test(joined)) {
        const p1Header = cells.find((c) => /PRECIO\s*1/i.test(c.str));
        const stockHeader = cells.find((c) => /EXISTENCIA/i.test(c.str));
        const codeHeader = cells.find((c) => /CODIGO|CÓDIGO/i.test(c.str));
        const descHeader = cells.find((c) => /DESCRIPCI/i.test(c.str));
        if (codeHeader) codeMinX = Math.max(40, codeHeader.x - 16);
        if (descHeader) descMinX = Math.max(90, Math.min(130, descHeader.x - 115));
        if (p1Header) priceMinX = Math.max(320, p1Header.x - 22);
        if (stockHeader) stockMinX = Math.max(priceMinX + 80, stockHeader.x - 10);
        break;
      }
    }

    for (const y of sortedYs) {
      const cells = rowsMap.get(y)!.sort((a, b) => a.x - b.x);
      const fullText = cells.map((c) => c.str).join(' ').replace(/\s+/g, ' ').trim();
      if (!fullText) continue;

      if (/dcn\s+comercializadora/i.test(fullText)) {
        proveedor = 'DCN Comercializadora C.A.';
        continue;
      }

      if (/fecha\s*:/i.test(fullText)) {
        const match = fullText.match(/(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})/);
        if (match && !fechaCatalogo) {
          fechaCatalogo = match[1].replace(/-/g, '/');
        }
        continue;
      }

      if (/ITEMS/i.test(fullText) && /CODIGO|CÓDIGO/i.test(fullText) && /DESCRIPCI/i.test(fullText)) {
        continue;
      }

      const maxH = Math.max(...cells.map((c) => c.h));
      const allCentered = cells.every((c) => c.x > 100 && c.x < 430);
      const hasPriceToken = cells.some((c) => c.x >= priceMinX && isPriceToken(c.str));

      // Detect brand section banner (large centered title or known brand without prices)
      if (
        !hasPriceToken &&
        ((maxH >= 13 && allCentered) ||
          (allCentered && KNOWN_BRANDS.has(fullText.toUpperCase()) && maxH >= 11.5))
      ) {
        registerBrand(fullText);
        continue;
      }

      // Detect product row
      const itemNumCell = cells.find((c) => c.x < codeMinX + 6 && /^\d+$/.test(c.str));
      const priceCells = cells.filter(
        (c) => c.x >= priceMinX && c.x < stockMinX + 8 && isPriceToken(c.str)
      );

      if (itemNumCell && priceCells.length >= 2) {
        const itemNumber = Number(itemNumCell.str);
        const codigo = cells
          .filter((c) => c.x >= codeMinX && c.x < descMinX + 2)
          .map((c) => c.str)
          .join(' ')
          .trim();
        const desc = cells
          .filter((c) => c.x >= descMinX && c.x < priceMinX + 4)
          .map((c) => c.str)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        const p1 = parseLocalePrice(priceCells[0].str);
        const p2 = parseLocalePrice(priceCells[1].str);
        const stockText = cells
          .filter((c) => c.x >= stockMinX - 2)
          .map((c) => c.str)
          .join('')
          .trim();
        const existencia = stockText || '0';
        const existenciaNum = parseInt(existencia.replace(/[^0-9-]/g, ''), 10) || 0;

        if (!codigo || !desc || Number.isNaN(p1) || Number.isNaN(p2)) {
          advertencias.push(`Pág. ${p}, ítem #${itemNumber}: fila incompleta (${fullText})`);
          continue;
        }

        if (!brandSeen.has(currentBrand)) {
          brandSeen.add(currentBrand);
          brandOrder.push(currentBrand);
        }

        items.push({
          itemNumber,
          codigo,
          marca: currentBrand,
          subcategoria: currentSub,
          item: desc,
          precio_1_dolares: p1,
          precio_2_bolivares: p2,
          existencia,
          existenciaNum,
        });
        continue;
      }

      // Detect subcategory header inside description column
      if (!hasPriceToken && cells.every((c) => c.x >= descMinX - 6 && c.x < priceMinX + 10) && maxH >= 9.5) {
        currentSub = fullText;
      }
    }
  }

  if (!fechaCatalogo) {
    const fileDateMatch = nombreArchivo.match(/(\d{1,2}[-_]\d{1,2}[-_]\d{4})/);
    if (fileDateMatch) {
      fechaCatalogo = fileDateMatch[1].replace(/[-_]/g, '/');
    } else {
      const now = new Date();
      fechaCatalogo = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
      advertencias.push('No se detectó fecha en el encabezado del PDF; se usó la fecha actual.');
    }
  }

  // Warn if sequence gaps exist
  if (items.length > 0) {
    const nums = items.map((i) => i.itemNumber);
    const minN = Math.min(...nums);
    const maxN = Math.max(...nums);
    const expected = maxN - minN + 1;
    if (expected > items.length && expected - items.length <= 20) {
      const set = new Set(nums);
      const missing: number[] = [];
      for (let k = minN; k <= maxN; k++) if (!set.has(k)) missing.push(k);
      advertencias.push(`Faltan los ítems numerados: ${missing.join(', ')}`);
    }
  } else {
    advertencias.push('No se encontraron productos con el formato esperado (ITEMS / CODIGO / DESCRIPCION / PRECIO 1 / PRECIO 2).');
  }

  return {
    fecha_catalogo: fechaCatalogo,
    proveedor,
    nombreArchivo,
    totalPaginas,
    items,
    marcas: brandOrder,
    advertencias,
  };
}
