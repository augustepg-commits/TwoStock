package com.twostock.respuestas

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.text.Normalizer
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.regex.Pattern

data class ReplyRule(
    val id: String,
    val nombre: String,
    val activa: Boolean,
    val claves: List<String>,
    val respuesta: String
)

data class CatalogEntry(
    val codigo: String,
    val marca: String,
    val item: String,
    val precioUsd: String,
    val precioBs: String,
    val existencia: Double
)

data class LearnedCorrection(
    val pregunta: String,
    val respuesta: String,
    val omitir: Boolean
)

data class AppConfig(
    val ubicacion: String,
    val contacto: String,
    val horario: String,
    val envios: String,
    val mensajeRespaldo: String,
    val pausaMinSeg: Int,
    val pausaMaxSeg: Int,
    val maxPorHora: Int,
    val cooldownChatSeg: Int,
    val omitirAgradecimientosCortos: Boolean,
    val appsEscuchadas: Set<String>,
    val reglas: List<ReplyRule>,
    val catalogo: List<CatalogEntry>,
    val aprendizaje: List<LearnedCorrection> = emptyList()
)

data class ReplyEvaluation(
    val ruleName: String,
    val reply: String,
    val skipped: Boolean,
    val matchedItem: String?
)

data class ActivityLogEntry(
    val sender: String,
    val incoming: String,
    val reply: String,
    val ruleName: String,
    val timeLabel: String,
    val skipped: Boolean
)

object ReplyStore {
    private const val PREFS_NAME = "twostock_reply_prefs"
    private const val KEY_ACTIVE = "service_active"
    private const val KEY_CONFIG_JSON = "config_json"
    private const val KEY_ACTIVITY_JSON = "activity_json"
    private const val KEY_TIMESTAMPS_JSON = "sent_timestamps_json"
    private const val KEY_SENDER_COOLDOWNS = "sender_cooldowns_json"
    private const val KEY_RECENT_HASHES = "recent_hashes_json"
    private const val KEY_LOCAL_TRAINING = "local_training_json"

    private const val DEFAULT_CONFIG_JSON = """
{
  "app": "TwoStock Respuestas Android",
  "version": 1,
  "negocio": {
    "ubicacion": "San Diego, Carabobo, Venezuela",
    "contacto": "WhatsApp: +58 412 443 1998",
    "horario": "Lunes a viernes de 8:00 a.m. a 5:00 p.m. · Sábados de 8:00 a.m. a 1:00 p.m.",
    "envios": "Entregas personales en San Diego y envíos nacionales por MRW, Zoom y Tealca (cobro a destino).",
    "mensajeRespaldo": "Gracias por escribirnos. En breve un asesor te atiende por aquí, o si prefieres atención más rápida escríbenos por {contacto}."
  },
  "seguridad": {
    "pausaMinSeg": 5,
    "pausaMaxSeg": 12,
    "maxPorHora": 30,
    "cooldownChatSeg": 120,
    "omitirAgradecimientosCortos": true,
    "appsEscuchadas": ["com.facebook.orca"]
  },
  "reglas": [
    {
      "id": "precio",
      "nombre": "¿Cuál es el precio?",
      "activa": true,
      "claves": ["precio", "cuanto", "cuánto", "vale", "costo", "sale", "salen", "dolar", "dólar", "bolivares", "bolívares", "bs", "$"],
      "respuesta": "{precio_info}\nSi deseas concretar o pedir presupuesto, escríbenos al {contacto}."
    },
    {
      "id": "ubicacion",
      "nombre": "¿Dónde están ubicados?",
      "activa": true,
      "claves": ["ubicacion", "ubicación", "ubicados", "donde", "dónde", "direccion", "dirección", "tienda", "zona", "ciudad", "quedan", "retiro", "retirar"],
      "respuesta": "Estamos ubicados en {ubicacion}.\nHorario: {horario}\nPara coordinar el retiro escríbenos al {contacto}."
    },
    {
      "id": "contacto",
      "nombre": "Información de contacto / WhatsApp",
      "activa": true,
      "claves": ["telefono", "teléfono", "whatsapp", "wasap", "wsp", "ws", "numero", "número", "contacto", "llamar", "correo", "cel"],
      "respuesta": "Puedes comunicarte directamente con nosotros por:\n{contacto}\nHorario de atención: {horario}."
    },
    {
      "id": "disponible",
      "nombre": "¿Sigue disponible?",
      "activa": true,
      "claves": ["disponible", "todavia", "todavía", "aun", "aún", "tienen", "hay", "stock", "sigue", "existencia"],
      "respuesta": "¡Sí, seguimos disponibles! {precio_info}\nEstamos en {ubicacion}. Para apartar o confirmar existencia exacta escríbenos al {contacto}."
    },
    {
      "id": "envios",
      "nombre": "Envíos y entregas",
      "activa": true,
      "claves": ["envio", "envío", "envios", "envíos", "delivery", "mrw", "zoom", "tealca", "despacho", "entregan", "entrega", "enviar"],
      "respuesta": "{envios}\nSi quieres cotizar el envío a tu ciudad, escríbenos al {contacto}."
    },
    {
      "id": "horario",
      "nombre": "Horario de atención",
      "activa": true,
      "claves": ["horario", "hora", "abren", "cierran", "sabado", "sábado", "domingo", "atienden", "abierto"],
      "respuesta": "Nuestro horario de atención es:\n{horario}\nEstamos en {ubicacion} ({contacto})."
    }
  ],
  "catalogo": []
}
"""

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun isServiceActive(ctx: Context): Boolean = prefs(ctx).getBoolean(KEY_ACTIVE, true)

