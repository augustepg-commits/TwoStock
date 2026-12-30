export type NavSection =
  | 'resumen'
  | 'agente_ia'
  | 'flujo'
  | 'cargar_pdf'
  | 'catalogo'
  | 'comparador'
  | 'exportar_json'
  | 'por_publicar'
  | 'script_renovar'
  | 'auto_respuestas'
  | 'ajustes'
  | 'guia';

export type ExportOutputTab = 'script' | 'json' | 'python' | 'fb';

export interface CatalogItem {
  itemNumber: number;
  codigo: string;
  marca: string;
  subcategoria: string;
  item: string;
  precio_1_dolares: number;
  precio_2_bolivares: number;
  existencia: string;
  existenciaNum: number;
}

export interface CatalogSnapshot {
  id: string;
  fecha_catalogo: string;
  nombreArchivo: string;
  proveedor: string;
  importadoEn: string;
  totalItems: number;
  marcas: string[];
  items: CatalogItem[];
}

export interface ExportPhotoEntry {
  archivo: string;
  url_hd: string;
  url_publicacion: string;
  titulo_origen: string;
}

export interface EnrichedCatalogItem {
  id: string;
  codigo: string;
  marca: string;
  item: string;
  precio_1_dolares: number;
  precio_2_bolivares: number;
  precio_usd_venta: number;
  precio_bs_venta: number;
  carpeta_unificada: string;
  fotos: ExportPhotoEntry[];
  error: string | null;
}

export interface EnrichedCatalogJson {
  fecha_catalogo: string;
  generado: string;
  factor_venta: number;
  marca: string;
  catalogo: EnrichedCatalogItem[];
}

export type PublishStatus = 'por_publicar' | 'publicado' | 'error';

export interface PublishQueueEntry extends EnrichedCatalogItem {
  queueId: string;
  fecha_catalogo: string;
  factor_venta: number;
  existencia?: string;
  subcategoria?: string;
  estado: PublishStatus;
  agregadoEn: string;
  publicadoEn?: string;
}

export type DiffStatus =
  | 'nuevo'
  | 'reingreso'
  | 'subio'
  | 'bajo'
  | 'cambio_mixto'
  | 'cambio_stock'
  | 'agotado'
  | 'eliminado'
  | 'sin_cambios';

export interface DiffEntry {
  key: string;
  codigo: string;
  marca: string;
  subcategoria: string;
  item: string;
  status: DiffStatus;
  prev?: CatalogItem;
  next?: CatalogItem;
  diffP1: number;
  pctP1: number;
  diffP2: number;
  pctP2: number;
  stockChanged: boolean;
}

export interface DiffSummary {
  totalBase: number;
  totalNew: number;
  nuevos: number;
  reingresos: number;
  subieron: number;
  bajaron: number;
  cambioMixto: number;
  cambioStock: number;
  agotados: number;
  eliminados: number;
  sinCambios: number;
  entries: DiffEntry[];
}

export interface AppSettings {
  factorVenta: number;
  simboloMoneda1: string;
  simboloMoneda2: string;
  etiquetaPrecio1: string;
  etiquetaPrecio2: string;
  notaPublicacion: string;
  carpetaDestinoNombre: string;
}

export interface LastPublishedMarker {
  codigo: string;
  marca: string;
  item: string;
  fecha: string;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'warning' | 'error' | 'info';
}

export interface ParsedPdfResult {
  fecha_catalogo: string;
  proveedor: string;
  nombreArchivo: string;
  totalPaginas: number;
  items: CatalogItem[];
  marcas: string[];
  advertencias: string[];
}
