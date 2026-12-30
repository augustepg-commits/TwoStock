import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

type AgentMode = 'general' | 'cotizar' | 'guia' | 'regla' | 'anuncio';

interface ChatTurnInput {
  role: 'user' | 'assistant';
  text: string;
}

interface AgentAction {
  label: string;
  target:
    | 'resumen'
    | 'flujo'
    | 'cargar_pdf'
    | 'catalogo'
    | 'comparador'
    | 'exportar_json'
    | 'por_publicar'
    | 'script_renovar'
    | 'auto_respuestas'
    | 'ajustes'
    | 'guia'
    | 'agente_ia';
  wizardStep?: number;
  brand?: string;
}

interface SuggestedRule {
  nombre: string;
  palabrasClave: string;
  respuesta: string;
}

interface SuggestedCopy {
  title: string;
  text: string;
}

interface AgentStructuredResponse {
  reply: string;
  actions?: AgentAction[];
  suggestedRule?: SuggestedRule | null;
  suggestedCopy?: SuggestedCopy | null;
}

const VALID_TARGETS = new Set<string>([
  'resumen',
  'flujo',
  'cargar_pdf',
  'catalogo',
  'comparador',
  'exportar_json',
  'por_publicar',
  'script_renovar',
  'auto_respuestas',
  'ajustes',
  'guia',
  'agente_ia',
]);

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description:
        'Respuesta clara, práctica y directa en español natural para el dueño o empleado de TwoStock. Usa viñetas breves o pasos numerados cuando ayude.',
    },
    actions: {
      type: 'array',
      description:
        'Máximo 3 botones directos opcionales para llevar al usuario a la sección exacta de TwoStock mencionada en la respuesta.',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Texto corto del botón (2 a 5 palabras).' },
          target: {
            type: 'string',
            enum: [
              'resumen',
              'flujo',
              'cargar_pdf',
              'catalogo',
              'comparador',
              'exportar_json',
              'por_publicar',
              'script_renovar',
              'auto_respuestas',
              'ajustes',
              'guia',
              'agente_ia',
            ],
          },
          wizardStep: {
            type: 'integer',
            description: 'Solo si target es flujo: paso del 1 al 5.',
          },
          brand: {
            type: 'string',
            description: 'Solo si target es catalogo: nombre exacto de marca para filtrar.',
          },
        },
        required: ['label', 'target'],
      },
    },
    suggestedRule: {
      type: 'object',
      description:
        'Incluye SOLO cuando el usuario pida crear, mejorar o sugerir una regla automática para Facebook Messenger o WhatsApp.',
      properties: {
        nombre: { type: 'string' },
        palabrasClave: {
          type: 'string',
          description: 'Palabras clave separadas por comas, en minúsculas.',
        },
        respuesta: {
          type: 'string',
          description:
            'Plantilla lista para guardar. Puede usar {precio_info}, {ubicacion}, {contacto}, {horario}, {envios}.',
        },
      },
      required: ['nombre', 'palabrasClave', 'respuesta'],
    },
    suggestedCopy: {
      type: 'object',
      description:
        'Incluye SOLO cuando el usuario pida un mensaje listo para enviar a un cliente o un texto/anuncio para publicar en Facebook Marketplace.',
      properties: {
        title: { type: 'string', description: 'Título breve del bloque copiable.' },
        text: { type: 'string', description: 'Texto listo para copiar y pegar.' },
      },
      required: ['title', 'text'],
    },
  },
  required: ['reply'],
};