    fun setServiceActive(ctx: Context, active: Boolean) {
        prefs(ctx).edit().putBoolean(KEY_ACTIVE, active).apply()
    }

    fun importConfigJson(ctx: Context, rawJson: String): Result<AppConfig> {
        return try {
            val parsed = parseConfig(rawJson)
            prefs(ctx).edit().putString(KEY_CONFIG_JSON, rawJson).apply()
            Result.success(parsed)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    fun loadConfig(ctx: Context): AppConfig {
        val raw = prefs(ctx).getString(KEY_CONFIG_JSON, null) ?: DEFAULT_CONFIG_JSON
        val parsed = try {
            parseConfig(raw)
        } catch (_: Exception) {
            parseConfig(DEFAULT_CONFIG_JSON)
        }
        return parsed.copy(aprendizaje = loadAllLearned(ctx, parsed.aprendizaje))
    }

    fun parseConfig(rawJson: String): AppConfig {
        val root = JSONObject(rawJson)
        val negocio = root.optJSONObject("negocio") ?: JSONObject()
        val seguridad = root.optJSONObject("seguridad") ?: JSONObject()

        val appsSet = mutableSetOf<String>()
        val appsArr = seguridad.optJSONArray("appsEscuchadas")
        if (appsArr != null) {
            for (i in 0 until appsArr.length()) {
                val pkg = appsArr.optString(i, "").trim()
                if (pkg.isNotEmpty()) appsSet.add(pkg)
            }
        }
        if (appsSet.isEmpty()) appsSet.add("com.facebook.orca")

        val rules = mutableListOf<ReplyRule>()
        val rulesArr = root.optJSONArray("reglas") ?: JSONArray()
        for (i in 0 until rulesArr.length()) {
            val obj = rulesArr.optJSONObject(i) ?: continue
            val clavesList = mutableListOf<String>()
            val clavesArr = obj.optJSONArray("claves")
            if (clavesArr != null) {
                for (j in 0 until clavesArr.length()) {
                    val kw = clavesArr.optString(j, "").trim()
                    if (kw.isNotEmpty()) clavesList.add(kw)
                }
            }
            val resp = obj.optString("respuesta", "").trim()
            if (resp.isEmpty()) continue
            rules.add(
                ReplyRule(
                    id = obj.optString("id", "regla_$i"),
                    nombre = obj.optString("nombre", "Regla ${i + 1}").trim(),
                    activa = obj.optBoolean("activa", true),
                    claves = clavesList,
                    respuesta = resp
                )
            )
        }

        val catalog = mutableListOf<CatalogEntry>()
        val catArr = root.optJSONArray("catalogo") ?: JSONArray()
        for (i in 0 until catArr.length()) {
            val obj = catArr.optJSONObject(i) ?: continue
            val itemName = obj.optString("item", "").trim()
            if (itemName.isEmpty()) continue
            catalog.add(
                CatalogEntry(
                    codigo = obj.optString("codigo", "").trim(),
                    marca = obj.optString("marca", "").trim(),
                    item = itemName,
                    precioUsd = obj.opt("precioUsd")?.toString() ?: "0",
                    precioBs = obj.opt("precioBs")?.toString() ?: "0",
                    existencia = obj.optDouble("existencia", 0.0)
                )
            )
        }

        val learned = mutableListOf<LearnedCorrection>()
        val entObj = root.optJSONObject("entrenamiento")
        if (entObj != null) {
            val omitArr = entObj.optJSONArray("omitir")
            if (omitArr != null) {
                for (i in 0 until omitArr.length()) {
                    val o = omitArr.optJSONObject(i) ?: continue
                    val q = o.optString("pregunta", "").trim()
                    if (q.isNotEmpty()) learned.add(LearnedCorrection(q, "", true))
                }
            }
            val corrArr = entObj.optJSONArray("correcciones")
            if (corrArr != null) {
                for (i in 0 until corrArr.length()) {
                    val o = corrArr.optJSONObject(i) ?: continue
                    val q = o.optString("pregunta", "").trim()
                    val r = o.optString("respuesta", "").trim()
                    if (q.isNotEmpty() && r.isNotEmpty()) learned.add(LearnedCorrection(q, r, false))
                }
            }
        }

        val pMin = seguridad.optInt("pausaMinSeg", 5).coerceAtLeast(1)
        val pMax = seguridad.optInt("pausaMaxSeg", 12).coerceAtLeast(pMin)

        return AppConfig(
            ubicacion = negocio.optString("ubicacion", "San Diego, Carabobo, Venezuela"),
            contacto = negocio.optString("contacto", "WhatsApp: +58 412 443 1998"),
            horario = negocio.optString("horario", "Lunes a viernes de 8:00 a.m. a 5:00 p.m."),
            envios = negocio.optString("envios", "Entregas personales y envíos nacionales."),
            mensajeRespaldo = negocio.optString(
                "mensajeRespaldo",
                "Gracias por escribirnos. En breve te respondemos o escríbenos por {contacto}."
            ),
            pausaMinSeg = pMin,
            pausaMaxSeg = pMax,
            maxPorHora = seguridad.optInt("maxPorHora", 30).coerceAtLeast(1),
            cooldownChatSeg = seguridad.optInt("cooldownChatSeg", 120).coerceAtLeast(15),
            omitirAgradecimientosCortos = seguridad.optBoolean("omitirAgradecimientosCortos", true),
            appsEscuchadas = appsSet,
            reglas = rules,
            catalogo = catalog,
            aprendizaje = learned
        )
    }

    fun saveLocalFeedback(ctx: Context, pregunta: String, respuestaIdeal: String, omitir: Boolean) {
        val raw = prefs(ctx).getString(KEY_LOCAL_TRAINING, "[]") ?: "[]"
        val arr = try { JSONArray(raw) } catch (_: Exception) { JSONArray() }
        val next = JSONArray()
        next.put(
            JSONObject()
                .put("pregunta", pregunta.trim())
                .put("respuesta", if (omitir) "" else respuestaIdeal.trim())
                .put("omitir", omitir)
        )
        for (i in 0 until minOf(arr.length(), 199)) {
            next.put(arr.get(i))
        }
        prefs(ctx).edit().putString(KEY_LOCAL_TRAINING, next.toString()).apply()
    }

    fun loadAllLearned(ctx: Context, imported: List<LearnedCorrection>): List<LearnedCorrection> {
        val localList = mutableListOf<LearnedCorrection>()
        val raw = prefs(ctx).getString(KEY_LOCAL_TRAINING, "[]") ?: "[]"
        val arr = try { JSONArray(raw) } catch (_: Exception) { JSONArray() }
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val q = o.optString("pregunta", "").trim()
            if (q.isEmpty()) continue
            localList.add(
                LearnedCorrection(
                    pregunta = q,
                    respuesta = o.optString("respuesta", "").trim(),
                    omitir = o.optBoolean("omitir", false)
                )
            )
        }
        return localList + imported
    }

    fun getRecentHourCount(ctx: Context): Int {
        val now = System.currentTimeMillis()
        val raw = prefs(ctx).getString(KEY_TIMESTAMPS_JSON, "[]") ?: "[]"
        val arr = try { JSONArray(raw) } catch (_: Exception) { JSONArray() }
        var count = 0
        for (i in 0 until arr.length()) {
            if (now - arr.optLong(i, 0L) < 3_600_000L) count++
        }
        return count
    }

    fun recordSentTimestamp(ctx: Context) {
        val now = System.currentTimeMillis()
        val raw = prefs(ctx).getString(KEY_TIMESTAMPS_JSON, "[]") ?: "[]"
        val arr = try { JSONArray(raw) } catch (_: Exception) { JSONArray() }
        val kept = JSONArray()
        for (i in 0 until arr.length()) {
            val ts = arr.optLong(i, 0L)
            if (now - ts < 3_600_000L) kept.put(ts)
        }
        kept.put(now)
        prefs(ctx).edit().putString(KEY_TIMESTAMPS_JSON, kept.toString()).apply()
    }

    fun isSenderInCooldown(ctx: Context, senderKey: String, cooldownSeg: Int): Boolean {
        val raw = prefs(ctx).getString(KEY_SENDER_COOLDOWNS, "{}") ?: "{}"
        val obj = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
        val lastTs = obj.optLong(senderKey, 0L)
        return (System.currentTimeMillis() - lastTs) < cooldownSeg * 1000L
    }

    fun markSenderCooldown(ctx: Context, senderKey: String) {
        val now = System.currentTimeMillis()
        val raw = prefs(ctx).getString(KEY_SENDER_COOLDOWNS, "{}") ?: "{}"
        val obj = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
        val cleaned = JSONObject()
        val keys = obj.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            val ts = obj.optLong(k, 0L)
            if (now - ts < 3_600_000L) cleaned.put(k, ts)
        }
        cleaned.put(senderKey, now)
        prefs(ctx).edit().putString(KEY_SENDER_COOLDOWNS, cleaned.toString()).apply()
    }

