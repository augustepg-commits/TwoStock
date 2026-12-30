import type { CatalogItem } from '../types/catalog';
import { calcSalePrice } from './catalogUtils';

export interface AutoReplyRule {
  id: string;
  nombre: string;
  activa: boolean;
  palabrasClave: string;
  respuesta: string;
}

export interface TrainingExample {
  id: string;
  pregunta: string;
  respuestaDada: string;
  reglaNombre: string;
  calificacion: 'positiva' | 'negativa';
  respuestaIdeal?: string;
  omitirPregunta?: boolean;
  nota?: string;
  fecha: string;
}

export interface AutoReplyConfig {
  ubicacion: string;
  contacto: string;
  horario: string;
  envios: string;
  mensajeRespaldo: string;
  incluirCatalogo: boolean;
  redondearPrecio: boolean;
  pausaMinSeg: number;
  pausaMaxSeg: number;
  intervaloSeg: number;
  maxPorHora: number;
  cooldownChatSeg: number;
  revisarAtrasados: boolean;
  maxDiasAtrasados: number;
  reglas: AutoReplyRule[];
  entrenamiento?: TrainingExample[];
}

export const DEFAULT_AUTO_REPLY_CONFIG: AutoReplyConfig = {
  ubicacion: 'San Diego, Carabobo, Venezuela',
  contacto: 'WhatsApp: +58 412 443 1998',
  horario: 'Lunes a viernes de 8:00 a.m. a 5:00 p.m. · Sábados de 8:00 a.m. a 1:00 p.m.',
  envios: 'Entregas personales en San Diego y envíos nacionales por MRW, Zoom y Tealca (cobro a destino).',
  mensajeRespaldo:
    'Gracias por escribirnos. En breve un asesor te atiende por aquí, o si prefieres atención más rápida escríbenos por {contacto}.',
  incluirCatalogo: true,
  redondearPrecio: true,
  pausaMinSeg: 6,
  pausaMaxSeg: 14,
  intervaloSeg: 10,
  maxPorHora: 30,
  cooldownChatSeg: 120,
  revisarAtrasados: true,
  maxDiasAtrasados: 7,
  reglas: [
    {
      id: 'precio',
      nombre: '¿Cuál es el precio?',
      activa: true,
      palabrasClave: 'precio, cuanto, cuánto, vale, costo, sale, salen, dolar, dólar, bolivares, bolívares, bs, $',
      respuesta: '{precio_info}\nSi deseas concretar o pedir presupuesto, escríbenos al {contacto}.',
    },
    {
      id: 'ubicacion',
      nombre: '¿Dónde están ubicados?',
      activa: true,
      palabrasClave: 'ubicacion, ubicación, ubicados, donde, dónde, direccion, dirección, tienda, zona, ciudad, quedan, retiro, retirar',
      respuesta: 'Estamos ubicados en {ubicacion}.\nHorario: {horario}\nPara coordinar el retiro escríbenos al {contacto}.',
    },
    {
      id: 'contacto',
      nombre: 'Información de contacto / WhatsApp',
      activa: true,
      palabrasClave: 'telefono, teléfono, whatsapp, wasap, wsp, ws, numero, número, contacto, llamar, correo, cel',
      respuesta: 'Puedes comunicarte directamente con nosotros por:\n{contacto}\nHorario de atención: {horario}.',
    },
    {
      id: 'disponible',
      nombre: '¿Sigue disponible?',
      activa: true,
      palabrasClave: 'disponible, todavia, todavía, aun, aún, tienen, hay, stock, sigue, existencia',
      respuesta: '¡Sí, seguimos disponibles! {precio_info}\nEstamos en {ubicacion}. Para apartar o confirmar existencia exacta escríbenos al {contacto}.',
    },
    {
      id: 'envios',
      nombre: 'Envíos y entregas',
      activa: true,
      palabrasClave: 'envio, envío, envios, envíos, delivery, mrw, zoom, tealca, despacho, entregan, entrega, enviar',
      respuesta: '{envios}\nSi quieres cotizar el envío a tu ciudad, escríbenos al {contacto}.',
    },
    {
      id: 'horario',
      nombre: 'Horario de atención',
      activa: true,
      palabrasClave: 'horario, hora, abren, cierran, sabado, sábado, domingo, atienden, abierto',
      respuesta: 'Nuestro horario de atención es:\n{horario}\nEstamos en {ubicacion} ({contacto}).',
    },
  ],
};