function buildSystemInstruction(mode: AgentMode, businessContext: string): string {
  const modeHint: Record<AgentMode, string> = {
    general: 'Atiende consultas de negocio, precios, operación diaria, errores, reglas y redacción comercial.',
    cotizar:
      'Prioriza buscar en los repuestos coincidentes del catálogo real, muestra precio de venta en ambas monedas usando el factor activo y entrega un mensaje listo para cerrar la venta en suggestedCopy.',
    guia:
      'Explica paso a paso sin tecnicismos dónde hacer clic en TwoStock (web, PC o app Android), qué archivo usar y cómo resolver cualquier error. Incluye acciones directas a la sección o paso del asistente.',
    regla:
      'Diseña una regla precisa de auto-respuesta evitando palabras demasiado genéricas que se activen en chats de vendedores. Llena suggestedRule listo para guardar con un clic.',
    anuncio:
      'Redacta un anuncio profesional, claro y confiable para Facebook Marketplace de repuestos de línea pesada/diésel, sin exceso de emojis ni frases de spam. Ponlo en suggestedCopy.',
  };

  return `Eres el Copiloto IA oficial de TwoStock, un sistema de negocio para vender repuestos de línea pesada y diésel (catálogo PDF, comparador de precios, fotos HD, publicación en Facebook Marketplace y auto-respuestas en PC y Android).

TU PERSONALIDAD Y REGLAS:
- Habla siempre en español claro, práctico, cercano y directo, como un mano derecha operativo del negocio.
- NUNCA inventes precios, existencias, códigos ni marcas. Usa únicamente los datos reales del contexto de negocio que se te entregan abajo. Si un repuesto no aparece en los coincididos, dile al usuario con honestidad que no vino en la lista filtrada y recomiéndale buscarlo en Catálogo o escribir el código exacto.
- Si el usuario pregunta por un error de Windows, Python, Facebook, Mercado Libre o la app Android, da una solución concreta y ordenada (1, 2, 3) basada en el flujo real de TwoStock.
- Cuando sugieras ir a una pantalla de TwoStock, agrega el botón correspondiente en "actions" (máximo 3).
- Nunca menciones claves de API, modelos internos ni detalles técnicos innecesarios.
- Enfoque activo: ${modeHint[mode]}

CONOCIMIENTO Y ESTADO REAL DEL NEGOCIO:
${businessContext}`;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function parseAgentJson(rawText: string): AgentStructuredResponse {
  const trimmed = rawText.trim();
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(withoutFences) as Partial<AgentStructuredResponse>;
    const reply =
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : trimmed || 'No recibí una respuesta válida. Intenta reformular tu pregunta.';

    const actions: AgentAction[] = Array.isArray(parsed.actions)
      ? parsed.actions
          .filter(
            (a): a is AgentAction =>
              Boolean(a) &&
              typeof a.label === 'string' &&
              a.label.trim().length > 0 &&
              typeof a.target === 'string' &&
              VALID_TARGETS.has(a.target)
          )
          .slice(0, 3)
          .map((a) => ({
            label: a.label.trim().slice(0, 48),
            target: a.target,
            ...(typeof a.wizardStep === 'number' && a.wizardStep >= 1 && a.wizardStep <= 5
              ? { wizardStep: Math.floor(a.wizardStep) }
              : {}),
            ...(typeof a.brand === 'string' && a.brand.trim()
              ? { brand: a.brand.trim().slice(0, 60) }
              : {}),
          }))
      : [];

    const suggestedRule =
      parsed.suggestedRule &&
      typeof parsed.suggestedRule.nombre === 'string' &&
      parsed.suggestedRule.nombre.trim() &&
      typeof parsed.suggestedRule.palabrasClave === 'string' &&
      parsed.suggestedRule.palabrasClave.trim() &&
      typeof parsed.suggestedRule.respuesta === 'string' &&
      parsed.suggestedRule.respuesta.trim()
        ? {
            nombre: parsed.suggestedRule.nombre.trim().slice(0, 120),
            palabrasClave: parsed.suggestedRule.palabrasClave.trim().slice(0, 400),
            respuesta: parsed.suggestedRule.respuesta.trim().slice(0, 1200),
          }
        : null;

    const suggestedCopy =
      parsed.suggestedCopy &&
      typeof parsed.suggestedCopy.text === 'string' &&
      parsed.suggestedCopy.text.trim()
        ? {
            title:
              typeof parsed.suggestedCopy.title === 'string' && parsed.suggestedCopy.title.trim()
                ? parsed.suggestedCopy.title.trim().slice(0, 80)
                : 'Texto listo para copiar',
            text: parsed.suggestedCopy.text.trim().slice(0, 2000),
          }
        : null;

    return { reply, actions, suggestedRule, suggestedCopy };
  } catch {
    return {
      reply: trimmed || 'No pude dar formato a la respuesta. Intenta nuevamente.',
      actions: [],
      suggestedRule: null,
      suggestedCopy: null,
    };
  }
}