    fun wasRecentlyProcessed(ctx: Context, hashKey: String): Boolean {
        val now = System.currentTimeMillis()
        val raw = prefs(ctx).getString(KEY_RECENT_HASHES, "{}") ?: "{}"
        val obj = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
        val ts = obj.optLong(hashKey, 0L)
        return (now - ts) < 600_000L
    }

    fun markHashProcessed(ctx: Context, hashKey: String) {
        val now = System.currentTimeMillis()
        val raw = prefs(ctx).getString(KEY_RECENT_HASHES, "{}") ?: "{}"
        val obj = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
        val cleaned = JSONObject()
        val keys = obj.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            val ts = obj.optLong(k, 0L)
            if (now - ts < 1_800_000L) cleaned.put(k, ts)
        }
        cleaned.put(hashKey, now)
        prefs(ctx).edit().putString(KEY_RECENT_HASHES, cleaned.toString()).apply()
    }

    fun appendActivity(
        ctx: Context,
        sender: String,
        incoming: String,
        reply: String,
        ruleName: String,
        skipped: Boolean
    ) {
        val timeFmt = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date())
        val raw = prefs(ctx).getString(KEY_ACTIVITY_JSON, "[]") ?: "[]"
        val oldArr = try { JSONArray(raw) } catch (_: Exception) { JSONArray() }
        val nextArr = JSONArray()
        nextArr.put(
            JSONObject()
                .put("sender", sender)
                .put("incoming", incoming.take(160))
                .put("reply", reply.take(260))
                .put("ruleName", ruleName)
                .put("timeLabel", timeFmt)
                .put("skipped", skipped)
        )
        val limit = minOf(oldArr.length(), 29)
        for (i in 0 until limit) {
            nextArr.put(oldArr.get(i))
        }
        prefs(ctx).edit().putString(KEY_ACTIVITY_JSON, nextArr.toString()).apply()
    }

    fun loadActivity(ctx: Context): List<ActivityLogEntry> {
        val raw = prefs(ctx).getString(KEY_ACTIVITY_JSON, "[]") ?: "[]"
        val arr = try { JSONArray(raw) } catch (_: Exception) { return emptyList() }
        val list = mutableListOf<ActivityLogEntry>()
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            list.add(
                ActivityLogEntry(
                    sender = o.optString("sender", "Comprador"),
                    incoming = o.optString("incoming", ""),
                    reply = o.optString("reply", ""),
                    ruleName = o.optString("ruleName", ""),
                    timeLabel = o.optString("timeLabel", ""),
                    skipped = o.optBoolean("skipped", false)
                )
            )
        }
        return list
    }

    fun clearActivity(ctx: Context) {
        prefs(ctx).edit().putString(KEY_ACTIVITY_JSON, "[]").apply()
    }
}