function normalizeText(input: string): string {
  return (input || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

interface CompactCatalogRow {
  c: string;
  m: string;
  i: string;
  p1: number;
  p2: number;
  ex: number;
}

function buildCompactCatalog(items: CatalogItem[], factor: number, redondear: boolean): CompactCatalogRow[] {
  return items.map((it) => {
    const rawUsd = calcSalePrice(it.precio_1_dolares, factor);
    const rawBs = calcSalePrice(it.precio_2_bolivares, factor);
    return {
      c: it.codigo.trim(),
      m: it.marca.trim(),
      i: it.item.trim(),
      p1: redondear ? Math.round(rawUsd) : Number(rawUsd.toFixed(2)),
      p2: redondear ? Math.round(rawBs) : Number(rawBs.toFixed(2)),
      ex: it.existenciaNum,
    };
  });
}

const GENERIC_CATALOG_WORDS = new Set([
  'hola', 'buen', 'buena', 'buenas', 'tardes', 'dias', 'noches', 'cual', 'precio', 'vale', 'cuanto',
  'sale', 'salen', 'disponible', 'tienen', 'donde', 'estan', 'ubicados', 'este', 'esta', 'esto',
  'para', 'del', 'con', 'los', 'las', 'por', 'favor', 'gracias', 'info', 'informacion', 'quiero',
  'necesito', 'busco', 'nuevo', 'nueva', 'nuevos', 'original', 'originales', 'marca', 'pieza',
  'piezas', 'repuesto', 'repuestos', 'parte', 'partes', 'carro', 'camion', 'vehiculo', 'auto',
  'envio', 'envios', 'entrega', 'retiro', 'tienda', 'costo', 'modelo', 'codigo', 'numero', 'amigo',
  'hermano', 'saludos', 'disculpe', 'sigue', 'todavia', 'tendra', 'tendran', 'hay', 'como', 'donde',
]);

const SHORT_ACKS = new Set([
  'ok', 'okay', 'oky', 'vale', 'listo', 'dale', 'bien', 'bueno', 'perfecto', 'excelente',
  'genial', 'chevere', 'gracias', 'muchas gracias', 'mil gracias', 'gracias amigo',
  'ok gracias', 'vale gracias', 'listo gracias', 'dale gracias', 'perfecto gracias',
  'de acuerdo', 'entendido', 'copiado', 'anotado', 'amen', 'si gracias', 'no gracias',
  'hasta luego', 'adios', 'chao', 'feliz dia', 'feliz tarde', 'feliz noche',
  'bendiciones', 'saludos', 'jaja', 'jajaja', 'je', 'jeje', 'ah ok', 'ok listo',
]);

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function keywordMatches(normText: string, rawKeyword: string): boolean {
  const kw = normalizeText(rawKeyword);
  if (!kw) return false;
  // Short alphanumeric keywords (<= 4 chars like "bs", "ws", "cel", "hora", "hay", "aun") must match whole words
  if (/^[a-z0-9]+$/i.test(kw) && kw.length <= 5) {
    return new RegExp(`(?:^|[^a-z0-9])${escapeRegex(kw)}(?:$|[^a-z0-9])`).test(normText);
  }
  if (/^[a-z0-9 ]+$/i.test(kw) && !kw.includes(' ') && kw.length <= 7) {
    return new RegExp(`(?:^|[^a-z0-9])${escapeRegex(kw)}(?:$|[^a-z0-9])`).test(normText);
  }
  return normText.includes(kw);
}

function isShortAckPreview(normText: string): boolean {
  if (!normText || normText.includes('?')) return false;
  const cleaned = normText.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return true; // emoji-only message like 👍
  return cleaned.length <= 28 && SHORT_ACKS.has(cleaned);
}

function findCatalogMatchPreview(
  text: string,
  catalog: CompactCatalogRow[]
): CompactCatalogRow | null {
  const norm = normalizeText(text);
  if (!norm || catalog.length === 0) return null;

  for (const row of catalog) {
    const codeNorm = normalizeText(row.c);
    if (codeNorm.length >= 4 && new RegExp(`(?:^|[^a-z0-9])${escapeRegex(codeNorm)}(?:$|[^a-z0-9])`).test(norm)) {
      return row;
    }
  }

  const tokens = Array.from(
    new Set(
      norm
        .replace(/[^a-z0-9 ]/g, ' ')
        .split(' ')
        .filter((w) => w.length >= 3 && !GENERIC_CATALOG_WORDS.has(w))
    )
  );

  if (tokens.length === 0) return null;

  let best: CompactCatalogRow | null = null;
  let bestScore = 0;
  let bestHits = 0;
  for (const row of catalog) {
    const hay = normalizeText(`${row.m} ${row.i}`);
    const hayWords = new Set(hay.replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(Boolean));
    let score = 0;
    let hits = 0;
    let maxTokLen = 0;
    for (const tk of tokens) {
      const matched = hayWords.has(tk) || (tk.length >= 5 && hay.includes(tk));
      if (matched) {
        hits += 1;
        if (tk.length > maxTokLen) maxTokLen = tk.length;
        score += tk.length >= 6 ? 3 : tk.length >= 4 ? 2 : 1;
      }
    }
    if ((hits >= 2 || (hits === 1 && maxTokLen >= 5)) && score > bestScore) {
      bestScore = score;
      bestHits = hits;
      best = row;
    }
  }
  return bestHits >= 1 && bestScore >= 2 ? best : null;
}

const SIMILARITY_STOP_WORDS = new Set([
  'hola', 'buen', 'buena', 'buenas', 'tardes', 'dias', 'noches', 'este', 'esta', 'esto',
  'para', 'del', 'con', 'los', 'las', 'por', 'favor', 'una', 'uno', 'que', 'como', 'cuando',
  'amigo', 'hermano', 'saludos', 'disculpe', 'disculpa', 'me', 'te', 'se', 'le', 'nos', 'mi',
  'tu', 'su', 'el', 'la', 'un', 'de', 'en', 'al', 'es', 'son', 'muy', 'mas', 'hay', 'sin',
]);

function significantTokens(text: string): string[] {
  return Array.from(
    new Set(
      normalizeText(text)
        .replace(/[^a-z0-9 ]/g, ' ')
        .split(' ')
        .filter((w) => w.length >= 3 && !SIMILARITY_STOP_WORDS.has(w))
    )
  );
}

export function questionSimilarity(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = significantTokens(na);
  const tb = significantTokens(nb);
  if (ta.length === 0 || tb.length === 0) return 0;
  const setB = new Set(tb);
  const common = ta.filter((w) => setB.has(w));
  if (common.length === 0) return 0;
  const minLen = Math.min(ta.length, tb.length);
  if (common.length === 1) {
    return minLen === 1 && ta.length === 1 && tb.length === 1 && common[0].length >= 4 ? 0.9 : 0;
  }
  return common.length / minLen;
}

export function findTrainingOverride(
  message: string,
  examples: TrainingExample[] | undefined
): TrainingExample | null {
  if (!examples || examples.length === 0) return null;
  let best: TrainingExample | null = null;
  let bestScore = 0;

  for (const ex of examples) {
    if (ex.calificacion !== 'negativa') continue;
    if (!ex.omitirPregunta && !ex.respuestaIdeal?.trim()) continue;
    const score = questionSimilarity(message, ex.pregunta);
    if (score >= 0.65 && score > bestScore) {
      bestScore = score;
      best = ex;
    }
  }
  return best;
}

export function evaluateAutoReplyPreview(
  message: string,
  config: AutoReplyConfig,
  items: CatalogItem[],
  factor: number
): { ruleName: string; reply: string; matchedItem: string | null } {
  const norm = normalizeText(message);
  if (!norm) {
    return { ruleName: 'Escribe un mensaje para probar', reply: '', matchedItem: null };
  }

  if (isShortAckPreview(norm)) {
    return {
      ruleName: 'Omitido (agradecimiento o emoji corto)',
      reply: '',
      matchedItem: null,
    };
  }

  const compact = config.incluirCatalogo
    ? buildCompactCatalog(items, factor, config.redondearPrecio)
    : [];
  const match = findCatalogMatchPreview(message, compact);
  const precioInfo = match
    ? `El precio de ${match.i} (${match.m}) es de $${match.p1} (Bs. ${match.p2}). ${
        match.ex > 0 ? 'Disponible en inventario.' : 'Actualmente bajo pedido.'
      }`
    : 'El precio depende del modelo y código del repuesto; indícanos cuál buscas para confirmarte al instante.';

  const applyVars = (tpl: string) =>
    tpl
      .replace(/\{ubicacion\}/g, config.ubicacion)
      .replace(/\{contacto\}/g, config.contacto)
      .replace(/\{horario\}/g, config.horario)
      .replace(/\{envios\}/g, config.envios)
      .replace(/\{precio_info\}/g, precioInfo);

  // Check learned feedback overrides first (ignore rules & corrected replies)
  const learned = findTrainingOverride(message, config.entrenamiento);
  if (learned) {
    if (learned.omitirPregunta) {
      return {
        ruleName: 'Omitido (aprendido de tu entrenamiento)',
        reply: '',
        matchedItem: null,
      };
    }
    if (learned.respuestaIdeal?.trim()) {
      return {
        ruleName: 'Aprendido (corrección tuya)',
        reply: applyVars(learned.respuestaIdeal.trim()),
        matchedItem: match ? `${match.i} (${match.m})` : null,
      };
    }
  }

  for (const rule of config.reglas) {
    if (!rule.activa) continue;
    const keywords = rule.palabrasClave
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    if (keywords.some((k) => keywordMatches(norm, k))) {
      return {
        ruleName: rule.nombre,
        reply: applyVars(rule.respuesta),
        matchedItem: match ? `${match.i} (${match.m})` : null,
      };
    }
  }

  return {
    ruleName: 'Mensaje de respaldo (ninguna palabra clave coincidió)',
    reply: applyVars(config.mensajeRespaldo),
    matchedItem: match ? `${match.i} (${match.m})` : null,
  };
}

export function buildAutoReplyPythonScript(
  config: AutoReplyConfig,
  items: CatalogItem[],
  factor: number
): { filename: string; pythonCode: string } {
  const filename = 'bot_respuestas_fb.py';
  const compactCatalog = config.incluirCatalogo
    ? buildCompactCatalog(items, factor, config.redondearPrecio)
    : [];

  const payload = {
    ubicacion: config.ubicacion.trim(),
    contacto: config.contacto.trim(),
    horario: config.horario.trim(),
    envios: config.envios.trim(),
    mensaje_respaldo: config.mensajeRespaldo.trim(),
    pausa_min: Math.max(1, Number(config.pausaMinSeg) || 6),
    pausa_max: Math.max(Math.max(1, Number(config.pausaMinSeg) || 6), Number(config.pausaMaxSeg) || 14),
    intervalo_seg: Math.max(3, Number(config.intervaloSeg) || 10),
    max_por_hora: Math.max(1, Number(config.maxPorHora) || 30),
    cooldown_chat_seg: Math.max(15, Number(config.cooldownChatSeg) || 120),
    revisar_atrasados: Boolean(config.revisarAtrasados),
    max_dias_atrasados: Math.max(0, Number(config.maxDiasAtrasados ?? 7) || 0),
    reglas: config.reglas
      .filter((r) => r.activa && r.respuesta.trim())
      .map((r) => ({
        id: r.id,
        nombre: r.nombre.trim(),
        claves: r.palabrasClave
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean),
        respuesta: r.respuesta.trim(),
      })),
    entrenamiento: {
      correcciones: (config.entrenamiento || [])
        .filter((e) => e.calificacion === 'negativa' && !e.omitirPregunta && Boolean(e.respuestaIdeal?.trim()))
        .map((e) => ({
          pregunta: e.pregunta.trim(),
          respuesta: (e.respuestaIdeal || '').trim(),
          nota: (e.nota || '').trim(),
        })),
      omitir: (config.entrenamiento || [])
        .filter((e) => e.calificacion === 'negativa' && Boolean(e.omitirPregunta))
        .map((e) => ({
          pregunta: e.pregunta.trim(),
          nota: (e.nota || '').trim(),
        })),
    },
  };

  const configB64 = toBase64Utf8(JSON.stringify(payload));
  const catalogB64 = toBase64Utf8(JSON.stringify(compactCatalog));

  const pythonCode = `# -*- coding: utf-8 -*-
"""
TwoStock · Bot de Auto-Respuestas para Facebook Marketplace (v1.7)
Responde automáticamente preguntas frecuentes (ubicación, precio, contacto,
disponibilidad, envíos y horario) usando tus reglas, catálogo y entrenamiento.

Novedades v1.7:
  • Aplica tus correcciones de Entrenamiento (respuestas corregidas y mensajes a omitir).
  • Guarda el texto exacto enviado en respuestas_fb_log.json para calificarlo en TwoStock.
  • Corrige el bucle en chats ya leídos (Messenger pone en negrita el nombre siempre).
  • Triple detección de mensajes propios: etiqueta de Messenger ("Tú enviaste"),
    color de burbuja y posición en la columna (evita responderte a ti mismo).
  • Palabras clave exactas (evita falsos positivos como "hora" en "ahora" o "cel" en "excelente").
  • Envío confiable con acentos/emojis (insert_text + verificación de que salió).
  • Diagnóstico claro en consola para saber exactamente qué chats ve y cuáles omite.

Uso:
  1) Una sola vez:  pip install playwright && playwright install chromium
  2) Simular antes: python ${filename} --dry-run
  3) Activar bot (nuevos + leídos sin respuesta):
                    python ${filename}
  4) Solo no leídos (ignorar ya leídos):
                    python ${filename} --solo-nuevos
  5) Diagnóstico detallado:
                    python ${filename} --diag

Controles en consola:
  p = pausar | r = reanudar | rescan = volver a barrer | nuevos | atrasados | diag | estado | q = salir
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import random
import re
import shutil
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.request
from datetime import datetime
from pathlib import Path

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

SCRIPT_DIR = Path(__file__).resolve().parent
_PERFIL_LOCAL = SCRIPT_DIR / "perfil_chrome_fb_mensajes"
_PERFIL_GLOBAL = Path.home() / ".twostock" / "perfil_chrome_fb_mensajes"
PERFIL_CHROME = _PERFIL_LOCAL if (_PERFIL_LOCAL.is_dir() and any(_PERFIL_LOCAL.iterdir())) else _PERFIL_GLOBAL
ARCHIVO_LOG = SCRIPT_DIR / "respuestas_fb_log.json"
PUERTO_CHROME_CDP = 9223
URL_FB_HOME = "https://www.facebook.com/"
URL_INBOX_DEFAULT = "https://www.facebook.com/messages/t/"
SOLO_MARKETPLACE_DEFAULT = True

CONFIG = json.loads(base64.b64decode("${configB64}").decode("utf-8"))
CATALOGO = json.loads(base64.b64decode("${catalogB64}").decode("utf-8"))

SALUDOS_OPCIONALES = [
    "¡Hola! ",
    "Hola, ¿qué tal? ",
    "¡Buenas! ",
    "",
]

PALABRAS_COMUNES = {
    "hola", "buen", "buena", "buenas", "tardes", "dias", "noches", "cual", "precio",
    "vale", "cuanto", "sale", "salen", "disponible", "tienen", "donde", "estan",
    "ubicados", "este", "esta", "esto", "para", "del", "con", "los", "las", "por",
    "favor", "gracias", "info", "informacion", "quiero", "necesito", "busco",
    "nuevo", "nueva", "nuevos", "original", "originales", "marca", "pieza",
    "piezas", "repuesto", "repuestos", "parte", "partes", "carro", "camion",
    "vehiculo", "auto", "envio", "envios", "entrega", "retiro", "tienda",
    "costo", "modelo", "codigo", "numero", "amigo", "hermano", "saludos",
    "disculpe", "sigue", "todavia", "tendra", "tendran", "hay", "como",
}

AGRADECIMIENTOS_CORTOS = {
    "ok", "okay", "oky", "vale", "listo", "dale", "bien", "bueno", "perfecto",
    "excelente", "genial", "chevere", "gracias", "muchas gracias", "mil gracias",
    "gracias amigo", "ok gracias", "vale gracias", "listo gracias", "dale gracias",
    "perfecto gracias", "de acuerdo", "entendido", "copiado", "anotado", "amen",
    "si gracias", "no gracias", "hasta luego", "adios", "chao", "feliz dia",
    "feliz tarde", "feliz noche", "bendiciones", "saludos", "jaja", "jajaja",
    "je", "jeje", "ah ok", "ok listo",
}


def normalizar(texto: str) -> str:
    sin_tildes = "".join(
        ch for ch in unicodedata.normalize("NFKD", texto or "")
        if not unicodedata.combining(ch)
    )
    return re.sub(r"\\s+", " ", sin_tildes).strip().lower()


def clave_coincide(norm_texto: str, clave_cruda: str) -> bool:
    kw = normalizar(clave_cruda)
    if not kw:
        return False
    if re.fullmatch(r"[a-z0-9]+", kw) and len(kw) <= 7:
        return re.search(rf"(?:^|[^a-z0-9]){re.escape(kw)}(?:$|[^a-z0-9])", norm_texto) is not None
    return kw in norm_texto


def es_agradecimiento_corto(texto: str) -> bool:
    norm = normalizar(texto)
    if not norm or "?" in norm or "¿" in (texto or ""):
        return False
    limpio = re.sub(r"[^a-z0-9 ]", " ", norm)
    limpio = re.sub(r"\\s+", " ", limpio).strip()
    if not limpio:
        return True  # solo emojis como 👍
    return len(limpio) <= 28 and limpio in AGRADECIMIENTOS_CORTOS


def cargar_log() -> dict:
    if not ARCHIVO_LOG.is_file():
        return {"respondidos": {}, "timestamps_envios": []}
    try:
        data = json.loads(ARCHIVO_LOG.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            data.setdefault("respondidos", {})
            data.setdefault("timestamps_envios", [])
            return data
    except Exception:
        pass
    return {"respondidos": {}, "timestamps_envios": []}


def guardar_log(log: dict) -> None:
    try:
        ARCHIVO_LOG.write_text(json.dumps(log, ensure_ascii=False, indent=2), encoding="utf-8")
    except OSError as exc:
        print(f"   ⚠ No se pudo guardar {ARCHIVO_LOG.name}: {exc}")


def buscar_en_catalogo(texto_consulta: str, contexto_titulo: str = "") -> dict | None:
    if not CATALOGO:
        return None
    combinado = normalizar(f"{contexto_titulo} {texto_consulta}")
    if not combinado:
        return None

    for item in CATALOGO:
        cod = normalizar(str(item.get("c") or ""))
        if len(cod) >= 4 and re.search(rf"(?:^|[^a-z0-9]){re.escape(cod)}(?:$|[^a-z0-9])", combinado):
            return item

    tokens = list(dict.fromkeys(
        w for w in re.sub(r"[^a-z0-9 ]", " ", combinado).split()
        if len(w) >= 3 and w not in PALABRAS_COMUNES
    ))
    if not tokens:
        return None

    mejor = None
    mejor_puntaje = 0
    for item in CATALOGO:
        hay = normalizar(f"{item.get('m', '')} {item.get('i', '')}")
        hay_words = set(re.sub(r"[^a-z0-9 ]", " ", hay).split())
        puntaje = 0
        hits = 0
        max_len = 0
        for tk in tokens:
            if tk in hay_words or (len(tk) >= 5 and tk in hay):
                hits += 1
                max_len = max(max_len, len(tk))
                puntaje += 3 if len(tk) >= 6 else (2 if len(tk) >= 4 else 1)
        if (hits >= 2 or (hits == 1 and max_len >= 5)) and puntaje >= 2 and puntaje > mejor_puntaje:
            mejor_puntaje = puntaje
            mejor = item
    return mejor


PALABRAS_RELLENO_SIM = {
    "hola", "buen", "buena", "buenas", "tardes", "dias", "noches", "este", "esta", "esto",
    "para", "del", "con", "los", "las", "por", "favor", "una", "uno", "que", "como", "cuando",
    "amigo", "hermano", "saludos", "disculpe", "disculpa", "me", "te", "se", "le", "nos", "mi",
    "tu", "su", "el", "la", "un", "de", "en", "al", "es", "son", "muy", "mas", "hay", "sin",
}


def tokens_relevantes(texto: str) -> list[str]:
    return list(dict.fromkeys(
        w for w in re.sub(r"[^a-z0-9 ]", " ", normalizar(texto)).split()
        if len(w) >= 3 and w not in PALABRAS_RELLENO_SIM
    ))


def similitud_preguntas(a: str, b: str) -> float:
    na = normalizar(a)
    nb = normalizar(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    ta = tokens_relevantes(na)
    tb = set(tokens_relevantes(nb))
    if not ta or not tb:
        return 0.0
    comunes = [w for w in ta if w in tb]
    if not comunes:
        return 0.0
    min_len = min(len(ta), len(tb))
    if len(comunes) == 1:
        return 0.9 if (min_len == 1 and len(ta) == 1 and len(tb) == 1 and len(comunes[0]) >= 4) else 0.0
    return len(comunes) / min_len


def buscar_aprendizaje(mensaje_cliente: str) -> tuple[str, str]:
    """Devuelve ('omitir', '') | ('corregida', respuesta) | ('', '')."""
    ent = CONFIG.get("entrenamiento") or {}
    mejor_tipo = ""
    mejor_resp = ""
    mejor_score = 0.0

    for item in ent.get("omitir", []):
        sc = similitud_preguntas(mensaje_cliente, str(item.get("pregunta") or ""))
        if sc >= 0.65 and sc > mejor_score:
            mejor_score = sc
            mejor_tipo = "omitir"
            mejor_resp = ""

    for item in ent.get("correcciones", []):
        resp = str(item.get("respuesta") or "").strip()
        if not resp:
            continue
        sc = similitud_preguntas(mensaje_cliente, str(item.get("pregunta") or ""))
        if sc >= 0.65 and sc > mejor_score:
            mejor_score = sc
            mejor_tipo = "corregida"
            mejor_resp = resp

    return mejor_tipo, mejor_resp


def construir_respuesta(mensaje_cliente: str, titulo_chat: str = "") -> tuple[str, str, str]:
    norm = normalizar(mensaje_cliente)
    match = buscar_en_catalogo(mensaje_cliente, titulo_chat)
    if match:
        stock_txt = "Disponible en inventario." if float(match.get("ex") or 0) > 0 else "Actualmente bajo pedido."
        precio_info = (
            f"El precio de {match.get('i', '')} ({match.get('m', '')}) es de "
            f"\${match.get('p1', '')} (Bs. {match.get('p2', '')}). {stock_txt}"
        )
        matched_lbl = f"{match.get('i', '')} ({match.get('m', '')})"
    else:
        precio_info = (
            "El precio depende del modelo y código del repuesto; "
            "indícanos cuál buscas para confirmarte al instante."
        )
        matched_lbl = ""

    def aplicar_vars(tpl: str) -> str:
        return (
            tpl.replace("{ubicacion}", CONFIG.get("ubicacion", ""))
            .replace("{contacto}", CONFIG.get("contacto", ""))
            .replace("{horario}", CONFIG.get("horario", ""))
            .replace("{envios}", CONFIG.get("envios", ""))
            .replace("{precio_info}", precio_info)
        )

    tipo_apr, resp_apr = buscar_aprendizaje(mensaje_cliente)
    if tipo_apr == "omitir":
        return "Omitido (aprendizaje)", "", ""
    if tipo_apr == "corregida" and resp_apr:
        return "Aprendido (corrección)", aplicar_vars(resp_apr).strip(), matched_lbl

    regla_usada = "Respaldo"
    plantilla = CONFIG.get("mensaje_respaldo", "")
    for regla in CONFIG.get("reglas", []):
        claves = [str(c).strip() for c in regla.get("claves", []) if str(c).strip()]
        if any(clave_coincide(norm, c) for c in claves):
            regla_usada = regla.get("nombre") or "Regla"
            plantilla = regla.get("respuesta") or plantilla
            break

    texto = aplicar_vars(plantilla).strip()
    if texto and not normalizar(texto).startswith(("hola", "buenas", "buen dia", "gracias", "estamos", "si")):
        texto = random.choice(SALUDOS_OPCIONALES) + texto
    return regla_usada, texto, matched_lbl


def parece_mensaje_propio(texto: str) -> bool:
    """Evita responder a mensajes enviados por nosotros mismos."""
    norm = normalizar(texto)
    if not norm:
        return True
    pistas = [
        normalizar(CONFIG.get("ubicacion", ""))[:26],
        normalizar(CONFIG.get("contacto", ""))[:22],
        "gracias por escribirnos",
        "en breve un asesor te atiende",
        "puedes comunicarte directamente",
        "nuestro horario de atencion",
        "el precio depende del modelo y codigo",
        "seguimos disponibles",
    ]
    return any(p and len(p) >= 12 and p in norm for p in pistas)


class ControlBot:
    def __init__(self, revisar_atrasados: bool = True, diag: bool = False) -> None:
        self.lock = threading.Lock()
        self.pausado = False
        self.detener = False
        self.revisar_atrasados = revisar_atrasados
        self.solicitar_rescan = False
        self.diag = diag
        self.respondidos_sesion = 0
        self.respondidos_hora = 0

    def procesar(self, cmd: str) -> None:
        c = cmd.strip().lower()
        if c in ("p", "pausa", "pause"):
            with self.lock:
                self.pausado = True
            print("   ⏸ Bot en pausa. Escribe 'r' para reanudar.")
        elif c in ("r", "reanudar", "resume"):
            with self.lock:
                self.pausado = False
            print("   ▶ Bot reanudado.")
        elif c in ("atrasados", "pendientes", "backlog"):
            with self.lock:
                self.revisar_atrasados = True
                self.solicitar_rescan = True
            print("   🔎 Modo atrasados ACTIVADO: revisando chats ya leídos sin respuesta...")
        elif c in ("nuevos", "solo_nuevos"):
            with self.lock:
                self.revisar_atrasados = False
            print("   🔔 Modo solo nuevos ACTIVADO.")
        elif c in ("rescan", "revisar", "barrer"):
            with self.lock:
                self.solicitar_rescan = True
            print("   🔄 Re-escaneando lista de chats visibles...")
        elif c in ("diag", "debug", "log"):
            with self.lock:
                self.diag = not self.diag
                d = self.diag
            print(f"   🩺 Diagnóstico detallado: {'ACTIVADO' if d else 'desactivado'}.")
        elif c in ("q", "salir", "exit"):
            with self.lock:
                self.detener = True
            print("   ⏹ Cerrando bot...")
        elif c in ("estado", "status"):
            with self.lock:
                est = "PAUSADO" if self.pausado else "ACTIVO"
                modo_b = "Nuevos + Atrasados" if self.revisar_atrasados else "Solo nuevos/no leídos"
                print(
                    f"   ℹ Estado: {est} | Modo: {modo_b} | Diag: {'ON' if self.diag else 'OFF'} | "
                    f"Respondidos sesión: {self.respondidos_sesion} | "
                    f"Última hora: {self.respondidos_hora}/{CONFIG['max_por_hora']}"
                )


def iniciar_consola(control: ControlBot) -> threading.Thread:
    def _loop() -> None:
        if sys.platform == "win32":
            import msvcrt
            buf = ""
            while not control.detener:
                if msvcrt.kbhit():
                    ch = msvcrt.getwch()
                    if ch in ("\\r", "\\n"):
                        print()
                        if buf.strip():
                            control.procesar(buf)
                        buf = ""
                    elif ch == "\\b":
                        buf = buf[:-1]
                    elif ch == "\\x03":
                        control.detener = True
                        break
                    else:
                        buf += ch
                        print(ch, end="", flush=True)
                else:
                    time.sleep(0.15)
        else:
            import select
            while not control.detener:
                rlist, _, _ = select.select([sys.stdin], [], [], 0.25)
                if rlist:
                    line = sys.stdin.readline()
                    if not line:
                        break
                    if line.strip():
                        control.procesar(line)

    t = threading.Thread(target=_loop, name="twostock-bot-consola", daemon=True)
    t.start()
    return t


_BARRA_JS = r"""() => {
    if (window.__tsReplyBar) return;
    if (!document.documentElement) return;
    window.__tsReplyBar = true;
    const host = document.createElement("div");
    host.setAttribute("data-twostock-ui", "1");
    host.style.cssText = "all:initial;position:fixed;top:12px;right:12px;z-index:2147483647;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;";
    const sh = host.attachShadow({ mode: "open" });
    sh.innerHTML = [
        '<style>',
        '.b{background:rgba(17,18,21,.96);color:#F4F6F9;border:1px solid #2C313C;border-radius:11px;padding:8px 10px;min-width:210px;box-shadow:0 8px 24px rgba(0,0,0,.45);}',
        '.t{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;margin-bottom:4px;}',
        '.d{width:8px;height:8px;border-radius:99px;background:#34D399;}',
        '.p .d{background:#F59E0B;}',
        '.s{font-size:11px;color:#9BA5B5;margin-bottom:7px;font-variant-numeric:tabular-nums;}',
        '.r{display:flex;gap:6px;}',
        'button{flex:1;border:1px solid #2C313C;background:#1B1E24;color:#F4F6F9;border-radius:7px;padding:5px 8px;font-size:11.5px;font-weight:600;cursor:pointer;}',
        'button.w{background:#F59E0B;color:#0B0D11;border-color:transparent;}',
        'button.ok{background:#33C6F4;color:#0B0D11;border-color:transparent;}',
        'button.x{color:#FCA5A5;flex:0 0 auto;}',
        '</style>',
        '<div class="b" id="b">',
        '  <div class="t"><span class="d"></span><span id="st">Bot activo</span></div>',
        '  <div class="s" id="sm">Respondidos: 0</div>',
        '  <div class="r"><button id="tg" class="w">⏸ Pausar</button><button id="sp" class="x">⏹</button></div>',
        '</div>'
    ].join("");
    const mount = () => { if (document.body && !host.isConnected) document.body.appendChild(host); };
    if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount, { once: true });
    const b = sh.getElementById("b"), st = sh.getElementById("st"), sm = sh.getElementById("sm"), tg = sh.getElementById("tg"), sp = sh.getElementById("sp");
    window.__tsReplyUpdate = (s) => {
        b.classList.toggle("p", !!s.pausado);
        st.textContent = s.pausado ? "Bot en pausa" : "Bot activo";
        sm.textContent = "Respondidos: " + s.hoy + " · Hora: " + s.hora + "/" + s.maxHora;
        tg.textContent = s.pausado ? "▶ Reanudar" : "⏸ Pausar";
        tg.className = s.pausado ? "ok" : "w";
    };
    tg.addEventListener("click", () => window.twostock_reply_ctrl?.({ action: "toggle" }));
    sp.addEventListener("click", () => window.twostock_reply_ctrl?.({ action: "stop" }));
}"""


def escanear_chats_activos(page, solo_marketplace: bool = True) -> list[dict]:
    """
    Escanea TODOS los popups de chat abiertos ([role='dialog']) y el panel principal ([role='main']).
    Usa triple detección para saber si el último mensaje fue tuyo (etiqueta sr-only de Messenger,
    color de burbuja y posición en la columna) y etiqueta la caja exacta con data-ts-hilo.
    """
    try:
        chats = page.evaluate(
            r"""(soloMarketplace) => {
                document.querySelectorAll('[data-ts-hilo]').forEach(el => el.removeAttribute('data-ts-hilo'));

                const norm = (s) => (s || '')
                    .normalize('NFKD')
                    .replace(/[\\u0300-\\u036f]/g, '')
                    .replace(/\\s+/g, ' ')
                    .trim()
                    .toLowerCase();

                const esVisible = (el) => {
                    if (!el || el.closest('[data-twostock-ui]')) return false;
                    const st = getComputedStyle(el);
                    if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') === 0) return false;
                    const r = el.getBoundingClientRect();
                    return r.width > 12 && r.height > 10;
                };

                const parseRgb = (cssColor) => {
                    const m = (cssColor || '').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
                    if (!m) return null;
                    const a = m[4] !== undefined ? parseFloat(m[4]) : 1;
                    if (a < 0.25) return null;
                    return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)];
                };

                const esColorAcento = (rgb) => {
                    if (!rgb) return false;
                    const mx = Math.max(rgb[0], rgb[1], rgb[2]);
                    const mn = Math.min(rgb[0], rgb[1], rgb[2]);
                    return (mx - mn) >= 35;
                };

                const enCarpetaMarketplaceIzq = () => {
                    const u = location.href.toLowerCase();
                    if (u.includes('/marketplace/inbox')) return true;
                    if (!u.includes('/messages/')) return false;
                    return [...document.querySelectorAll('h1, h2, h3, [role="heading"], span')].some(h => {
                        if (h.closest('[data-twostock-ui], [role="dialog"], [role="row"], [role="gridcell"], a[href]')) return false;
                        const r = h.getBoundingClientRect();
                        return r.left >= 0 && r.left < 460 && r.top >= 40 && r.top < 210 && norm(h.innerText) === 'marketplace';
                    });
                };

                const cajas = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].filter(c => {
                    if (!esVisible(c)) return false;
                    const r = c.getBoundingClientRect();
                    return r.width > 80 && r.height >= 16;
                });

                const resultados = [];
                const scopesVistos = new Set();

                const FRASES_SISTEMA = [
                    'si te vas a reunir',
                    'consejos de seguridad',
                    'ver mas consejos',
                    'compartir la ubicacion en tiempo real',
                    'iniciaste este chat',
                    'inicio este chat',
                    'started this chat',
                    'ver perfil del comprador',
                    'view buyer',
                    'more options',
                    'mas opciones',
                    'message sent',
                    'mensaje enviado',
                    'enviaste un mensaje',
                    'marcar como vendido',
                    'mark as sold',
                    'marcado como vendido',
                    'calificar al comprador',
                    'calificar al vendedor',
                    'ahora ambos pueden calificarse',
                    'rate this buyer',
                    'rate each other',
                    'cifrado de extremo',
                    'end-to-end encrypted',
                    'ahora estan conectados',
                    'you are now connected',
                    'meta ai',
                    'meta usara',
                    'meta podra',
                    'a partir de ahora',
                    'este chat esta',
                    'no se puede responder',
                    'ya no esta disponible',
                    'se vendio este articulo',
                    'publicacion eliminada',
                    'ver detalles',
                    'entregado',
                    'enviado',
                    'visto',
                    'leido',
                    'activo ahora',
                    'active now',
                    'escribiendo',
                    'typing',
                    'escribe un mensaje',
                    'esta persona',
                    'mensajes y llamadas',
                    'esta conversacion',
                ];

                const esTextoSistemaOTiempo = (txt, nombreCompleto, primerNombre) => {
                    const n = norm(txt);
                    if (!n || n.length < 1) return true;
                    if (nombreCompleto && n === nombreCompleto) return true;
                    if (primerNombre && n === primerNombre) return true;
                    if (/^\\d{1,2}:\\d{2}(\\s*[ap]\\.?\\s*m\\.?)?$/i.test(n)) return true;
                    if (/^(hoy|ayer|today|yesterday|hace \\d+)/i.test(n) && n.length <= 28) return true;
                    if (/^(lun|mar|mie|jue|vie|sab|dom|mon|tue|wed|thu|fri|sat|sun)\\b/i.test(n) && n.length <= 24) return true;
                    if (/^\\d{1,2}\\s+(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic|jan|apr|aug|dec)\\b/i.test(n) && n.length <= 24) return true;
                    if (n === 'marketplace' || n === 'tu' || n === 'you' || n === 'mensaje' || n === 'message') return true;
                    if (n.length === 1 && !/[a-z0-9?]/i.test(n) && !/\\p{Extended_Pictographic}/u.test(txt)) return true;
                    if (FRASES_SISTEMA.some(f => n.includes(f))) return true;
                    return false;
                };

                const enCarpetaMpGlobal = enCarpetaMarketplaceIzq();

                for (let idx = 0; idx < cajas.length; idx++) {
                    const caja = cajas[idx];
                    const esDialogo = !!caja.closest('[role="dialog"]');
                    let root = esDialogo ? caja.closest('[role="dialog"]') : (caja.closest('[role="main"]') || document.body);
                    if (!root || root.closest('[data-twostock-ui]') || scopesVistos.has(root)) continue;
                    const rr = root.getBoundingClientRect();
                    if (rr.width < 220 || rr.height < 200) continue;
                    scopesVistos.add(root);

                    const cajaRect = caja.getBoundingClientRect();
                    const textoRoot = norm(root.innerText || '');

                    let titulo = '';
                    const headings = [...root.querySelectorAll('h1, h2, h3, [role="heading"], header a, header span')].filter(el => {
                        if (!esVisible(el)) return false;
                        const r = el.getBoundingClientRect();
                        return r.top >= rr.top - 4 && r.top <= rr.top + 115 && r.width > 40 && r.left < rr.left + rr.width * 0.85;
                    });
                    for (const h of headings) {
                        const t = (h.innerText || '').trim().split('\\n')[0].trim();
                        const tn = norm(t);
                        if (!t || t.length < 2) continue;
                        if (tn === 'marketplace' || tn.includes('view buyer') || tn.includes('more options') || tn.includes('ver perfil') || tn.includes('mas opciones') || tn.includes('cerrar') || tn.includes('minimizar')) continue;
                        titulo = t.slice(0, 110);
                        break;
                    }

                    let subtitulo = '';
                    const topSpans = [...root.querySelectorAll('span, a, div')].filter(el => {
                        if (!esVisible(el)) return false;
                        const r = el.getBoundingClientRect();
                        if (r.top < rr.top + 24 || r.top > rr.top + 170) return false;
                        const t = (el.innerText || '').trim();
                        return t.length >= 4 && t.length <= 140 && !t.includes('\\n');
                    });
                    for (const el of topSpans) {
                        const t = (el.innerText || '').trim();
                        const tn = norm(t);
                        if (!t || t === titulo) continue;
                        if (tn === 'marketplace' || tn.includes('view buyer') || tn.includes('more options') || tn.includes('ver perfil') || tn.includes('mas opciones') || tn.includes('inicio este chat') || tn.includes('mark as sold') || tn.includes('marcar como vendido')) continue;
                        if (t.includes('·') || t.includes('–') || t.includes(' - ') || el.closest('a[href*="/marketplace/"]')) {
                            if (t.length > subtitulo.length) subtitulo = t.slice(0, 140);
                        }
                    }

                    const esUrlMp = location.href.toLowerCase().includes('marketplace');
                    const tieneBadgesMp =
                        textoRoot.includes('view buyer') ||
                        textoRoot.includes('more options') ||
                        textoRoot.includes('ver perfil del comprador') ||
                        textoRoot.includes('mark as sold') ||
                        textoRoot.includes('marcar como vendido') ||
                        !!root.querySelector('a[href*="/marketplace/"]') ||
                        titulo.includes('·');
                    const esMarketplace = esUrlMp || enCarpetaMpGlobal || tieneBadgesMp;

                    if (soloMarketplace && !esMarketplace) continue;

                    const tituloNorm = norm(titulo);
                    if (tituloNorm.includes('marketplace assistant') || tituloNorm === 'meta ai' || tituloNorm === 'marketplace') {
                        continue;
                    }

                    // ID único: un popup [role='dialog'] NUNCA debe heredar el ID del chat de la URL principal
                    let hiloId = '';
                    const linkHilo = root.querySelector('a[href*="/messages/t/"], a[href*="/messages/marketplace/t/"], a[href*="/marketplace/t/"]');
                    if (linkHilo) {
                        const mh = (linkHilo.getAttribute('href') || '').match(/\\/(?:messages\\/(?:marketplace\\/)?t|marketplace\\/t)\\/([^/?#]+)/);
                        if (mh) hiloId = mh[1];
                    }
                    if (!hiloId && !esDialogo && location.href.includes('/messages/')) {
                        const mu = location.href.match(/\\/messages\\/(?:marketplace\\/)?t\\/([^/?#]+)/);
                        if (mu) hiloId = mu[1];
                    }
                    if (!hiloId) {
                        hiloId = (esDialogo ? 'popup:' : 'chat:') + (titulo || 'sin_titulo') + '|' + (subtitulo || '');
                    }

                    caja.setAttribute('data-ts-hilo', hiloId);

                    const nombreCompleto = tituloNorm.split('·')[0].trim();
                    const primerNombre = nombreCompleto ? nombreCompleto.split(/\\s+/)[0] : '';
                    const subNorm = norm(subtitulo);

                    // Calcular límite superior real del área de mensajes (debajo de botones "View buyer" / cabecera)
                    let topLimite = rr.top + (esDialogo ? 96 : 118);
                    const botonesCab = [...root.querySelectorAll('button, [role="button"], a[href*="/marketplace/item"]')].filter(el => {
                        if (!esVisible(el)) return false;
                        const r = el.getBoundingClientRect();
                        if (r.top < rr.top + 32 || r.top > rr.top + 175) return false;
                        const bn = norm(el.innerText || el.getAttribute('aria-label') || '');
                        return bn.includes('view buyer') || bn.includes('more options') || bn.includes('ver perfil') || bn.includes('mas opciones') || bn.includes('mark as sold') || bn.includes('marcar como vendido');
                    });
                    for (const b of botonesCab) {
                        const br = b.getBoundingClientRect();
                        if (br.bottom + 4 > topLimite && br.bottom < cajaRect.top - 40) {
                            topLimite = br.bottom + 4;
                        }
                    }
                    const bottomLimite = cajaRect.top - 6;

                    const candidatos = [...root.querySelectorAll('[dir="auto"]')].filter(el => {
                        if (!esVisible(el)) return false;
                        if (el.closest('[contenteditable="true"], button, [role="button"], nav, header, a[href]')) return false;
                        if (el.querySelector('[dir="auto"]')) return false;
                        const r = el.getBoundingClientRect();
                        if (r.width < 8 || r.height < 10) return false;
                        if (r.top < topLimite || r.bottom > bottomLimite) return false;
                        const txt = (el.innerText || '').trim();
                        if (!txt || txt.length > 600) return false;
                        const tn = norm(txt);
                        if (tn === tituloNorm || (subNorm && tn === subNorm)) return false;
                        if (esTextoSistemaOTiempo(txt, nombreCompleto, primerNombre)) return false;
                        // Descartar avisos centrados anchos de Facebook (seguridad / términos)
                        const margenIzq = r.left - rr.left;
                        const margenDer = rr.right - r.right;
                        if (r.width > rr.width * 0.68 && Math.abs(margenIzq - margenDer) < 28) return false;
                        return true;
                    });

                    if (!candidatos.length) continue;

                    candidatos.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
                    const ultimo = candidatos[candidatos.length - 1];
                    const ur = ultimo.getBoundingClientRect();

                    // Columna real de scroll de mensajes (evita confusión con panel lateral derecho en Messenger)
                    let colLeft = rr.left;
                    let colWidth = rr.width;
                    let anc = ultimo.parentElement;
                    while (anc && anc !== root) {
                        const st = getComputedStyle(anc);
                        const ar = anc.getBoundingClientRect();
                        if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && ar.width >= 200 && ar.height >= 120) {
                            colLeft = ar.left;
                            colWidth = ar.width;
                            break;
                        }
                        anc = anc.parentElement;
                    }
                    const colRight = colLeft + colWidth;

                    // Señal A: etiqueta de accesibilidad / texto de la fila contenedora
                    let esPropio = false;
                    let motivo = 'posicion_izq';
                    const rowCont = ultimo.closest('[role="row"], [data-scope="messages_table"]') || ultimo.parentElement?.parentElement?.parentElement;
                    if (rowCont) {
                        const rowMeta = norm((rowCont.getAttribute('aria-label') || '') + ' ' + (rowCont.innerText || '').slice(0, 120));
                        if (/^(tu enviaste|enviaste|you sent|respondiste|you replied)\\b/.test(rowMeta) || rowMeta.includes('tu enviaste:') || rowMeta.includes('you sent:')) {
                            esPropio = true;
                            motivo = 'etiqueta_propia';
                        }
                    }

                    // Señal B: color de acento (azul/morado) en la burbuja contenedora = mensaje enviado por ti
                    if (!esPropio) {
                        let pEl = ultimo;
                        for (let lvl = 0; lvl < 5 && pEl && pEl !== root; lvl++) {
                            const bg = parseRgb(getComputedStyle(pEl).backgroundColor);
                            if (esColorAcento(bg)) {
                                esPropio = true;
                                motivo = 'color_burbuja';
                                break;
                            }
                            pEl = pEl.parentElement;
                        }
                    }

                    // Señal C: posición horizontal en la columna (comprador pegado a la izquierda, tú pegado a la derecha)
                    if (!esPropio) {
                        const gapIzq = ur.left - colLeft;
                        const gapDer = colRight - ur.right;
                        const centroX = ur.left + ur.width / 2;
                        if (gapDer < gapIzq - 24 && centroX > colLeft + colWidth * 0.52) {
                            esPropio = true;
                            motivo = 'posicion_der';
                        } else if (gapIzq > colWidth * 0.36 && gapDer < colWidth * 0.14) {
                            esPropio = true;
                            motivo = 'alineacion_der';
                        }
                    }

                    resultados.push({
                        hiloId,
                        titulo,
                        subtitulo,
                        msg: (ultimo.innerText || '').trim(),
                        esPropio,
                        motivo,
                        esMarketplace,
                        esDialogo,
                    });
                }
                return resultados;
            }""",
            solo_marketplace,
        )
        return chats if isinstance(chats, list) else []
    except Exception:
        return []


def entrar_carpeta_marketplace(page) -> bool:
    """En la bandeja general de Messenger (/messages/t/), entra a la carpeta 'Marketplace' si aparece."""
    try:
        u = (page.url or "").lower()
        if "/marketplace/inbox" in u:
            return False
        if "/messages/" not in u:
            return False
        clico = page.evaluate(
            r"""() => {
                const norm = (s) => (s || '').normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').replace(/\\s+/g, ' ').trim().toLowerCase();
                // Si ya estamos dentro de la carpeta Marketplace (encabezado en barra izquierda, nunca una fila clicable)
                const yaEnMp = [...document.querySelectorAll('h1, h2, h3, [role="heading"], span')].some(h => {
                    if (h.closest('[data-twostock-ui], [role="dialog"], [role="row"], [role="gridcell"], a[href]')) return false;
                    const r = h.getBoundingClientRect();
                    return r.left >= 0 && r.left < 460 && r.top >= 40 && r.top < 210 && norm(h.innerText) === 'marketplace';
                });
                if (yaEnMp) return false;

                // Buscar la fila de carpeta 'Marketplace' en la lista lateral (ignora 'Facebook Marketplace Assistant')
                const candidatos = [...document.querySelectorAll('a, div[role="link"], div[role="button"], div[role="row"], div[tabindex="0"], span')];
                for (const el of candidatos) {
                    if (el.closest('[data-twostock-ui], [role="dialog"]')) continue;
                    const r = el.getBoundingClientRect();
                    if (r.left < 0 || r.left > 460 || r.top < 90 || r.top > 700) continue;
                    if (r.width < 70 || r.height < 24 || r.height > 96) continue;
                    const lineas = (el.innerText || '').split('\\n').map(l => norm(l)).filter(Boolean);
                    if (!lineas.length) continue;
                    if (lineas[0] === 'marketplace') {
                        const target = el.querySelector('a, [role="link"], [role="button"]') || el.closest('a, [role="link"], [role="button"], [role="row"], [tabindex="0"]') || el;
                        target.click();
                        return true;
                    }
                }
                return false;
            }"""
        )
        return bool(clico)
    except Exception:
        return False


def abrir_siguiente_chat_no_leido(
    page,
    solo_marketplace: bool = True,
    revisar_atrasados: bool = True,
    ya_revisados: set[str] | None = None,
    max_dias: int = 7,
    permitir_scroll: bool = True,
) -> dict:
    """
    Entra a la carpeta Marketplace (si aplica) y abre el siguiente chat pendiente:
      - Prioridad 1: chats con indicador real de NO LEÍDO (evita falsos positivos de nombre en negrita).
      - Prioridad 2 (si revisar_atrasados=True): chats YA LEÍDOS donde la vista previa no empieza con 'Tú:' / 'Enviaste'.
    Devuelve dict con { ok, tipo, key, total, noLeidos, atrasados, carpetaMp }.
    """
    if entrar_carpeta_marketplace(page):
        time.sleep(1.5)

    revisados_list = list(ya_revisados or [])[-500:]

    def _buscar_y_clicar(hacer_scroll: bool = False) -> dict:
        try:
            res = page.evaluate(
                r"""([soloMarketplace, revisarAtrasados, revisadosArr, maxDias, hacerScroll]) => {
                    const norm = (s) => (s || '').normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').replace(/\\s+/g, ' ').trim().toLowerCase();
                    const urlLow = location.href.toLowerCase();
                    const enInbox = urlLow.includes('/messages/') || urlLow.includes('/marketplace/inbox');
                    if (!enInbox) return { ok: false, enInbox: false, carpetaMp: false, total: 0, noLeidos: 0, atrasados: 0 };

                    const yaRevisados = new Set(revisadosArr || []);
                    const enCarpetaMp = urlLow.includes('/marketplace/inbox') || [...document.querySelectorAll('h1, h2, h3, [role="heading"], span')].some(h => {
                        if (h.closest('[data-twostock-ui], [role="dialog"], [role="row"], [role="gridcell"], a[href]')) return false;
                        const r = h.getBoundingClientRect();
                        return r.left >= 0 && r.left < 460 && r.top >= 40 && r.top < 210 && norm(h.innerText) === 'marketplace';
                    });

                    if (soloMarketplace && !enCarpetaMp) {
                        return { ok: false, enInbox: true, carpetaMp: false, total: 0, noLeidos: 0, atrasados: 0 };
                    }

                    const limpiarTiempo = (texto) => {
                        return norm(texto)
                            .replace(/\\s*[·•-]\\s*(?:ahora|now|\\d+\\s*(?:seg|s|min|m|h|hr|hrs|d|dia|dias|sem|w|mes|meses|mo|a|ano|anos|y|yr)|\\d{1,2}\\s+(?:ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic|jan|apr|aug|dec))\\s*$/i, '')
                            .replace(/\\s+/g, ' ')
                            .trim();
                    };

                    const estimarDias = (textoLinea) => {
                        const t = norm(textoLinea);
                        if (!t) return 0;
                        if (t.includes('ahora') || t.includes('now') || /\\b\\d+\\s*(seg|min|m|h|hr|hrs)\\b/.test(t)) return 0;
                        if (t.includes('ayer') || t.includes('yesterday')) return 1;
                        const mD = t.match(/\\b(\\d+)\\s*d(?:ia|ias)?\\b/);
                        if (mD) return parseInt(mD[1], 10);
                        const mS = t.match(/\\b(\\d+)\\s*(?:sem|w)\\b/);
                        if (mS) return parseInt(mS[1], 10) * 7;
                        const mMo = t.match(/\\b(\\d+)\\s*(?:mes|meses|mo)\\b/);
                        if (mMo) return parseInt(mMo[1], 10) * 30;
                        const mA = t.match(/\\b(\\d+)\\s*(?:a|ano|anos|y|yr)\\b/);
                        if (mA) return parseInt(mA[1], 10) * 365;
                        if (/\\b\\d{1,2}\\s+(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic|jan|apr|aug|dec)\\b/.test(t)) return 14;
                        return 0;
                    };

                    const PREFIJOS_PROPIOS = ['tu:', 'you:', 'enviaste', 'you sent', 'respondiste', 'you replied', 'marcado como', 'calificaste', 'tu '];

                    // Preferir enlaces clicables reales antes que div[role='row']
                    const rawEls = [
                        ...document.querySelectorAll('a[href*="/messages/t/"], a[href*="/messages/marketplace/t/"], a[href*="/marketplace/t/"]'),
                        ...document.querySelectorAll('div[role="gridcell"] [role="link"], div[role="row"]'),
                    ];

                    const candidatos = [];
                    const vistos = new Set();

                    for (const a of rawEls) {
                        if (a.closest('[data-twostock-ui], [role="dialog"]')) continue;
                        const r = a.getBoundingClientRect();
                        if (r.left < 0 || r.left > 460 || r.width < 120 || r.height < 42 || r.height > 120 || r.top < 88) continue;
                        const lineas = (a.innerText || '').split('\\n').map(l => l.trim()).filter(Boolean);
                        if (lineas.length < 2) continue;
                        const primera = norm(lineas[0]);
                        if (!primera || primera === 'marketplace' || primera.includes('marketplace assistant') || primera === 'meta ai' || primera === 'chats') continue;

                        const previewBruta = lineas.slice(1).join(' ');
                        const prevNorm = norm(previewBruta);
                        const prevSinTiempo = limpiarTiempo(previewBruta);
                        const rowKey = primera + '|' + prevSinTiempo.slice(0, 60);
                        if (vistos.has(rowKey)) continue;
                        vistos.add(rowKey);

                        // Detectar NO LEÍDO de forma estricta (no confundir con el nombre en negrita ni con "Marcar como no leído")
                        const ariaClean = norm(a.getAttribute('aria-label') || '')
                            .replace(/marcar como no le[ií]do/g, '')
                            .replace(/mark as unread/g, '');
                        let tienePuntoAzul = false;
                        for (const dot of a.querySelectorAll('div, span')) {
                            const dr = dot.getBoundingClientRect();
                            if (dr.width >= 6 && dr.width <= 14 && dr.height >= 6 && dr.height <= 14 && Math.abs(dr.width - dr.height) <= 2) {
                                const bg = getComputedStyle(dot).backgroundColor || '';
                                const m = bg.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
                                if (m && parseInt(m[3], 10) > 170 && parseInt(m[1], 10) < 100) {
                                    tienePuntoAzul = true;
                                    break;
                                }
                            }
                        }
                        let previewEnNegrita = false;
                        for (const sp of a.querySelectorAll('span')) {
                            const stxt = norm(sp.innerText || '');
                            if (!stxt || stxt === primera || stxt.length < 2) continue;
                            if (prevSinTiempo && (prevSinTiempo.includes(stxt) || stxt.includes(prevSinTiempo.slice(0, 12)))) {
                                if (parseInt(getComputedStyle(sp).fontWeight || '400', 10) >= 600) {
                                    previewEnNegrita = true;
                                    break;
                                }
                            }
                        }
                        const esNoLeido = tienePuntoAzul || previewEnNegrita || ariaClean.includes('mensaje no leido') || ariaClean.includes('unread message');
                        const esPropioPrev = PREFIJOS_PROPIOS.some(p => prevNorm.startsWith(p));
                        const clickTarget = a.matches('a, [role="link"]') ? a : (a.querySelector('a[href], [role="link"], [role="button"]') || a);

                        candidatos.push({
                            el: clickTarget,
                            rowKey,
                            primera,
                            esNoLeido,
                            esPropioPrev,
                            dias: estimarDias(previewBruta),
                            top: r.top,
                        });
                    }

                    candidatos.sort((x, y) => x.top - y.top);
                    const noLeidosPend = candidatos.filter(c => c.esNoLeido && !c.esPropioPrev && !yaRevisados.has(c.rowKey));
                    const atrasadosPend = candidatos.filter(c => !c.esNoLeido && !c.esPropioPrev && !yaRevisados.has(c.rowKey) && (maxDias <= 0 || c.dias <= maxDias));

                    // 1) Prioridad: no leídos primero (siempre saltando los ya revisados con el mismo mensaje)
                    if (noLeidosPend.length > 0) {
                        const c = noLeidosPend[0];
                        c.el.scrollIntoView({ block: 'nearest' });
                        c.el.click();
                        return { ok: true, tipo: 'no_leido', key: c.rowKey, nombre: c.primera, enInbox: true, carpetaMp: true, total: candidatos.length, noLeidos: noLeidosPend.length, atrasados: atrasadosPend.length };
                    }

                    // 2) Chats ya leídos (p. ej. abiertos en el celular) sin respuesta nuestra
                    if (revisarAtrasados) {
                        if (atrasadosPend.length > 0) {
                            const c = atrasadosPend[0];
                            c.el.scrollIntoView({ block: 'nearest' });
                            c.el.click();
                            return { ok: true, tipo: 'atrasado', key: c.rowKey, nombre: c.primera, enInbox: true, carpetaMp: true, total: candidatos.length, noLeidos: 0, atrasados: atrasadosPend.length };
                        }

                        if (hacerScroll && candidatos.length > 0) {
                            let scroller = candidatos[0].el.parentElement;
                            while (scroller && scroller !== document.body) {
                                const st = getComputedStyle(scroller);
                                if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && scroller.scrollHeight > scroller.clientHeight + 20) {
                                    const antes = scroller.scrollTop;
                                    scroller.scrollTop = Math.min(scroller.scrollHeight, antes + 380);
                                    return { ok: false, scrolled: scroller.scrollTop > antes, enInbox: true, carpetaMp: true, total: candidatos.length, noLeidos: 0, atrasados: 0 };
                                }
                                scroller = scroller.parentElement;
                            }
                        }
                    }

                    return { ok: false, scrolled: false, enInbox: true, carpetaMp: true, total: candidatos.length, noLeidos: noLeidosPend.length, atrasados: atrasadosPend.length };
                }""",
                [solo_marketplace, revisar_atrasados, revisados_list, max_dias, hacer_scroll],
            )
            return res if isinstance(res, dict) else {"ok": False}
        except Exception:
            return {"ok": False}

    r1 = _buscar_y_clicar(hacer_scroll=False)
    if r1.get("ok"):
        return r1

    if revisar_atrasados and permitir_scroll and r1.get("carpetaMp"):
        for _ in range(3):
            r_sc = _buscar_y_clicar(hacer_scroll=True)
            if r_sc.get("ok"):
                return r_sc
            if not r_sc.get("scrolled"):
                break
            time.sleep(0.9)
            r_after = _buscar_y_clicar(hacer_scroll=False)
            if r_after.get("ok"):
                return r_after

    return r1


def enviar_mensaje_fb(page, texto: str, hilo_id: str | None = None, solo_marketplace: bool = True) -> bool:
    """Escribe y envía el mensaje en la caja exacta del chat/popup indicado por hilo_id, verificando el envío."""
    try:
        escanear_chats_activos(page, solo_marketplace=solo_marketplace)
        caja = None
        if hilo_id:
            loc = page.locator('[contenteditable="true"][role="textbox"][data-ts-hilo]')
            try:
                for i in range(loc.count()):
                    cand = loc.nth(i)
                    if (cand.get_attribute("data-ts-hilo") or "") == hilo_id and cand.is_visible():
                        caja = cand
                        break
            except Exception:
                caja = None
        if caja is None:
            if hilo_id:
                print("   ⚠ Se cerró o cambió el popup del comprador antes de enviar.")
                return False
            caja = page.locator('[contenteditable="true"][role="textbox"]').last
        if caja.count() == 0 or not caja.is_visible():
            return False

        caja.click(timeout=3500)
        time.sleep(0.35)

        lineas = texto.splitlines()
        for idx, linea in enumerate(lineas):
            if linea:
                # insert_text respeta tildes, ñ, ¡, ¿ y emojis en el editor Lexical de Messenger
                try:
                    page.keyboard.insert_text(linea)
                    time.sleep(random.uniform(0.18, 0.38))
                except Exception:
                    page.keyboard.type(linea, delay=random.randint(18, 38))
            if idx < len(lineas) - 1:
                page.keyboard.press("Shift+Enter")
                time.sleep(0.14)

        # Verificar que el texto realmente quedó escrito en la caja antes de enviar
        escrito = ""
        try:
            escrito = (caja.inner_text(timeout=1500) or "").strip()
        except Exception:
            escrito = ""
        if not escrito:
            caja.click(timeout=2000)
            time.sleep(0.2)
            for idx, linea in enumerate(lineas):
                if linea:
                    page.keyboard.type(linea, delay=random.randint(16, 32))
                if idx < len(lineas) - 1:
                    page.keyboard.press("Shift+Enter")
                    time.sleep(0.12)

        time.sleep(random.uniform(0.35, 0.7))
        page.keyboard.press("Enter")
        time.sleep(0.75)

        # Comprobar si la caja se vació (señal de que el mensaje salió); si no, intentar botón Enviar del MISMO chat
        try:
            restante = (caja.inner_text(timeout=1200) or "").strip()
            if restante:
                # Buscar el botón Enviar exacto dentro del mismo popup/contenedor de la caja (evita 'Enviar un me gusta')
                clico_btn = page.evaluate(
                    r"""(hiloId) => {
                        const norm = (s) => (s || '').normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').trim().toLowerCase();
                        const cajas = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')];
                        const caja = cajas.find(c => !hiloId || c.getAttribute('data-ts-hilo') === hiloId);
                        if (!caja) return false;
                        const root = caja.closest('[role="dialog"]') || caja.closest('[role="main"]') || document.body;
                        const btns = [...root.querySelectorAll('[role="button"], button')];
                        for (const b of btns) {
                            const aria = norm(b.getAttribute('aria-label') || '');
                            if (!aria) continue;
                            if (aria.includes('me gusta') || aria.includes('like') || aria.includes('adjunt') || aria.includes('attach') || aria.includes('emoji') || aria.includes('sticker') || aria.includes('gif') || aria.includes('voz') || aria.includes('voice')) continue;
                            if (aria === 'enviar' || aria === 'send' || aria.includes('presiona enter para enviar') || aria.includes('press enter to send')) {
                                b.click();
                                return true;
                            }
                        }
                        return false;
                    }""",
                    hilo_id or "",
                )
                if clico_btn:
                    time.sleep(0.7)
                restante = (caja.inner_text(timeout=1200) or "").strip()
                if restante:
                    print("   ⚠ El texto quedó en la caja; no se confirmó el envío.")
                    return False
        except Exception:
            pass
        return True
    except Exception as exc:
        print(f"   ⚠ No se pudo escribir la respuesta: {exc}")
        return False


def actualizar_barra(page, control: ControlBot) -> None:
    try:
        page.evaluate(
            "(s) => window.__tsReplyUpdate && window.__tsReplyUpdate(s)",
            {
                "pausado": control.pausado,
                "hoy": control.respondidos_sesion,
                "hora": control.respondidos_hora,
                "maxHora": CONFIG["max_por_hora"],
            },
        )
    except Exception:
        pass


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
    if not _cdp_disponible(puerto):
        exe = _buscar_ejecutable_chrome()
        if not exe:
            return None, None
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
        popen_kw: dict = {"stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL}
        if sys.platform == "win32":
            popen_kw["creationflags"] = getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        subprocess.Popen(cmd, **popen_kw)
        for _ in range(30):
            if _cdp_disponible(puerto):
                break
            time.sleep(0.35)
        else:
            return None, None

    browser = p.chromium.connect_over_cdp(f"http://127.0.0.1:{puerto}")
    ctx = browser.contexts[0] if browser.contexts else browser.new_context(viewport=None, locale="es-VE")
    return browser, ctx


def _esta_en_login_fb(page) -> bool:
    try:
        u = (page.url or "").lower()
    except Exception:
        u = ""
    if any(k in u for k in ("login", "checkpoint", "two_factor", "recover", "/auth/")):
        return True
    try:
        return page.locator('input[name="email"], input[name="pass"]').count() > 0
    except Exception:
        return False


def main() -> None:
    dry_run = "--dry-run" in sys.argv
    solo_marketplace = "--todos" not in sys.argv
    sin_preguntas = "--sin-preguntas" in sys.argv
    diag_inicial = "--diag" in sys.argv
    url_inicio = URL_INBOX_DEFAULT
    if "--url" in sys.argv:
        i = sys.argv.index("--url")
        if i + 1 < len(sys.argv):
            url_inicio = sys.argv[i + 1]

    revisar_atrasados = bool(CONFIG.get("revisar_atrasados", True))
    if "--atrasados" in sys.argv or "--pendientes" in sys.argv:
        revisar_atrasados = True
    elif "--solo-nuevos" in sys.argv or "--solo-no-leidos" in sys.argv:
        revisar_atrasados = False

    max_dias_atrasados = int(CONFIG.get("max_dias_atrasados", 7) or 0)
    if "--dias" in sys.argv:
        i = sys.argv.index("--dias")
        if i + 1 < len(sys.argv) and sys.argv[i + 1].isdigit():
            max_dias_atrasados = int(sys.argv[i + 1])

    perfil_dir = PERFIL_CHROME
    if "--perfil" in sys.argv:
        i = sys.argv.index("--perfil")
        if i + 1 < len(sys.argv) and sys.argv[i + 1].strip():
            nombre_perfil = re.sub(r"[^a-zA-Z0-9_-]", "_", sys.argv[i + 1].strip())
            perfil_dir = SCRIPT_DIR / nombre_perfil

    if (
        not dry_run
        and not sin_preguntas
        and "--atrasados" not in sys.argv
        and "--pendientes" not in sys.argv
        and "--solo-nuevos" not in sys.argv
        and "--solo-no-leidos" not in sys.argv
        and sys.stdin
        and sys.stdin.isatty()
    ):
        def_op = "1" if revisar_atrasados else "2"
        print("\\n💬 ¿Qué chats quieres que responda el bot?")
        print("   [1] Todos los pendientes (nuevos + ya leídos desde el celular sin respuesta)")
        print("   [2] Solo los que están en negrita / no leídos")
        try:
            op = input(f"   Elige [1/2] (ENTER = {def_op}): ").strip()
            if op == "1":
                revisar_atrasados = True
            elif op == "2":
                revisar_atrasados = False
        except (EOFError, KeyboardInterrupt):
            pass

    antig_txt = f"últimos {max_dias_atrasados} día(s)" if max_dias_atrasados > 0 else "sin límite de días"
    print("🤖 TwoStock · Bot de Auto-Respuestas FB v1.6")
    print(f"   Modo: {'SIMULACIÓN (--dry-run, no envía mensajes)' if dry_run else 'EN VIVO (responde mensajes)'}")
    print(f"   Alcance: {'Solo chats de Marketplace (usa --todos para personales)' if solo_marketplace else 'Todos los chats (--todos)'}")
    print(f"   Ya leídos sin respuesta: {'SÍ (' + antig_txt + ')' if revisar_atrasados else 'NO (solo no leídos)'}")
    print(f"   Perfil Chrome: {perfil_dir}/ (compatible en paralelo con el Paso 5)")
    print(f"   Reglas activas: {len(CONFIG['reglas'])} | Repuestos en catálogo: {len(CATALOGO)}")
    print(f"   Límite: {CONFIG['max_por_hora']} respuestas/hora | Pausa: {CONFIG['pausa_min']}-{CONFIG['pausa_max']}s")

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("\\n❌ Falta instalar Playwright:")
        print("   pip install playwright && playwright install chromium")
        sys.exit(1)

    log = cargar_log()
    control = ControlBot(revisar_atrasados=revisar_atrasados, diag=diag_inicial)
    perfil_dir.mkdir(parents=True, exist_ok=True)
    ultimo_envio_por_chat: dict[str, float] = {}
    chats_revisados_barrido: set[str] = set()
    barrido_anunciado = False
    ultimo_aviso_lista = ""
    aviso_sin_carpeta = False

    with sync_playwright() as p:
        browser_cdp = None
        ctx = None
        if "--playwright" not in sys.argv:
            try:
                browser_cdp, ctx = _iniciar_chrome_real_cdp(p, perfil_dir, PUERTO_CHROME_CDP)
            except Exception:
                browser_cdp = None
                ctx = None

        if ctx is None:
            for ch in ("chrome", "msedge", None):
                try:
                    kw: dict = {
                        "user_data_dir": str(perfil_dir.resolve()),
                        "headless": False,
                        "viewport": None,
                        "args": ["--disable-blink-features=AutomationControlled", "--start-maximized", "--no-first-run"],
                        "ignore_default_args": ["--enable-automation", "--no-sandbox"],
                        "locale": "es-VE",
                    }
                    if ch:
                        kw["channel"] = ch
                    ctx = p.chromium.launch_persistent_context(**kw)
                    break
                except Exception:
                    ctx = None
            if ctx is None:
                print(f"\\n❌ No se pudo abrir el perfil '{perfil_dir.name}'.")
                print("   Si ya tienes otra ventana de este mismo bot abierta, ciérrala o usa --perfil otro_nombre.")
                sys.exit(1)
            try:
                ctx.add_init_script("Object.defineProperty(navigator, 'webdriver', { get: () => undefined });")
            except Exception:
                pass

        page = ctx.pages[0] if ctx.pages else ctx.new_page()

        def _ctrl_ui(payload):
            if isinstance(payload, dict):
                act = payload.get("action")
                if act == "toggle":
                    control.procesar("r" if control.pausado else "p")
                elif act == "stop":
                    control.procesar("q")
            actualizar_barra(page, control)

        try:
            ctx.expose_function("twostock_reply_ctrl", _ctrl_ui)
        except Exception:
            pass
        try:
            ctx.add_init_script(_BARRA_JS)
        except Exception:
            pass

        hilo_consola = None
        try:
            page.goto(URL_FB_HOME, wait_until="domcontentloaded", timeout=60000)
            time.sleep(2.0)
            while _esta_en_login_fb(page):
                print("\\n🔐 Inicia sesión en Facebook en la ventana de Chrome abierta (acepta guardar dispositivo si pregunta).")
                try:
                    input("   Cuando ya veas Facebook abierto normalmente, pulsa ENTER aquí... ")
                except (EOFError, KeyboardInterrupt):
                    break
                time.sleep(1.5)
                if not _esta_en_login_fb(page):
                    break
                print("   ℹ Aún parece estar en login o verificación; complétalo primero.")

            page.goto(url_inicio, wait_until="domcontentloaded", timeout=60000)
            # Esperar hasta ~6s a que Messenger termine de pintar la barra lateral y entrar a 'Marketplace'
            entro_mp = False
            if solo_marketplace:
                for _ in range(6):
                    time.sleep(1.0)
                    if entrar_carpeta_marketplace(page):
                        entro_mp = True
                        print("   🛍 Carpeta 'Marketplace' abierta en Messenger.")
                        time.sleep(1.6)
                        break
                if not entro_mp:
                    print("   ℹ Buscando carpeta 'Marketplace' en segundo plano (si no aparece, puedes abrirla manualmente o usar --todos).")
            else:
                time.sleep(2.5)

            page.evaluate(_BARRA_JS)
            actualizar_barra(page, control)
            print("\\n✅ Bot vigilando Marketplace. Comandos: p | r | atrasados | nuevos | rescan | diag | estado | q\\n")
            if sys.stdin and sys.stdin.isatty():
                hilo_consola = iniciar_consola(control)

            def _evaluar_abiertos(chats: list[dict], ahora_ts: float) -> list[tuple[dict, str]]:
                pend: list[tuple[dict, str]] = []
                for ch in chats:
                    titulo_c = str(ch.get("titulo") or ch.get("hiloId") or "chat")
                    ultimo_msg = str(ch.get("msg") or "").strip()
                    if ch.get("esPropio"):
                        if control.diag:
                            print(f"   [diag] Omitido '{titulo_c}': último mensaje tuyo ({ch.get('motivo')}) -> {ultimo_msg[:45]}")
                        continue
                    if not ultimo_msg or parece_mensaje_propio(ultimo_msg):
                        if control.diag:
                            print(f"   [diag] Omitido '{titulo_c}': coincide con texto propio -> {ultimo_msg[:45]}")
                        continue
                    if es_agradecimiento_corto(ultimo_msg):
                        if control.diag:
                            print(f"   [diag] Omitido '{titulo_c}': agradecimiento/emoji corto -> {ultimo_msg[:45]}")
                        continue
                    hilo_id = str(ch.get("hiloId") or "chat")
                    clave = hashlib.sha1(f"{hilo_id}|{normalizar(ultimo_msg)}".encode("utf-8")).hexdigest()[:16]
                    ultimo_chat_ts = ultimo_envio_por_chat.get(hilo_id, 0.0)
                    if clave in log["respondidos"]:
                        if control.diag:
                            print(f"   [diag] Omitido '{titulo_c}': ya respondido en el registro.")
                        continue
                    if (ahora_ts - ultimo_chat_ts) < float(CONFIG["cooldown_chat_seg"]):
                        if control.diag:
                            print(f"   [diag] Omitido '{titulo_c}': en enfriamiento por chat.")
                        continue
                    pend.append((ch, clave))
                return pend

            while not control.detener:
                ahora_ts = time.time()
                recientes = [ts for ts in log.get("timestamps_envios", []) if ahora_ts - ts < 3600]
                log["timestamps_envios"] = recientes
                control.respondidos_hora = len(recientes)
                actualizar_barra(page, control)

                if control.solicitar_rescan:
                    with control.lock:
                        control.solicitar_rescan = False
                    chats_revisados_barrido.clear()
                    barrido_anunciado = False
                    ultimo_aviso_lista = ""

                if control.pausado:
                    page.wait_for_timeout(400)
                    continue

                if len(recientes) >= int(CONFIG["max_por_hora"]):
                    print("   ⚠ Límite por hora alcanzado. Esperando para evitar bloqueos...")
                    page.wait_for_timeout(15000)
                    continue

                # 1) Revisar TODOS los popups o chats abiertos en pantalla
                chats_abiertos = escanear_chats_activos(page, solo_marketplace=solo_marketplace)
                if control.diag and chats_abiertos:
                    print(f"   [diag] Chats abiertos escaneados: {len(chats_abiertos)}")
                pendientes = _evaluar_abiertos(chats_abiertos, ahora_ts)

                # 2) Si ningún chat abierto tiene pregunta pendiente, abrir siguiente chat pendiente en la lista
                if not pendientes:
                    info_lista = abrir_siguiente_chat_no_leido(
                        page,
                        solo_marketplace=solo_marketplace,
                        revisar_atrasados=control.revisar_atrasados,
                        ya_revisados=chats_revisados_barrido,
                        max_dias=max_dias_atrasados,
                        permitir_scroll=not barrido_anunciado,
                    )
                    if info_lista.get("enInbox") and not info_lista.get("carpetaMp") and solo_marketplace:
                        if not aviso_sin_carpeta:
                            aviso_sin_carpeta = True
                            print("   ⚠ No veo la carpeta 'Marketplace' abierta todavía. Haz clic en 'Marketplace' en la lista de Messenger (o inicia con --todos).")
                    else:
                        aviso_sin_carpeta = False

                    if control.diag and info_lista.get("enInbox"):
                        resumen = f"carpetaMp={info_lista.get('carpetaMp')} total={info_lista.get('total')} noLeidos={info_lista.get('noLeidos')} atrasados={info_lista.get('atrasados')}"
                        if resumen != ultimo_aviso_lista:
                            ultimo_aviso_lista = resumen
                            print(f"   [diag] Lista lateral: {resumen}")

                    if info_lista.get("ok"):
                        row_key = str(info_lista.get("key") or "")
                        tipo_abierto = str(info_lista.get("tipo") or "")
                        nombre_ab = str(info_lista.get("nombre") or "chat")
                        if row_key:
                            chats_revisados_barrido.add(row_key)
                        if tipo_abierto == "atrasado":
                            print(f"   🕰 Revisando chat ya leído '{nombre_ab}'...")
                        elif tipo_abierto == "no_leido":
                            print(f"   📩 Abriendo chat no leído '{nombre_ab}'...")
                        page.wait_for_timeout(1200)
                        chats_abiertos = escanear_chats_activos(page, solo_marketplace=solo_marketplace)
                        pendientes = _evaluar_abiertos(chats_abiertos, time.time())
                        if not pendientes and control.diag:
                            print(f"   [diag] '{nombre_ab}' no requiere respuesta (ya respondido o sin pregunta).")
                    elif control.revisar_atrasados and not barrido_anunciado and len(chats_revisados_barrido) > 0:
                        barrido_anunciado = True
                        print("\\n   ✅ Barrido inicial completado. Sigo vigilando chats nuevos y los que aparezcan sin responder...")

                for ch, clave in pendientes:
                    if control.detener or control.pausado:
                        break
                    ahora_ts = time.time()
                    recientes = [ts for ts in log.get("timestamps_envios", []) if ahora_ts - ts < 3600]
                    if len(recientes) >= int(CONFIG["max_por_hora"]):
                        break

                    hilo_id = str(ch.get("hiloId") or "chat")
                    titulo_chat = str(ch.get("titulo") or "")
                    subtitulo = str(ch.get("subtitulo") or "")
                    ultimo_msg = str(ch.get("msg") or "")
                    contexto_busqueda = f"{titulo_chat} {subtitulo}".strip()

                    regla, respuesta, matched_item = construir_respuesta(ultimo_msg, contexto_busqueda)
                    if not respuesta:
                        print(f"\\n⏭ Omitido por aprendizaje en '{titulo_chat or hilo_id}': {ultimo_msg[:80]}")
                        log["respondidos"][clave] = {
                            "hilo": hilo_id,
                            "titulo": titulo_chat,
                            "producto": subtitulo,
                            "pregunta": ultimo_msg[:180],
                            "regla": regla,
                            "respuesta": "",
                            "fecha": datetime.now().isoformat(timespec="seconds"),
                        }
                        guardar_log(log)
                        continue
                    espera = random.uniform(float(CONFIG["pausa_min"]), float(CONFIG["pausa_max"]))
                    print(f"\\n💬 Mensaje en '{titulo_chat or hilo_id}': {ultimo_msg[:90]}")
                    if subtitulo:
                        print(f"   🏷 Publicación: {subtitulo[:90]}")
                    if matched_item:
                        print(f"   🔎 Coincidencia catálogo: {matched_item}")
                    print(f"   🎯 Regla: {regla} | Esperando {espera:.1f}s antes de responder...")

                    fin_esp = time.monotonic() + espera
                    while time.monotonic() < fin_esp and not control.detener and not control.pausado:
                        page.wait_for_timeout(300)

                    if control.detener or control.pausado:
                        break

                    if dry_run:
                        print("   🧪 [SIMULACIÓN] Respondería:\\n      " + respuesta.replace("\\n", "\\n      "))
                        enviado = True
                    else:
                        enviado = enviar_mensaje_fb(page, respuesta, hilo_id=hilo_id, solo_marketplace=solo_marketplace)

                    if enviado:
                        log["respondidos"][clave] = {
                            "hilo": hilo_id,
                            "titulo": titulo_chat,
                            "producto": subtitulo,
                            "pregunta": ultimo_msg[:180],
                            "regla": regla,
                            "respuesta": respuesta[:400],
                            "fecha": datetime.now().isoformat(timespec="seconds"),
                        }
                        if not dry_run:
                            log["timestamps_envios"].append(time.time())
                        guardar_log(log)
                        ultimo_envio_por_chat[hilo_id] = time.time()
                        control.respondidos_sesion += 1
                        control.respondidos_hora = len(log["timestamps_envios"])
                        actualizar_barra(page, control)
                        print("   ✅ Respuesta registrada." if dry_run else "   ✅ Respuesta enviada.")

                fin_int = time.monotonic() + float(CONFIG["intervalo_seg"])
                while time.monotonic() < fin_int and not control.detener:
                    page.wait_for_timeout(400)
        except KeyboardInterrupt:
            print("\\n⏹ Bot detenido por el usuario.")
        finally:
            control.detener = True
            if hilo_consola is not None:
                hilo_consola.join(timeout=0.5)
            try:
                if browser_cdp is not None:
                    browser_cdp.close()
                elif ctx is not None:
                    ctx.close()
            except Exception:
                pass


if __name__ == "__main__":
    main()
`;

  return { filename, pythonCode };
}
