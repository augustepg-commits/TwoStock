package com.twostock.respuestas

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.text.TextUtils
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity

class MainActivity : AppCompatActivity() {

    private val bgMain = Color.parseColor("#0F1116")
    private val bgCard = Color.parseColor("#161920")
    private val bgInput = Color.parseColor("#0B0D11")
    private val borderColor = Color.parseColor("#262B35")
    private val textPrimary = Color.parseColor("#F4F6F9")
    private val textSecondary = Color.parseColor("#9BA5B5")
    private val cyan = Color.parseColor("#33C6F4")
    private val emerald = Color.parseColor("#34D399")
    private val amber = Color.parseColor("#F59E0B")

    private lateinit var statusBadge: TextView
    private lateinit var serviceSwitch: Switch
    private lateinit var serviceDesc: TextView
    private lateinit var statHour: TextView
    private lateinit var statRules: TextView
    private lateinit var statCatalog: TextView
    private lateinit var notifPermStatus: TextView
    private lateinit var batteryPermStatus: TextView
    private lateinit var testResultText: TextView
    private lateinit var activityContainer: LinearLayout

    private val updateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            refreshUi()
        }
    }

    private val importJsonLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri == null) return@registerForActivityResult
        try {
            val content = contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use {
                it.readText()
            }.orEmpty()
            val result = ReplyStore.importConfigJson(this, content)
            if (result.isSuccess) {
                val cfg = result.getOrThrow()
                Toast.makeText(
                    this,
                    "Importado: ${cfg.reglas.size} reglas y ${cfg.catalogo.size} repuestos",
                    Toast.LENGTH_LONG
                ).show()
                refreshUi()
            } else {
                Toast.makeText(this, "El archivo JSON no tiene un formato válido.", Toast.LENGTH_LONG).show()
            }
        } catch (_: Exception) {
            Toast.makeText(this, "No se pudo leer el archivo seleccionado.", Toast.LENGTH_LONG).show()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(buildUi())
        refreshUi()
    }

    override fun onStart() {
        super.onStart()
        val filter = IntentFilter(MessengerReplyListenerService.ACTION_ACTIVITY_UPDATED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(updateReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            registerReceiver(updateReceiver, filter)
        }
    }

    override fun onStop() {
        try {
            unregisterReceiver(updateReceiver)
        } catch (_: Exception) {
        }
        super.onStop()
    }

    override fun onResume() {
        super.onResume()
        refreshUi()
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun cardDrawable(fill: Int = bgCard, stroke: Int = borderColor, radiusDp: Int = 16): GradientDrawable {
        return GradientDrawable().apply {
            setColor(fill)
            cornerRadius = dp(radiusDp).toFloat()
            setStroke(dp(1), stroke)
        }
    }

    private fun buildUi(): ScrollView {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(bgMain)
            setPadding(dp(16), dp(20), dp(16), dp(28))
        }

        // Header
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, 0, 0, dp(16))
        }
        val logo = ImageView(this).apply {
            setImageResource(R.drawable.ic_twostock_mark)
            scaleType = ImageView.ScaleType.CENTER_CROP
            background = cardDrawable(Color.parseColor("#121315"), borderColor, 12)
            clipToOutline = true
            contentDescription = "TwoStock"
            layoutParams = LinearLayout.LayoutParams(dp(44), dp(44))
        }
        val titleBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = dp(12)
            }
        }
        titleBox.addView(TextView(this).apply {
            text = "TwoStock"
            setTextColor(textPrimary)
            textSize = 19f
            typeface = Typeface.DEFAULT_BOLD
        })
        val versionLabel = try {
            val pInfo = packageManager.getPackageInfo(packageName, 0)
            "v${pInfo.versionName ?: "1.0.0"}"
        } catch (_: Exception) {
            "v1.0.0"
        }
        titleBox.addView(TextView(this).apply {
            text = "$versionLabel · Auto-respuestas en segundo plano"
            setTextColor(textSecondary)
            textSize = 12f
        })
        statusBadge = TextView(this).apply {
            text = "Activo"
            textSize = 11f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(10), dp(4), dp(10), dp(4))
        }
        header.addView(logo)
        header.addView(titleBox)
        header.addView(statusBadge)
        root.addView(header)

        // Main ON/OFF card
        val toggleCard = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = cardDrawable()
            setPadding(dp(16), dp(14), dp(16), dp(14))
            layoutParams = sectionParams()
        }
        val toggleText = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        toggleText.addView(TextView(this).apply {
            text = "Auto-respuesta activa"
            setTextColor(textPrimary)
            textSize = 15f
            typeface = Typeface.DEFAULT_BOLD
        })
        serviceDesc = TextView(this).apply {
            text = "Responde notificaciones de Messenger sin abrir la app."
            setTextColor(textSecondary)
            textSize = 12f
        }
        toggleText.addView(serviceDesc)

        serviceSwitch = Switch(this).apply {
            isChecked = ReplyStore.isServiceActive(this@MainActivity)
            setOnCheckedChangeListener { _, isChecked ->
                if (isChecked != ReplyStore.isServiceActive(this@MainActivity)) {
                    ReplyStore.setServiceActive(this@MainActivity, isChecked)
                    refreshUi()
                }
            }
        }
        toggleCard.addView(toggleText)
        toggleCard.addView(serviceSwitch)
        root.addView(toggleCard)

        // Stats row
        val statsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = sectionParams()
        }
        val hourBox = makeStatBox("Última hora")
        statHour = hourBox.second
        val rulesBox = makeStatBox("Reglas activas")
        statRules = rulesBox.second
        val catBox = makeStatBox("Catálogo")
        statCatalog = catBox.second
        statsRow.addView(hourBox.first, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) })
        statsRow.addView(rulesBox.first, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) })
        statsRow.addView(catBox.first, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        root.addView(statsRow)

        // Permissions card
        val permCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = cardDrawable()
            setPadding(dp(16), dp(14), dp(16), dp(14))
            layoutParams = sectionParams()
        }
        permCard.addView(sectionTitle("Permisos de Android"))
        notifPermStatus = addPermRow(
            permCard,
            "Acceso a notificaciones",
            "Configurar"
        ) {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        batteryPermStatus = addPermRow(
            permCard,
            "Sin ahorro de batería",
            "Permitir"
        ) {
            try {
                startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            } catch (_: Exception) {
                startActivity(
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = Uri.parse("package:$packageName")
                    }
                )
            }
        }
        permCard.addView(TextView(this).apply {
            text = "No solicita Accesibilidad ni control de pantalla."
            setTextColor(textSecondary)
            textSize = 11f
            setPadding(0, dp(8), 0, 0)
        })
        root.addView(permCard)

        // Import JSON card
        val importCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = cardDrawable()
            setPadding(dp(16), dp(14), dp(16), dp(14))
            layoutParams = sectionParams()
        }
        importCard.addView(sectionTitle("Reglas y catálogo de TwoStock"))
        importCard.addView(TextView(this).apply {
            text = "Importa el archivo twostock_reglas_android.json descargado desde Auto-Respuestas FB en la web."
            setTextColor(textSecondary)
            textSize = 12f
            setPadding(0, 0, 0, dp(10))
        })
        importCard.addView(primaryButton("Importar twostock_reglas_android.json") {
            importJsonLauncher.launch(arrayOf("application/json", "*/*"))
        })
        root.addView(importCard)

        // Rule tester card
        val testCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = cardDrawable()
            setPadding(dp(16), dp(14), dp(16), dp(14))
            layoutParams = sectionParams()
        }
        testCard.addView(sectionTitle("Probar regla aquí"))
        val input = EditText(this).apply {
            hint = "Ej. Hola, ¿cuál es el precio?"
            setHintTextColor(Color.parseColor("#697386"))
            setTextColor(textPrimary)
            textSize = 13.5f
            background = cardDrawable(bgInput, borderColor, 10)
            setPadding(dp(12), dp(10), dp(12), dp(10))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = dp(8) }
        }
        testCard.addView(input)
        testResultText = TextView(this).apply {
            setTextColor(textSecondary)
            textSize = 12f
            setPadding(0, dp(8), 0, 0)
        }
        testCard.addView(secondaryButton("Simular respuesta") {
            val cfg = ReplyStore.loadConfig(this)
            val res = ReplyEngine.evaluate(input.text.toString(), cfg)
            testResultText.text = if (res.skipped) {
                "Omitido (${res.ruleName})"
            } else {
                "Regla: ${res.ruleName}\n${res.reply}"
            }
            testResultText.setTextColor(if (res.skipped) amber else emerald)
        })
        testCard.addView(testResultText)
        root.addView(testCard)

        // Activity log card
        val logCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = cardDrawable()
            setPadding(dp(16), dp(14), dp(16), dp(14))
            layoutParams = sectionParams()
        }
        val logHeader = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, 0, 0, dp(8))
        }
        logHeader.addView(TextView(this).apply {
            text = "Actividad reciente"
            setTextColor(textPrimary)
            textSize = 14f
            typeface = Typeface.DEFAULT_BOLD
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        })
        logHeader.addView(TextView(this).apply {
            text = "Limpiar"
            setTextColor(cyan)
            textSize = 12f
            setOnClickListener {
                ReplyStore.clearActivity(this@MainActivity)
                refreshUi()
            }
        })
        logCard.addView(logHeader)
        activityContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        logCard.addView(activityContainer)
        root.addView(logCard)

        return ScrollView(this).apply {
            setBackgroundColor(bgMain)
            addView(root)
        }
    }

    private fun sectionParams(): LinearLayout.LayoutParams {
        return LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ).apply { bottomMargin = dp(12) }
    }

    private fun sectionTitle(label: String): TextView {
        return TextView(this).apply {
            text = label
            setTextColor(textPrimary)
            textSize = 14f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, 0, 0, dp(8))
        }
    }

    private fun makeStatBox(label: String): Pair<LinearLayout, TextView> {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = cardDrawable()
            setPadding(dp(12), dp(10), dp(12), dp(10))
        }
        box.addView(TextView(this).apply {
            text = label
            setTextColor(textSecondary)
            textSize = 11f
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        })
        val value = TextView(this).apply {
            text = "0"
            setTextColor(textPrimary)
            textSize = 18f
            typeface = Typeface.DEFAULT_BOLD
        }
        box.addView(value)
        return box to value
    }

    private fun addPermRow(
        parent: LinearLayout,
        label: String,
        actionText: String,
        onClick: () -> Unit
    ): TextView {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(6), 0, dp(6))
        }
        val info = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        info.addView(TextView(this).apply {
            text = label
            setTextColor(textPrimary)
            textSize = 13f
        })
        val status = TextView(this).apply {
            textSize = 11f
        }
        info.addView(status)
        val btn = secondaryButton(actionText, onClick).apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(36))
            textSize = 12f
        }
        row.addView(info)
        row.addView(btn)
        parent.addView(row)
        return status
    }

    private fun primaryButton(label: String, onClick: () -> Unit): Button {
        return Button(this).apply {
            text = label
            isAllCaps = false
            setTextColor(Color.parseColor("#0B0D11"))
            textSize = 13f
            typeface = Typeface.DEFAULT_BOLD
            background = cardDrawable(cyan, cyan, 10)
            setOnClickListener { onClick() }
        }
    }

    private fun secondaryButton(label: String, onClick: () -> Unit): Button {
        return Button(this).apply {
            text = label
            isAllCaps = false
            setTextColor(textPrimary)
            textSize = 13f
            background = cardDrawable(Color.parseColor("#1D222B"), borderColor, 10)
            setPadding(dp(14), dp(6), dp(14), dp(6))
            setOnClickListener { onClick() }
        }
    }

    private fun isNotificationListenerEnabled(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, "enabled_notification_listeners")
            ?: return false
        return enabled.contains(packageName)
    }

    private fun isIgnoringBattery(): Boolean {
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
        return pm.isIgnoringBatteryOptimizations(packageName)
    }

    private fun refreshUi() {
        val cfg = ReplyStore.loadConfig(this)
        val active = ReplyStore.isServiceActive(this)
        val notifOk = isNotificationListenerEnabled()
        val batOk = isIgnoringBattery()

        if (serviceSwitch.isChecked != active) {
            serviceSwitch.isChecked = active
        }
        val running = active && notifOk
        statusBadge.text = if (running) "Activo" else "Pausa"
        statusBadge.setTextColor(if (running) emerald else amber)
        statusBadge.background = cardDrawable(
            if (running) Color.parseColor("#123128") else Color.parseColor("#332711"),
            if (running) emerald else amber,
            20
        )

        serviceDesc.text = when {
            !notifOk -> "Falta activar el permiso de notificaciones."
            active -> "Responde notificaciones de Messenger en segundo plano."
            else -> "En pausa: no responderá mensajes entrantes."
        }

        statHour.text = "${ReplyStore.getRecentHourCount(this)}/${cfg.maxPorHora}"
        statRules.text = "${cfg.reglas.count { it.activa }}"
        statCatalog.text = "${cfg.catalogo.size}"

        notifPermStatus.text = if (notifOk) "Permitido" else "Pendiente de activar"
        notifPermStatus.setTextColor(if (notifOk) emerald else amber)
        batteryPermStatus.text = if (batOk) "Sin restricción" else "Recomendado desactivar ahorro"
        batteryPermStatus.setTextColor(if (batOk) emerald else amber)

        activityContainer.removeAllViews()
        val entries = ReplyStore.loadActivity(this)
        if (entries.isEmpty()) {
            activityContainer.addView(TextView(this).apply {
                text = "Aún no hay mensajes registrados. Cuando llegue una notificación de Messenger aparecerá aquí."
                setTextColor(textSecondary)
                textSize = 12f
                setPadding(0, dp(4), 0, dp(4))
            })
        } else {
            for (e in entries.take(12)) {
                val item = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    background = cardDrawable(bgInput, borderColor, 10)
                    setPadding(dp(10), dp(8), dp(10), dp(8))
                    layoutParams = LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT
                    ).apply { bottomMargin = dp(6) }
                }
                val topRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
                topRow.addView(TextView(this).apply {
                    text = e.sender
                    setTextColor(textPrimary)
                    textSize = 12.5f
                    typeface = Typeface.DEFAULT_BOLD
                    layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                })
                topRow.addView(TextView(this).apply {
                    text = e.timeLabel
                    setTextColor(textSecondary)
                    textSize = 10.5f
                })
                item.addView(topRow)
                item.addView(TextView(this).apply {
                    text = "\"${e.incoming}\""
                    setTextColor(textSecondary)
                    textSize = 11.5f
                    maxLines = 2
                    ellipsize = TextUtils.TruncateAt.END
                })
                item.addView(TextView(this).apply {
                    text = if (e.skipped) e.ruleName else "Respondido · ${e.ruleName}"
                    setTextColor(if (e.skipped) textSecondary else emerald)
                    textSize = 11f
                    setPadding(0, dp(2), 0, 0)
                })
                if (e.incoming.isNotBlank()) {
                    val actionsRow = LinearLayout(this).apply {
                        orientation = LinearLayout.HORIZONTAL
                        setPadding(0, dp(6), 0, 0)
                    }
                    actionsRow.addView(TextView(this).apply {
                        text = "👍 Buena"
                        setTextColor(emerald)
                        textSize = 11.5f
                        typeface = Typeface.DEFAULT_BOLD
                        setPadding(0, dp(2), dp(14), dp(2))
                        setOnClickListener {
                            Toast.makeText(
                                this@MainActivity,
                                "Marcada como positiva",
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                    })
                    actionsRow.addView(TextView(this).apply {
                        text = "👎 Corregir / Entrenar"
                        setTextColor(amber)
                        textSize = 11.5f
                        typeface = Typeface.DEFAULT_BOLD
                        setPadding(0, dp(2), dp(8), dp(2))
                        setOnClickListener {
                            showCorrectionDialog(e.incoming)
                        }
                    })
                    item.addView(actionsRow)
                }
                activityContainer.addView(item)
            }
        }
    }

    private fun showCorrectionDialog(question: String) {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(10), dp(18), dp(4))
        }
        box.addView(TextView(this).apply {
            text = "Pregunta: \"$question\""
            setTextColor(textSecondary)
            textSize = 12f
            setPadding(0, 0, 0, dp(8))
        })
        val idealInput = EditText(this).apply {
            hint = "Escribe la respuesta ideal..."
            setTextColor(textPrimary)
            setHintTextColor(Color.parseColor("#697386"))
            minLines = 2
            background = cardDrawable(bgInput, borderColor, 8)
            setPadding(dp(10), dp(8), dp(10), dp(8))
        }
        box.addView(idealInput)

        AlertDialog.Builder(this)
            .setTitle("Entrenar respuesta")
            .setView(box)
            .setPositiveButton("Guardar corrección") { _, _ ->
                val ideal = idealInput.text.toString().trim()
                if (ideal.isNotEmpty()) {
                    ReplyStore.saveLocalFeedback(this, question, ideal, false)
                    Toast.makeText(this, "Aprendido: se usará esta respuesta.", Toast.LENGTH_SHORT).show()
                }
            }
            .setNeutralButton("No responder nunca") { _, _ ->
                ReplyStore.saveLocalFeedback(this, question, "", true)
                Toast.makeText(this, "Aprendido: se omitirán preguntas parecidas.", Toast.LENGTH_SHORT).show()
            }
            .setNegativeButton("Cancelar", null)
            .show()
    }
}