object ReplyEngine {
    private val GENERIC_WORDS = setOf(
        "hola", "buen", "buena", "buenas", "tardes", "dias", "noches", "cual", "precio",
        "vale", "cuanto", "sale", "salen", "disponible", "tienen", "donde", "estan",
        "ubicados", "este", "esta", "esto", "para", "del", "con", "los", "las", "por",
        "favor", "gracias", "info", "informacion", "quiero", "necesito", "busco",
        "nuevo", "nueva", "nuevos", "original", "originales", "marca", "pieza",
        "piezas", "repuesto", "repuestos", "parte", "partes", "carro", "camion",
        "vehiculo", "auto", "envio", "envios", "entrega", "retiro", "tienda",
        "costo", "modelo", "codigo", "numero", "amigo", "hermano", "saludos",
        "disculpe", "sigue", "todavia", "tendra", "tendran", "hay", "como"
    )

    private val SHORT_ACKS = setOf(
        "ok", "okay", "oky", "vale", "listo", "dale", "bien", "bueno", "perfecto",
        "excelente", "genial", "chevere", "gracias", "muchas gracias", "mil gracias",
        "gracias amigo", "ok gracias", "vale gracias", "listo gracias", "dale gracias",
        "perfecto gracias", "de acuerdo", "entendido", "copiado", "anotado", "amen",
        "si gracias", "no gracias", "hasta luego", "adios", "chao", "feliz dia",
        "feliz tarde", "feliz noche", "bendiciones", "saludos", "jaja", "jajaja",
        "je", "jeje", "ah ok", "ok listo"
    )

