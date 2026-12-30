import React, { useMemo, useRef, useState } from 'react';
import {
  Ban,
  Brain,
  CheckCircle2,
  FileUp,
  RotateCcw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import type { CatalogItem } from '../types/catalog';
import {
  evaluateAutoReplyPreview,
  type AutoReplyConfig,
  type TrainingExample,
} from '../utils/autoReplyScript';

interface TrainingPanelProps {
  config: AutoReplyConfig;
  items: CatalogItem[];
  factor: number;
  onUpdateExamples: (next: TrainingExample[]) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

interface PendingLogEntry {
  id: string;
  pregunta: string;
  respuestaDada: string;
  reglaNombre: string;
  titulo?: string;
  fecha?: string;
}

export const TrainingPanel: React.FC<TrainingPanelProps> = ({
  config,
  items,
  factor,
  onUpdateExamples,
  onNotify,
}) => {
  const examples = useMemo(() => config.entrenamiento || [], [config.entrenamiento]);
  const [question, setQuestion] = useState('¿Aceptan pago por Zelle o trueque?');
  const [ratingDraft, setRatingDraft] = useState<'none' | 'negativa'>('none');
  const [idealReply, setIdealReply] = useState('');
  const [ignoreThis, setIgnoreThis] = useState(false);
  const [note, setNote] = useState('');
  const [filter, setFilter] = useState<'todas' | 'positiva' | 'negativa' | 'aprendidas'>('todas');
  const [pendingQueue, setPendingQueue] = useState<PendingLogEntry[]>([]);
  const [queueCorrectionId, setQueueCorrectionId] = useState<string | null>(null);
  const [queueIdeal, setQueueIdeal] = useState('');
  const [queueIgnore, setQueueIgnore] = useState(false);
  const [queueNote, setQueueNote] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(
    () => evaluateAutoReplyPreview(question, config, items, factor),
    [question, config, items, factor]
  );

  const stats = useMemo(() => {
    const pos = examples.filter((e) => e.calificacion === 'positiva').length;
    const neg = examples.filter((e) => e.calificacion === 'negativa').length;
    const corrections = examples.filter(
      (e) => e.calificacion === 'negativa' && !e.omitirPregunta && Boolean(e.respuestaIdeal?.trim())
    ).length;
    const ignored = examples.filter(
      (e) => e.calificacion === 'negativa' && Boolean(e.omitirPregunta)
    ).length;
    const total = pos + neg;
    const pct = total > 0 ? Math.round((pos / total) * 100) : 0;
    return { pos, neg, corrections, ignored, total, pct };
  }, [examples]);

  const rulePerformance = useMemo(() => {
    const byRule = new Map<string, { pos: number; neg: number }>();
    for (const r of config.reglas) {
      byRule.set(r.nombre, { pos: 0, neg: 0 });
    }
    for (const ex of examples) {
      const cur = byRule.get(ex.reglaNombre) || { pos: 0, neg: 0 };
      if (ex.calificacion === 'positiva') cur.pos += 1;
      else cur.neg += 1;
      byRule.set(ex.reglaNombre, cur);
    }
    return Array.from(byRule.entries())
      .map(([name, val]) => {
        const total = val.pos + val.neg;
        return { name, pos: val.pos, neg: val.neg, total, pct: total > 0 ? Math.round((val.pos / total) * 100) : null };
      })
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }, [config.reglas, examples]);

  const filteredExamples = useMemo(() => {
    return examples.filter((ex) => {
      if (filter === 'positiva') return ex.calificacion === 'positiva';
      if (filter === 'negativa') return ex.calificacion === 'negativa';
      if (filter === 'aprendidas') {
        return ex.calificacion === 'negativa' && (ex.omitirPregunta || Boolean(ex.respuestaIdeal?.trim()));
      }
      return true;
    });
  }, [examples, filter]);

  const savePositive = (pregunta: string, respuestaDada: string, reglaNombre: string) => {
    const entry: TrainingExample = {
      id: `trn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      pregunta: pregunta.trim(),
      respuestaDada: respuestaDada.trim(),
      reglaNombre: reglaNombre || 'Regla',
      calificacion: 'positiva',
      fecha: new Date().toISOString(),
    };
    onUpdateExamples([entry, ...examples]);
    onNotify('Respuesta marcada como positiva (+1)', 'success');
  };

  const saveNegative = (
    pregunta: string,
    respuestaDada: string,
    reglaNombre: string,
    ideal: string,
    omitir: boolean,
    notaTxt: string
  ) => {
    if (!omitir && !ideal.trim()) {
      onNotify('Escribe cómo debería responder o marca "No responder este tipo de mensajes".', 'warning');
      return false;
    }
    const entry: TrainingExample = {
      id: `trn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      pregunta: pregunta.trim(),
      respuestaDada: respuestaDada.trim(),
      reglaNombre: reglaNombre || 'Regla',
      calificacion: 'negativa',
      respuestaIdeal: omitir ? '' : ideal.trim(),
      omitirPregunta: omitir,
      nota: notaTxt.trim() || undefined,
      fecha: new Date().toISOString(),
    };
    onUpdateExamples([entry, ...examples]);
    onNotify(
      omitir
        ? 'Aprendido: el bot omitirá preguntas parecidas.'
        : 'Aprendido: el bot priorizará tu respuesta corregida.',
      'success'
    );
    return true;
  };

  const handleImportLog = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        respondidos?: Record<string, { pregunta?: string; respuesta?: string; regla?: string; titulo?: string; fecha?: string }>;
      };
      const rawMap = parsed.respondidos;
      if (!rawMap || typeof rawMap !== 'object') {
        onNotify('Este archivo no parece ser un respuestas_fb_log.json válido.', 'warning');
        return;
      }
      const existingQuestions = new Set(examples.map((e) => e.pregunta.trim().toLowerCase()));
      const seen = new Set<string>();
      const queue: PendingLogEntry[] = [];
      for (const [key, item] of Object.entries(rawMap)) {
        const q = (item?.pregunta || '').trim();
        if (!q) continue;
        const low = q.toLowerCase();
        if (existingQuestions.has(low) || seen.has(low)) continue;
        seen.add(low);
        queue.push({
          id: key,
          pregunta: q,
          respuestaDada: (item?.respuesta || '').trim(),
          reglaNombre: (item?.regla || 'Respaldo').trim(),
          titulo: item?.titulo,
          fecha: item?.fecha,
        });
      }
      queue.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
      setPendingQueue(queue.slice(0, 40));
      if (queue.length === 0) {
        onNotify('No hay preguntas nuevas por calificar en ese registro.', 'info');
      } else {
        onNotify(`Cargadas ${Math.min(queue.length, 40)} respuestas reales para calificar.`, 'success');
      }
    } catch {
      onNotify('No se pudo leer el archivo JSON.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Intro banner */}
      <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Brain className="w-5 h-5 text-[#33C6F4]" />
            <h2 className="text-[16px] font-semibold text-[#F4F6F9]">
              Entrenamiento por puntuación (aprendizaje local)
            </h2>
          </div>
          <p className="text-[12.5px] text-[#9BA5B5] max-w-2xl leading-relaxed">
            Califica las respuestas como <strong className="text-emerald-400">Positivas</strong> o <strong className="text-rose-400">Negativas</strong>. Cuando corriges una negativa o la marcas para omitir, el bot de <strong className="text-[#F4F6F9]">PC (v1.7)</strong> y la <strong className="text-[#F4F6F9]">app Android</strong> aprenden al instante y aplican tu criterio en preguntas parecidas — sin pagar APIs externas.
          </p>
        </div>
        <div className="shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              void handleImportLog(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
          >
            <FileUp className="w-4 h-4 stroke-[2.2]" />
            <span>Importar respuestas_fb_log.json</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-4">
          <div className="text-[11.5px] text-[#8E97A6]">Respuestas calificadas</div>
          <div className="font-display text-[24px] font-bold text-[#F4F6F9] tabular-nums mt-1">
            {stats.total}
          </div>
          <div className="text-[11px] text-[#7D8798]">
            {stats.pos} positivas · {stats.neg} negativas
          </div>
        </div>
        <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-4">
          <div className="text-[11.5px] text-[#8E97A6]">Porcentaje de acierto</div>
          <div className="font-display text-[24px] font-bold text-emerald-400 tabular-nums mt-1">
            {stats.total > 0 ? `${stats.pct}%` : '—'}
          </div>
          <div className="text-[11px] text-[#7D8798]">Basado en tus calificaciones</div>
        </div>
        <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-4">
          <div className="text-[11.5px] text-[#8E97A6]">Correcciones aprendidas</div>
          <div className="font-display text-[24px] font-bold text-[#33C6F4] tabular-nums mt-1">
            {stats.corrections}
          </div>
          <div className="text-[11px] text-[#7D8798]">Prioridad sobre reglas generales</div>
        </div>
        <div className="bg-[#16181D] border border-[#282C35] rounded-xl p-4">
          <div className="text-[11.5px] text-[#8E97A6]">Preguntas a omitir</div>
          <div className="font-display text-[24px] font-bold text-amber-300 tabular-nums mt-1">
            {stats.ignored}
          </div>
          <div className="text-[11px] text-[#7D8798]">El bot guarda silencio</div>
        </div>
      </div>

      {/* Queue imported from respuestas_fb_log.json */}
      {pendingQueue.length > 0 && (
        <section className="bg-[#16181D] border border-[#33C6F4]/40 rounded-xl p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-semibold text-[#F4F6F9]">
                Respuestas reales pendientes por calificar ({pendingQueue.length})
              </h3>
              <p className="text-[12px] text-[#9BA5B5]">
                Importadas desde tu registro del bot de PC.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPendingQueue([])}
              className="text-[12px] text-[#9BA5B5] hover:text-[#F4F6F9]"
            >
              Cerrar cola
            </button>
          </div>

          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
            {pendingQueue.map((item) => {
              const fallbackEval = item.respuestaDada
                ? null
                : evaluateAutoReplyPreview(item.pregunta, config, items, factor);
              const shownReply = item.respuestaDada || fallbackEval?.reply || '(sin respuesta)';
              const isEditing = queueCorrectionId === item.id;

              return (
                <div
                  key={item.id}
                  className="bg-[#111215] border border-[#282C35] rounded-xl p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7D8798]">
                    <span>{item.titulo || 'Chat de Marketplace'}</span>
                    <span>Regla: {item.reglaNombre}</span>
                  </div>
                  <p className="text-[13px] font-medium text-[#F4F6F9]">
                    Cliente: &ldquo;{item.pregunta}&rdquo;
                  </p>
                  <p className="text-[12px] text-[#9BA5B5] bg-[#16181D] rounded-lg px-3 py-2 whitespace-pre-line">
                    Bot: {shownReply}
                  </p>

                  {!isEditing ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          savePositive(item.pregunta, shownReply, item.reglaNombre);
                          setPendingQueue((prev) => prev.filter((p) => p.id !== item.id));
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        <span>Positiva</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setQueueCorrectionId(item.id);
                          setQueueIdeal('');
                          setQueueIgnore(false);
                          setQueueNote('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/35 hover:bg-rose-500/25"
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                        <span>Negativa / Corregir</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2 pt-1 border-t border-[#232730]">
                      <label className="inline-flex items-center gap-2 text-[12px] text-[#D2D7E0] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={queueIgnore}
                          onChange={(e) => setQueueIgnore(e.target.checked)}
                          className="rounded accent-[#33C6F4]"
                        />
                        <span>No responder nunca este tipo de mensajes</span>
                      </label>
                      {!queueIgnore && (
                        <textarea
                          rows={2}
                          value={queueIdeal}
                          onChange={(e) => setQueueIdeal(e.target.value)}
                          placeholder="Escribe la respuesta correcta que debería dar el bot..."
                          className="w-full px-3 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
                        />
                      )}
                      <input
                        value={queueNote}
                        onChange={(e) => setQueueNote(e.target.value)}
                        placeholder="Nota opcional (ej. No prometer envío gratis)"
                        className="w-full px-3 py-1.5 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12px] text-[#D2D7E0] focus:outline-none focus:border-[#33C6F4]"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const ok = saveNegative(
                              item.pregunta,
                              shownReply,
                              item.reglaNombre,
                              queueIdeal,
                              queueIgnore,
                              queueNote
                            );
                            if (ok) {
                              setQueueCorrectionId(null);
                              setPendingQueue((prev) => prev.filter((p) => p.id !== item.id));
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-lg text-[12px] font-semibold text-[#0B0D11] brand-gradient-bg"
                        >
                          Guardar aprendizaje
                        </button>
                        <button
                          type="button"
                          onClick={() => setQueueCorrectionId(null)}
                          className="px-3 py-1.5 rounded-lg text-[12px] text-[#9BA5B5] bg-[#1B1E24] border border-[#2C313C]"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Quick test & grade box */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#33C6F4]" />
          <h3 className="text-[15px] font-semibold text-[#F4F6F9]">
            Probar y entrenar una pregunta ahora
          </h3>
        </div>

        <input
          value={question}
          onChange={(e) => {
            setQuestion(e.target.value);
            setRatingDraft('none');
          }}
          placeholder="Escribe una pregunta típica de comprador..."
          className="w-full px-3.5 py-2.5 rounded-lg bg-[#111215] border border-[#2C313C] text-[13px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
        />

        {question.trim() && (
          <div className="bg-[#111215] border border-[#282C35] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
              <span className="font-semibold text-[#33C6F4]">
                Respuesta actual · {preview.ruleName}
              </span>
              {preview.matchedItem && (
                <span className="text-emerald-400">Catálogo: {preview.matchedItem}</span>
              )}
            </div>
            <p className="text-[13px] text-[#F4F6F9] whitespace-pre-line leading-relaxed">
              {preview.reply || 'El bot omitiría este mensaje (no enviaría respuesta).'}
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => savePositive(question, preview.reply || '(omitido)', preview.ruleName)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25"
              >
                <ThumbsUp className="w-4 h-4" />
                <span>Buena respuesta</span>
              </button>
              <button
                type="button"
                onClick={() => setRatingDraft((v) => (v === 'negativa' ? 'none' : 'negativa'))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/35 hover:bg-rose-500/25"
              >
                <ThumbsDown className="w-4 h-4" />
                <span>Mala / corregir</span>
              </button>
            </div>

            {ratingDraft === 'negativa' && (
              <div className="space-y-2.5 pt-3 border-t border-[#232730]">
                <label className="inline-flex items-center gap-2 text-[12.5px] text-[#D2D7E0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ignoreThis}
                    onChange={(e) => setIgnoreThis(e.target.checked)}
                    className="rounded accent-[#33C6F4]"
                  />
                  <span>No responder nunca preguntas parecidas a esta</span>
                </label>

                {!ignoreThis && (
                  <textarea
                    rows={3}
                    value={idealReply}
                    onChange={(e) => setIdealReply(e.target.value)}
                    placeholder="Escribe cómo debería responder el bot (puedes usar {contacto}, {ubicacion}, {horario}, {envios}, {precio_info})..."
                    className="w-full px-3 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12.5px] text-[#F4F6F9] focus:outline-none focus:border-[#33C6F4]"
                  />
                )}

                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Nota opcional de qué evitar o recordar..."
                  className="w-full px-3 py-2 rounded-lg bg-[#16181D] border border-[#2C313C] text-[12px] text-[#D2D7E0] focus:outline-none focus:border-[#33C6F4]"
                />

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const ok = saveNegative(
                        question,
                        preview.reply || '(omitido)',
                        preview.ruleName,
                        idealReply,
                        ignoreThis,
                        note
                      );
                      if (ok) {
                        setRatingDraft('none');
                        setIdealReply('');
                        setIgnoreThis(false);
                        setNote('');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12.5px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Guardar enseñanza</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRatingDraft('none')}
                    className="px-3.5 py-2 rounded-lg text-[12.5px] text-[#9BA5B5] bg-[#1B1E24] border border-[#2C313C]"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Rule performance */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-3.5">
        <h3 className="text-[15px] font-semibold text-[#F4F6F9]">
          Puntuación por regla
        </h3>
        <div className="space-y-2.5">
          {rulePerformance.map((rp) => (
            <div key={rp.name} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[12.5px]">
                <span className="text-[#E4E8EF] font-medium truncate">{rp.name}</span>
                <span className="text-[11.5px] text-[#9BA5B5] tabular-nums shrink-0">
                  <span className="text-emerald-400">{rp.pos}👍</span> ·{' '}
                  <span className="text-rose-400">{rp.neg}👎</span>
                  {rp.pct !== null ? ` · ${rp.pct}%` : ''}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#232730] overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    rp.pct === null ? 'bg-[#2C313C]' : rp.pct >= 75 ? 'bg-emerald-400' : rp.pct >= 45 ? 'bg-amber-400' : 'bg-rose-400'
                  }`}
                  style={{ width: `${rp.pct ?? 0}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* History */}
      <section className="bg-[#16181D] border border-[#282C35] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-semibold text-[#F4F6F9]">
            Memoria de entrenamiento ({filteredExamples.length})
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              ['todas', 'Todas'],
              ['aprendidas', 'Aprendidas'],
              ['positiva', 'Positivas'],
              ['negativa', 'Negativas'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium border transition-colors ${
                  filter === key
                    ? 'bg-[#232730] text-[#33C6F4] border-[#33C6F4]/50'
                    : 'bg-[#111215] text-[#8E97A6] border-[#282C35] hover:text-[#F4F6F9]'
                }`}
              >
                {label}
              </button>
            ))}
            {examples.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onUpdateExamples([]);
                  onNotify('Memoria de entrenamiento borrada.', 'info');
                }}
                className="ml-1 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-[#8E97A6] hover:text-rose-400"
                title="Vaciar memoria"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Vaciar</span>
              </button>
            )}
          </div>
        </div>

        {filteredExamples.length === 0 ? (
          <p className="text-[12.5px] text-[#7D8798] py-4 text-center">
            Todavía no hay ejemplos en esta categoría. Califica una respuesta arriba o importa tu <span className="font-mono">respuestas_fb_log.json</span>.
          </p>
        ) : (
          <div className="space-y-2.5">
            {filteredExamples.map((ex) => (
              <div
                key={ex.id}
                className="bg-[#111215] border border-[#282C35] rounded-xl p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold ${
                          ex.calificacion === 'positiva'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {ex.calificacion === 'positiva' ? (
                          <ThumbsUp className="w-3 h-3" />
                        ) : (
                          <ThumbsDown className="w-3 h-3" />
                        )}
                        {ex.calificacion === 'positiva' ? 'Positiva' : 'Negativa'}
                      </span>
                      <span className="text-[#7D8798]">{ex.reglaNombre}</span>
                    </div>
                    <p className="text-[13px] font-medium text-[#F4F6F9]">
                      &ldquo;{ex.pregunta}&rdquo;
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateExamples(examples.filter((item) => item.id !== ex.id))}
                    className="text-[#697386] hover:text-rose-400 p-1 shrink-0"
                    aria-label="Eliminar ejemplo"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {ex.omitirPregunta ? (
                  <div className="inline-flex items-center gap-1.5 text-[12px] text-amber-300">
                    <Ban className="w-3.5 h-3.5" />
                    <span>Aprendido: no responder mensajes similares</span>
                  </div>
                ) : ex.respuestaIdeal?.trim() ? (
                  <div className="text-[12px] text-[#33C6F4] bg-[#16181D] rounded-lg px-3 py-2 whitespace-pre-line">
                    <span className="font-semibold">Respuesta aprendida:</span> {ex.respuestaIdeal}
                  </div>
                ) : null}

                {ex.nota && (
                  <p className="text-[11.5px] text-[#9BA5B5]">Nota: {ex.nota}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