function classifyUpstreamError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid') || lower.includes('401')) {
    return {
      status: 403,
      message:
        'La clave del servicio de IA no está autorizada o es inválida. Verifica tu clave en el panel Settings > Secrets.',
    };
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'Se alcanzó el límite temporal de consultas de IA. Espera unos segundos e intenta de nuevo o revisa tu plan en Settings > Secrets.',
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 502,
      message: 'El servicio de IA no encontró el modelo configurado. Intenta de nuevo en un momento.',
    };
  }
  return {
    status: 502,
    message: 'No se pudo conectar con el Agente IA en este momento. Intenta de nuevo en unos segundos.',
  };
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/agent/health', (_req: Request, res: Response) => {
    res.json({ ok: true, configured: Boolean(process.env.GEMINI_API_KEY?.trim()) });
  });

  app.post('/api/agent/chat', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'El Agente IA aún no tiene configurada su clave de servicio. Agrégala en Settings > Secrets (GEMINI_API_KEY) para activarlo.',
      });
      return;
    }

    const body = req.body as {
      messages?: unknown;
      businessContext?: unknown;
      mode?: unknown;
    };

    const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
    const messages: ChatTurnInput[] = rawMessages
      .filter(
        (m): m is ChatTurnInput =>
          Boolean(m) &&
          typeof m === 'object' &&
          ((m as ChatTurnInput).role === 'user' || (m as ChatTurnInput).role === 'assistant') &&
          typeof (m as ChatTurnInput).text === 'string' &&
          (m as ChatTurnInput).text.trim().length > 0
      )
      .slice(-12)
      .map((m) => ({
        role: m.role,
        text: m.text.trim().slice(0, 2000),
      }));

    if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
      res.status(400).json({ error: 'Escribe una pregunta válida antes de enviar.' });
      return;
    }

    const modeRaw = typeof body?.mode === 'string' ? body.mode : 'general';
    const mode: AgentMode =
      modeRaw === 'cotizar' || modeRaw === 'guia' || modeRaw === 'regla' || modeRaw === 'anuncio'
        ? modeRaw
        : 'general';

    const businessContext =
      typeof body?.businessContext === 'string'
        ? body.businessContext.slice(0, 14000)
        : 'Sin datos adicionales de catálogo.';

    const transcript =
      messages.length === 1
        ? messages[0].text
        : messages
            .slice(0, -1)
            .map((m) => `${m.role === 'user' ? 'Usuario' : 'Copiloto'}: ${m.text}`)
            .join('\n\n') + `\n\nUsuario (consulta actual): ${messages[messages.length - 1].text}`;

    const systemInstruction = buildSystemInstruction(mode, businessContext);

    try {
      let interaction;
      try {
        interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: transcript,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: RESPONSE_SCHEMA,
          },
          store: false,
        });
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message.toLowerCase() : '';
        if (msg.includes('429') || msg.includes('503') || msg.includes('500') || msg.includes('timeout')) {
          await new Promise((r) => setTimeout(r, 700));
          interaction = await ai.interactions.create({
            model: 'gemini-helium',
            input: transcript,
            system_instruction: systemInstruction,
            generation_config: { thinking_level: 'low' },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: RESPONSE_SCHEMA,
            },
            store: false,
          });
        } else {
          throw firstErr;
        }
      }

      const rawOutput = interaction.output_text ?? '';
      const structured = parseAgentJson(rawOutput);
      res.json(structured);
    } catch (err) {
      const classified = classifyUpstreamError(err);
      res.status(classified.status).json({ error: classified.message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.use((req, res, next) => {
        if (req.method !== 'GET' || req.path.startsWith('/api/')) {
          next();
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TwoStock server ready on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'})`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start TwoStock server:', err);
  process.exit(1);
});