    fun normalize(input: String): String {
        val decomposed = Normalizer.normalize(input, Normalizer.Form.NFKD)
        val noMarks = decomposed.replace(Regex("\\p{M}+"), "")
        return noMarks.replace(Regex("\\s+"), " ").trim().lowercase(Locale.ROOT)
    }

    fun isShortAck(rawText: String): Boolean {
        val norm = normalize(rawText)
        if (norm.isEmpty() || norm.contains("?") || rawText.contains("¿")) return false
        val cleaned = norm.replace(Regex("[^a-z0-9 ]"), " ").replace(Regex("\\s+"), " ").trim()
        if (cleaned.isEmpty()) return true // Emoji-only message
        return cleaned.length <= 28 && SHORT_ACKS.contains(cleaned)
    }

    private fun keywordMatches(normText: String, rawKeyword: String): Boolean {
        val kw = normalize(rawKeyword)
        if (kw.isEmpty()) return false
        val isShortWord = kw.length <= 7 && kw.matches(Regex("^[a-z0-9]+$"))
        return if (isShortWord) {
            val pat = "(?:^|[^a-z0-9])${Pattern.quote(kw)}(?:$|[^a-z0-9])"
            Regex(pat).containsMatchIn(normText)
        } else {
            normText.contains(kw)
        }
    }

    private fun findCatalogMatch(normText: String, catalog: List<CatalogEntry>): CatalogEntry? {
        if (catalog.isEmpty() || normText.isEmpty()) return null

        for (entry in catalog) {
            val codeNorm = normalize(entry.codigo)
            if (codeNorm.length >= 4) {
                val pat = "(?:^|[^a-z0-9])${Pattern.quote(codeNorm)}(?:$|[^a-z0-9])"
                if (Regex(pat).containsMatchIn(normText)) return entry
            }
        }

        val tokens = normText
            .replace(Regex("[^a-z0-9 ]"), " ")
            .split(" ")
            .filter { it.length >= 3 && !GENERIC_WORDS.contains(it) }
            .distinct()
        if (tokens.isEmpty()) return null

        var best: CatalogEntry? = null
        var bestScore = 0
        for (entry in catalog) {
            val hay = normalize("${entry.marca} ${entry.item}")
            val hayWords = hay.replace(Regex("[^a-z0-9 ]"), " ").split(" ").toSet()
            var score = 0
            var hits = 0
            var maxLen = 0
            for (tk in tokens) {
                if (hayWords.contains(tk) || (tk.length >= 5 && hay.contains(tk))) {
                    hits++
                    if (tk.length > maxLen) maxLen = tk.length
                    score += when {
                        tk.length >= 6 -> 3
                        tk.length >= 4 -> 2
                        else -> 1
                    }
                }
            }
            if ((hits >= 2 || (hits == 1 && maxLen >= 5)) && score >= 2 && score > bestScore) {
                bestScore = score
                best = entry
            }
        }
        return best
    }

    private val SIM_STOP_WORDS = setOf(
        "hola", "buen", "buena", "buenas", "tardes", "dias", "noches", "este", "esta", "esto",
        "para", "del", "con", "los", "las", "por", "favor", "una", "uno", "que", "como", "cuando",
        "amigo", "hermano", "saludos", "disculpe", "disculpa", "me", "te", "se", "le", "nos", "mi",
        "tu", "su", "el", "la", "un", "de", "en", "al", "es", "son", "muy", "mas", "hay", "sin"
    )

    private fun questionSimilarity(a: String, b: String): Double {
        val na = normalize(a)
        val nb = normalize(b)
        if (na.isEmpty() || nb.isEmpty()) return 0.0
        if (na == nb) return 1.0
        val ta = na.replace(Regex("[^a-z0-9 ]"), " ").split(" ")
            .filter { it.length >= 3 && !SIM_STOP_WORDS.contains(it) }.distinct()
        val tb = nb.replace(Regex("[^a-z0-9 ]"), " ").split(" ")
            .filter { it.length >= 3 && !SIM_STOP_WORDS.contains(it) }.toSet()
        if (ta.isEmpty() || tb.isEmpty()) return 0.0
        val common = ta.filter { tb.contains(it) }
        if (common.isEmpty()) return 0.0
        val minLen = minOf(ta.size, tb.size)
        if (common.size == 1) {
            return if (minLen == 1 && ta.size == 1 && tb.size == 1 && common[0].length >= 4) 0.9 else 0.0
        }
        return common.size.toDouble() / minLen.toDouble()
    }

    private fun findLearnedOverride(message: String, learned: List<LearnedCorrection>): LearnedCorrection? {
        var best: LearnedCorrection? = null
        var bestScore = 0.0
        for (item in learned) {
            if (!item.omitir && item.respuesta.isBlank()) continue
            val score = questionSimilarity(message, item.pregunta)
            if (score >= 0.65 && score > bestScore) {
                bestScore = score
                best = item
            }
        }
        return best
    }

    fun evaluate(message: String, config: AppConfig): ReplyEvaluation {
        val norm = normalize(message)
        if (norm.isEmpty()) {
            return ReplyEvaluation("Mensaje vacío", "", true, null)
        }
        if (config.omitirAgradecimientosCortos && isShortAck(message)) {
            return ReplyEvaluation("Omitido (agradecimiento corto)", "", true, null)
        }

        val match = findCatalogMatch(norm, config.catalogo)
        val precioInfo = if (match != null) {
            val stock = if (match.existencia > 0) "Disponible en inventario." else "Actualmente bajo pedido."
            "El precio de ${match.item} (${match.marca}) es de $${match.precioUsd} (Bs. ${match.precioBs}). $stock"
        } else {
            "El precio depende del modelo y código del repuesto; indícanos cuál buscas para confirmarte al instante."
        }

        fun applyVars(tpl: String): String {
            return tpl
                .replace("{ubicacion}", config.ubicacion)
                .replace("{contacto}", config.contacto)
                .replace("{horario}", config.horario)
                .replace("{envios}", config.envios)
                .replace("{precio_info}", precioInfo)
        }

        val learned = findLearnedOverride(message, config.aprendizaje)
        if (learned != null) {
            return if (learned.omitir) {
                ReplyEvaluation("Omitido (aprendizaje)", "", true, null)
            } else {
                ReplyEvaluation(
                    ruleName = "Aprendido (corrección)",
                    reply = applyVars(learned.respuesta).trim(),
                    skipped = false,
                    matchedItem = match?.let { "${it.item} (${it.marca})" }
                )
            }
        }

        for (rule in config.reglas) {
            if (!rule.activa) continue
            if (rule.claves.any { keywordMatches(norm, it) }) {
                return ReplyEvaluation(
                    ruleName = rule.nombre,
                    reply = applyVars(rule.respuesta).trim(),
                    skipped = false,
                    matchedItem = match?.let { "${it.item} (${it.marca})" }
                )
            }
        }

        return ReplyEvaluation(
            ruleName = "Mensaje de respaldo",
            reply = applyVars(config.mensajeRespaldo).trim(),
            skipped = false,
            matchedItem = match?.let { "${it.item} (${it.marca})" }
        )
    }
}
