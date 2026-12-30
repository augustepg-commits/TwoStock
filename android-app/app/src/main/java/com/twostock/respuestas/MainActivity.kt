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
import android.widget.CheckBox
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
    private lateinit var securitySummaryText: TextView
    private lateinit var testResultText: TextView
    private lateinit var testTrainBtn: Button
    private lateinit var rulesContainer: LinearLayout
    private lateinit var trainingSummaryText: TextView
    private lateinit var trainingContainer: LinearLayout
    private lateinit var activityContainer: LinearLayout
    private var lastTestedMessage: String = ""

    private val supportedApps = listOf(
        "com.facebook.orca" to "Facebook Messenger",
        "com.facebook.mlite" to "Messenger Lite",
        "com.whatsapp" to "WhatsApp",
        "com.whatsapp.w4b" to "WhatsApp Business"
    )

    private fun appShortName(pkg: String): String = when (pkg) {
        "com.facebook.orca" -> "Messenger"
        "com.facebook.mlite" -> "Messenger Lite"
        "com.whatsapp" -> "WhatsApp"
        "com.whatsapp.w4b" -> "WhatsApp Biz"
        else -> pkg.substringAfterLast(".")
    }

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

    private val exportJsonLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("application/json")
    ) { uri: Uri? ->
        if (uri == null) return@registerForActivityResult
        try {
            val payload = ReplyStore.exportConfigJson(this)
            contentResolver.openOutputStream(uri)?.use { stream ->
                stream.write(payload.toByteArray(Charsets.UTF_8))
                stream.flush()
            }
            Toast.makeText(this, "Respaldo JSON exportado correctamente.", Toast.LENGTH_LONG).show()
        } catch (_: Exception) {
            Toast.makeText(this, "No se pudo guardar el archivo JSON.", Toast.LENGTH_LONG).show()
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
        securitySummaryText = TextView(this).apply {
            setTextColor(textSecondary)
            textSize = 11.5f
            setPadding(0, dp(8), 0, dp(8))
        }
        permCard.addView(securitySummaryText)
        permCard.addView(secondaryButton("Horario de silencio, anti-spam y apps") {
            showSecurityDialog()
        }.apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        })
        root.addView(permCard)

        // Import / Export JSON card
        val importCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = cardDrawable()
            setPadding(dp(16), dp(14), dp(16), dp(14))
            layoutParams = sectionParams()
        }
        importCard.addView(sectionTitle("Reglas y catálogo de TwoStock"))
        importCard.addView(TextView(this).apply {
            text = "Importa o respalda tus reglas, catálogo, ajustes y entrenamiento en formato JSON compatible con la web."
            setTextColor(textSecondary)
            textSize = 12f
            setPadding(0, 0, 0, dp(10))
        })
        importCard.addView(primaryButton("Importar twostock_reglas_android.json") {
            importJsonLauncher.launch(arrayOf("application/json", "*/*"))
        }.apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = dp(8) }
        })
        importCard.addView(secondaryButton("Exportar respaldo JSON") {
            exportJsonLauncher.launch("twostock_backup_android.json")
        }.apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        })
        root.addView(importCard)

        // Rules management card
        val rulesCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = cardDrawable()
            setPadding(dp(16), dp(14), dp(16), dp(14))
            layoutParams = sectionParams()
        }
        val rulesHeader = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, 0, 0, dp(8))
        }
        rulesHeader.addView(TextView(this).apply {
            text = "Reglas de respuesta"
            setTextColor(textPrimary)
            textSize = 14f
            typeface = Typeface.DEFAULT_BOLD
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        })
        rulesHeader.addView(TextView(this).apply {
            text = "Datos negocio"
            setTextColor(cyan)
            textSize = 12f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(8), dp(2), 0, dp(2))
            setOnClickListener {
                showBusinessDialog()
            }
        })
        rulesCard.addView(rulesHeader)
        val rulesBtns = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = dp(10) }
        }
        rulesBtns.addView(primaryButton("+ Nueva regla") {
            showRuleDialog(null)
        }.apply {
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginEnd = dp(6)
            }
        })
        rulesBtns.addView(secondaryButton("Reglas por app") {
            showRulesByAppPicker()
        }.apply {
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = dp(6)
            }
        })
        rulesCard.addView(rulesBtns)
        rulesContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        rulesCard.addView(rulesContainer)
        root.addView(rulesCard)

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
            val msg = input.text.toString().trim()
            if (msg.isEmpty()) {
                testResultText.text = "Escribe una pregunta para simular."
                testResultText.setTextColor(amber)
                testTrainBtn.visibility = android.view.View.GONE
                return@secondaryButton
            }
            lastTestedMessage = msg
            val cfg = ReplyStore.loadConfig(this)
            val res = ReplyEngine.evaluate(msg, cfg)
            testResultText.text = if (res.skipped) {
                "Omitido (${res.ruleName})"
            } else {
                "Regla: ${res.ruleName}\n${res.reply}"
            }
            testResultText.setTextColor(if (res.skipped) amber else emerald)
            testTrainBtn.visibility = android.view.View.VISIBLE
        })
        testCard.addView(testResultText)
        testTrainBtn = secondaryButton("Entrenar / corregir esta respuesta") {
            showCorrectionDialog(lastTestedMessage)
        }.apply {
            visibility = android.view.View.GONE
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = dp(8) }
        }
        testCard.addView(testTrainBtn)
        root.addView(testCard)

        // Training card (always visible)
        val trainCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = cardDrawable()
            setPadding(dp(16), dp(14), dp(16), dp(14))
            layoutParams = sectionParams()
        }
        trainCard.addView(sectionTitle("Entrenamiento"))
        trainingSummaryText = TextView(this).apply {
            setTextColor(textSecondary)
            textSize = 12f
            setPadding(0, 0, 0, dp(10))
        }
        trainCard.addView(trainingSummaryText)
        trainCard.addView(primaryButton("Entrenar nueva respuesta") {
            showCorrectionDialog("")
        }.apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = dp(10) }
        })
        trainingContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        trainCard.addView(trainingContainer)
        root.addView(trainCard)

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

        val appLabels = cfg.appsEscuchadas.map { pkg ->
            when (pkg) {
                "com.facebook.orca" -> "Messenger"
                "com.facebook.mlite" -> "Messenger Lite"
                "com.whatsapp" -> "WhatsApp"
                "com.whatsapp.w4b" -> "WhatsApp Biz"
                else -> pkg.substringAfterLast(".")
            }
        }.joinToString(", ")
        val quietLabel = if (cfg.silencioActivo) {
            "%02d:00–%02d:00".format(cfg.silencioInicioHora, cfg.silencioFinHora)
        } else {
            "desactivado"
        }
        securitySummaryText.text =
            "Pausa ${cfg.pausaMinSeg}–${cfg.pausaMaxSeg}s · Máx ${cfg.maxPorHora}/h · Silencio: $quietLabel\nApps: $appLabels"

        // Rules card refresh
        rulesContainer.removeAllViews()
        if (cfg.reglas.isEmpty()) {
            rulesContainer.addView(TextView(this).apply {
                text = "Aún no tienes reglas. Pulsa \"+ Nueva regla\" o importa el archivo JSON desde TwoStock."
                setTextColor(textSecondary)
                textSize = 12f
            })
        } else {
            for (rule in cfg.reglas) {
                val rCard = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    background = cardDrawable(bgInput, borderColor, 10)
                    setPadding(dp(10), dp(8), dp(10), dp(8))
                    layoutParams = LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT
                    ).apply { bottomMargin = dp(6) }
                }
                val topRow = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                }
                topRow.addView(TextView(this).apply {
                    text = rule.nombre
                    setTextColor(textPrimary)
                    textSize = 12.5f
                    typeface = Typeface.DEFAULT_BOLD
                    maxLines = 1
                    ellipsize = TextUtils.TruncateAt.END
                    layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                })
                topRow.addView(TextView(this).apply {
                    text = if (rule.activa) "Activa" else "Pausa"
                    setTextColor(if (rule.activa) emerald else amber)
                    textSize = 10.5f
                    typeface = Typeface.DEFAULT_BOLD
                    background = cardDrawable(
                        if (rule.activa) Color.parseColor("#123128") else Color.parseColor("#332711"),
                        if (rule.activa) emerald else amber,
                        12
                    )
                    setPadding(dp(8), dp(2), dp(8), dp(2))
                    setOnClickListener {
                        ReplyStore.toggleRule(this@MainActivity, rule.id, !rule.activa)
                        refreshUi()
                    }
                })
                rCard.addView(topRow)
                rCard.addView(TextView(this).apply {
                    text = "Claves: ${rule.claves.joinToString(", ")}"
                    setTextColor(cyan)
                    textSize = 11f
                    maxLines = 1
                    ellipsize = TextUtils.TruncateAt.END
                    setPadding(0, dp(3), 0, 0)
                })
                val ruleAppsLabel = when {
                    rule.apps.isEmpty() -> "Todas las apps"
                    rule.apps.none { it != "__ninguna__" } -> "Ninguna"
                    else -> rule.apps.filter { it != "__ninguna__" }.joinToString(", ") { appShortName(it) }
                }
                rCard.addView(TextView(this).apply {
                    text = "Apps: $ruleAppsLabel"
                    setTextColor(Color.parseColor("#A78BFA"))
                    textSize = 10.5f
                    maxLines = 1
                    ellipsize = TextUtils.TruncateAt.END
                    setPadding(0, dp(2), 0, 0)
                })
                val bottomRow = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    setPadding(0, dp(2), 0, 0)
                }
                bottomRow.addView(TextView(this).apply {
                    text = rule.respuesta.replace("\n", " ")
                    setTextColor(textSecondary)
                    textSize = 11f
                    maxLines = 1
                    ellipsize = TextUtils.TruncateAt.END
                    layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                })
                bottomRow.addView(TextView(this).apply {
                    text = "Apps"
                    setTextColor(Color.parseColor("#A78BFA"))
                    textSize = 11.5f
                    typeface = Typeface.DEFAULT_BOLD
                    setPadding(dp(10), dp(2), 0, dp(2))
                    setOnClickListener {
                        showRuleAppsDialog(rule)
                    }
                })
                bottomRow.addView(TextView(this).apply {
                    text = "Editar"
                    setTextColor(cyan)
                    textSize = 11.5f
                    typeface = Typeface.DEFAULT_BOLD
                    setPadding(dp(10), dp(2), 0, dp(2))
                    setOnClickListener {
                        showRuleDialog(rule)
                    }
                })
                rCard.addView(bottomRow)
                rulesContainer.addView(rCard)
            }
        }

        // Training card refresh
        val localLearned = ReplyStore.loadLocalTraining(this)
        val totalLearned = cfg.aprendizaje.size
        val importedCount = (totalLearned - localLearned.size).coerceAtLeast(0)
        val posCount = ReplyStore.getPositiveCount(this)
        trainingSummaryText.text = if (totalLearned == 0 && posCount == 0) {
            "Enséñale a TwoStock cómo responder preguntas frecuentes o qué mensajes ignorar."
        } else {
            "$totalLearned ejemplos activos (${localLearned.size} creados aquí · $importedCount importados) · $posCount positivas"
        }
        trainingContainer.removeAllViews()
        if (localLearned.isEmpty()) {
            trainingContainer.addView(TextView(this).apply {
                text = "Aún no agregaste correcciones desde el celular. También puedes calificar mensajes reales con 👍 / 👎 en Actividad reciente."
                setTextColor(textSecondary)
                textSize = 11.5f
            })
        } else {
            for ((idx, item) in localLearned.take(8).withIndex()) {
                val row = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    background = cardDrawable(bgInput, borderColor, 10)
                    setPadding(dp(10), dp(8), dp(10), dp(8))
                    layoutParams = LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT
                    ).apply { bottomMargin = dp(6) }
                }
                val topRow = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                }
                topRow.addView(TextView(this).apply {
                    text = "\"${item.pregunta}\""
                    setTextColor(textPrimary)
                    textSize = 12f
                    typeface = Typeface.DEFAULT_BOLD
                    maxLines = 1
                    ellipsize = TextUtils.TruncateAt.END
                    layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                })
                topRow.addView(TextView(this).apply {
                    text = "Eliminar"
                    setTextColor(Color.parseColor("#F87171"))
                    textSize = 11f
                    setPadding(dp(8), dp(2), 0, dp(2))
                    setOnClickListener {
                        ReplyStore.deleteLocalTraining(this@MainActivity, idx)
                        refreshUi()
                    }
                })
                row.addView(topRow)
                row.addView(TextView(this).apply {
                    text = if (item.omitir) "Omitir respuestas similares" else item.respuesta
                    setTextColor(if (item.omitir) amber else emerald)
                    textSize = 11.5f
                    maxLines = 2
                    ellipsize = TextUtils.TruncateAt.END
                    setPadding(0, dp(2), 0, 0)
                })
                trainingContainer.addView(row)
            }
        }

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
                            ReplyStore.savePositiveFeedback(
                                this@MainActivity,
                                e.incoming,
                                e.reply,
                                e.ruleName
                            )
                            Toast.makeText(
                                this@MainActivity,
                                "Guardada como respuesta positiva",
                                Toast.LENGTH_SHORT
                            ).show()
                            refreshUi()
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

    private fun showCorrectionDialog(initialQuestion: String) {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(10), dp(18), dp(4))
        }
        val questionInput = EditText(this).apply {
            setText(initialQuestion)
            hint = "Ej. ¿Hacen entregas en Valencia?"
            setTextColor(textPrimary)
            setHintTextColor(Color.parseColor("#697386"))
            background = cardDrawable(bgInput, borderColor, 8)
            setPadding(dp(10), dp(8), dp(10), dp(8))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = dp(8) }
        }
        box.addView(TextView(this).apply {
            text = "Pregunta del cliente:"
            setTextColor(textSecondary)
            textSize = 12f
            setPadding(0, 0, 0, dp(4))
        })
        box.addView(questionInput)
        box.addView(TextView(this).apply {
            text = "Respuesta que TwoStock debe enviar:"
            setTextColor(textSecondary)
            textSize = 12f
            setPadding(0, 0, 0, dp(4))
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
                val q = questionInput.text.toString().trim()
                val ideal = idealInput.text.toString().trim()
                if (q.isEmpty()) {
                    Toast.makeText(this, "Escribe la pregunta del cliente.", Toast.LENGTH_SHORT).show()
                } else if (ideal.isEmpty()) {
                    Toast.makeText(this, "Escribe la respuesta ideal o elige No responder.", Toast.LENGTH_SHORT).show()
                } else {
                    ReplyStore.saveLocalFeedback(this, q, ideal, false)
                    Toast.makeText(this, "Aprendido: se usará esta respuesta.", Toast.LENGTH_SHORT).show()
                    refreshUi()
                }
            }
            .setNeutralButton("No responder nunca") { _, _ ->
                val q = questionInput.text.toString().trim()
                if (q.isEmpty()) {
                    Toast.makeText(this, "Escribe la frase o pregunta a ignorar.", Toast.LENGTH_SHORT).show()
                } else {
                    ReplyStore.saveLocalFeedback(this, q, "", true)
                    Toast.makeText(this, "Aprendido: se omitirán preguntas parecidas.", Toast.LENGTH_SHORT).show()
                    refreshUi()
                }
            }
            .setNegativeButton("Cancelar", null)
            .show()
    }

    private fun dialogField(hintText: String, initialValue: String, lines: Int = 1): EditText {
        return EditText(this).apply {
            setText(initialValue)
            hint = hintText
            setTextColor(textPrimary)
            setHintTextColor(Color.parseColor("#697386"))
            minLines = lines
            background = cardDrawable(bgInput, borderColor, 8)
            setPadding(dp(10), dp(8), dp(10), dp(8))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = dp(10) }
        }
    }

    private fun dialogLabel(textLabel: String): TextView {
        return TextView(this).apply {
            text = textLabel
            setTextColor(textSecondary)
            textSize = 12f
            setPadding(0, 0, 0, dp(4))
        }
    }

    private fun showRuleDialog(existing: ReplyRule?) {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(10), dp(18), dp(6))
        }
        val nameInput = dialogField("Ej. Pagos y transferencia", existing?.nombre.orEmpty())
        val keysInput = dialogField(
            "Ej. pago, zelle, transferencia, banco",
            existing?.claves?.joinToString(", ").orEmpty(),
            2
        )
        val replyInput = dialogField(
            "Ej. Aceptamos Zelle, pago móvil y efectivo. Escríbenos al {contacto}.",
            existing?.respuesta.orEmpty(),
            3
        )
        val activeSwitch = Switch(this).apply {
            text = "Regla activa"
            setTextColor(textPrimary)
            isChecked = existing?.activa ?: true
        }
        val ruleAppChecks = supportedApps.map { (pkg, label) ->
            pkg to CheckBox(this).apply {
                text = label
                setTextColor(textPrimary)
                isChecked = existing?.apps?.contains(pkg) == true
            }
        }

        box.addView(dialogLabel("Nombre de la regla:"))
        box.addView(nameInput)
        box.addView(dialogLabel("Palabras clave (separadas por coma):"))
        box.addView(keysInput)
        box.addView(dialogLabel("Respuesta (puedes usar {precio_info}, {ubicacion}, {contacto}, {horario}, {envios}):"))
        box.addView(replyInput)
        box.addView(dialogLabel("Apps donde aplica (vacío = todas las apps):"))
        for ((_, cb) in ruleAppChecks) {
            box.addView(cb)
        }
        box.addView(activeSwitch)

        val scroll = ScrollView(this).apply { addView(box) }
        val builder = AlertDialog.Builder(this)
            .setTitle(if (existing == null) "Nueva regla" else "Editar regla")
            .setView(scroll)
            .setPositiveButton("Guardar") { _, _ ->
                val name = nameInput.text.toString().trim()
                val keys = keysInput.text.toString()
                    .split(",")
                    .map { it.trim() }
                    .filter { it.isNotEmpty() }
                val reply = replyInput.text.toString().trim()
                val selectedRuleApps = ruleAppChecks.filter { it.second.isChecked }.map { it.first }.toSet()
                when {
                    name.isEmpty() -> Toast.makeText(this, "Escribe un nombre para la regla.", Toast.LENGTH_SHORT).show()
                    keys.isEmpty() -> Toast.makeText(this, "Agrega al menos una palabra clave.", Toast.LENGTH_SHORT).show()
                    reply.isEmpty() -> Toast.makeText(this, "Escribe el texto de respuesta.", Toast.LENGTH_SHORT).show()
                    else -> {
                        val ruleId = existing?.id ?: "regla_${System.currentTimeMillis()}"
                        ReplyStore.saveRule(
                            this,
                            ReplyRule(ruleId, name, activeSwitch.isChecked, keys, reply, selectedRuleApps)
                        )
                        Toast.makeText(
                            this,
                            if (existing == null) "Regla creada." else "Regla actualizada.",
                            Toast.LENGTH_SHORT
                        ).show()
                        refreshUi()
                    }
                }
            }
            .setNegativeButton("Cancelar", null)

        if (existing != null) {
            builder.setNeutralButton("Eliminar") { _, _ ->
                ReplyStore.deleteRule(this, existing.id)
                Toast.makeText(this, "Regla eliminada.", Toast.LENGTH_SHORT).show()
                refreshUi()
            }
        }
        builder.show()
    }

    private fun showRuleAppsDialog(rule: ReplyRule) {
        val labels = supportedApps.map { it.second }.toTypedArray()
        val checked = supportedApps.map { rule.apps.contains(it.first) }.toBooleanArray()
        AlertDialog.Builder(this)
            .setTitle("Apps para: ${rule.nombre}")
            .setMultiChoiceItems(labels, checked) { _, which, isChecked ->
                checked[which] = isChecked
            }
            .setPositiveButton("Guardar") { _, _ ->
                val chosen = supportedApps
                    .filterIndexed { i, _ -> checked[i] }
                    .map { it.first }
                    .toSet()
                ReplyStore.saveRuleApps(this, rule.id, chosen)
                Toast.makeText(
                    this,
                    if (chosen.isEmpty()) "Aplica a todas las apps." else "Apps actualizadas.",
                    Toast.LENGTH_SHORT
                ).show()
                refreshUi()
            }
            .setNeutralButton("Todas") { _, _ ->
                ReplyStore.saveRuleApps(this, rule.id, emptySet())
                Toast.makeText(this, "Ahora aplica a todas las apps.", Toast.LENGTH_SHORT).show()
                refreshUi()
            }
            .setNegativeButton("Cancelar", null)
            .show()
    }

    private fun showRulesByAppPicker() {
        val labels = supportedApps.map { it.second }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("Elegir app para configurar reglas")
            .setItems(labels) { _, which ->
                val (pkg, label) = supportedApps[which]
                showRulesForAppDialog(pkg, label)
            }
            .setNegativeButton("Cerrar", null)
            .show()
    }

    private fun showRulesForAppDialog(targetPkg: String, appLabel: String) {
        val cfg = ReplyStore.loadConfig(this)
        if (cfg.reglas.isEmpty()) {
            Toast.makeText(this, "Primero crea al menos una regla.", Toast.LENGTH_SHORT).show()
            return
        }
        val names = cfg.reglas.map { it.nombre }.toTypedArray()
        val checked = cfg.reglas.map { it.apps.isEmpty() || it.apps.contains(targetPkg) }.toBooleanArray()
        val allKnownPkgs = supportedApps.map { it.first }.toSet()

        AlertDialog.Builder(this)
            .setTitle("Reglas activas en $appLabel")
            .setMultiChoiceItems(names, checked) { _, which, isChecked ->
                checked[which] = isChecked
            }
            .setPositiveButton("Guardar") { _, _ ->
                for ((i, rule) in cfg.reglas.withIndex()) {
                    val current = if (rule.apps.isEmpty()) {
                        (allKnownPkgs + cfg.appsEscuchadas).toMutableSet()
                    } else {
                        rule.apps.filter { it != "__ninguna__" }.toMutableSet()
                    }
                    if (checked[i]) {
                        current.add(targetPkg)
                    } else {
                        current.remove(targetPkg)
                    }
                    val finalSet = if (allKnownPkgs.all { current.contains(it) }) {
                        emptySet()
                    } else if (current.isEmpty()) {
                        setOf("__ninguna__")
                    } else {
                        current
                    }
                    ReplyStore.saveRuleApps(this, rule.id, finalSet)
                }
                Toast.makeText(this, "Reglas actualizadas para $appLabel.", Toast.LENGTH_SHORT).show()
                refreshUi()
            }
            .setNegativeButton("Cancelar", null)
            .show()
    }

    private fun showBusinessDialog() {
        val cfg = ReplyStore.loadConfig(this)
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(10), dp(18), dp(6))
        }
        val ubicInput = dialogField("Ubicación", cfg.ubicacion)
        val contInput = dialogField("WhatsApp / Contacto", cfg.contacto)
        val horInput = dialogField("Horario", cfg.horario, 2)
        val envInput = dialogField("Envíos y entregas", cfg.envios, 2)
        val respInput = dialogField("Mensaje de respaldo", cfg.mensajeRespaldo, 2)

        box.addView(dialogLabel("Ubicación ({ubicacion}):"))
        box.addView(ubicInput)
        box.addView(dialogLabel("Contacto ({contacto}):"))
        box.addView(contInput)
        box.addView(dialogLabel("Horario ({horario}):"))
        box.addView(horInput)
        box.addView(dialogLabel("Envíos ({envios}):"))
        box.addView(envInput)
        box.addView(dialogLabel("Mensaje si ninguna regla coincide:"))
        box.addView(respInput)

        val scroll = ScrollView(this).apply { addView(box) }
        AlertDialog.Builder(this)
            .setTitle("Datos del negocio")
            .setView(scroll)
            .setPositiveButton("Guardar") { _, _ ->
                ReplyStore.saveBusinessInfo(
                    this,
                    ubicInput.text.toString(),
                    contInput.text.toString(),
                    horInput.text.toString(),
                    envInput.text.toString(),
                    respInput.text.toString()
                )
                Toast.makeText(this, "Datos actualizados.", Toast.LENGTH_SHORT).show()
                refreshUi()
            }
            .setNegativeButton("Cancelar", null)
            .show()
    }

    private fun showSecurityDialog() {
        val cfg = ReplyStore.loadConfig(this)
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(10), dp(18), dp(6))
        }
        val minInput = dialogField("Ej. 5", cfg.pausaMinSeg.toString()).apply {
            inputType = android.text.InputType.TYPE_CLASS_NUMBER
        }
        val maxInput = dialogField("Ej. 12", cfg.pausaMaxSeg.toString()).apply {
            inputType = android.text.InputType.TYPE_CLASS_NUMBER
        }
        val hourLimitInput = dialogField("Ej. 30", cfg.maxPorHora.toString()).apply {
            inputType = android.text.InputType.TYPE_CLASS_NUMBER
        }
        val cooldownInput = dialogField("Ej. 120", cfg.cooldownChatSeg.toString()).apply {
            inputType = android.text.InputType.TYPE_CLASS_NUMBER
        }
        val skipShortSwitch = Switch(this).apply {
            text = "Omitir agradecimientos cortos (ok, gracias, 👍)"
            setTextColor(textPrimary)
            isChecked = cfg.omitirAgradecimientosCortos
            setPadding(0, dp(4), 0, dp(8))
        }
        val quietSwitch = Switch(this).apply {
            text = "Activar horario de silencio"
            setTextColor(textPrimary)
            isChecked = cfg.silencioActivo
            setPadding(0, dp(4), 0, dp(6))
        }
        val quietStartInput = dialogField("Hora inicio (0–23), ej. 22", cfg.silencioInicioHora.toString()).apply {
            inputType = android.text.InputType.TYPE_CLASS_NUMBER
        }
        val quietEndInput = dialogField("Hora fin (0–23), ej. 7", cfg.silencioFinHora.toString()).apply {
            inputType = android.text.InputType.TYPE_CLASS_NUMBER
        }

        val supportedApps = listOf(
            "com.facebook.orca" to "Facebook Messenger",
            "com.facebook.mlite" to "Messenger Lite",
            "com.whatsapp" to "WhatsApp",
            "com.whatsapp.w4b" to "WhatsApp Business"
        )
        val appChecks = supportedApps.map { (pkg, label) ->
            pkg to CheckBox(this).apply {
                text = label
                setTextColor(textPrimary)
                isChecked = cfg.appsEscuchadas.contains(pkg)
            }
        }

        box.addView(dialogLabel("Pausa mínima antes de responder (seg):"))
        box.addView(minInput)
        box.addView(dialogLabel("Pausa máxima antes de responder (seg):"))
        box.addView(maxInput)
        box.addView(dialogLabel("Límite máximo de respuestas por hora:"))
        box.addView(hourLimitInput)
        box.addView(dialogLabel("Espera mínima entre respuestas al mismo chat (seg):"))
        box.addView(cooldownInput)
        box.addView(skipShortSwitch)
        box.addView(quietSwitch)
        box.addView(dialogLabel("Silencio desde las (hora 0–23):"))
        box.addView(quietStartInput)
        box.addView(dialogLabel("Silencio hasta las (hora 0–23):"))
        box.addView(quietEndInput)
        box.addView(dialogLabel("Apps a escuchar:"))
        for ((_, cb) in appChecks) {
            box.addView(cb)
        }

        val scroll = ScrollView(this).apply { addView(box) }
        AlertDialog.Builder(this)
            .setTitle("Seguridad, silencio y apps")
            .setView(scroll)
            .setPositiveButton("Guardar") { _, _ ->
                val selectedApps = appChecks.filter { it.second.isChecked }.map { it.first }.toSet()
                if (selectedApps.isEmpty()) {
                    Toast.makeText(this, "Selecciona al menos una app.", Toast.LENGTH_SHORT).show()
                    return@setPositiveButton
                }
                ReplyStore.saveSecuritySettings(
                    ctx = this,
                    pausaMinSeg = minInput.text.toString().toIntOrNull() ?: cfg.pausaMinSeg,
                    pausaMaxSeg = maxInput.text.toString().toIntOrNull() ?: cfg.pausaMaxSeg,
                    maxPorHora = hourLimitInput.text.toString().toIntOrNull() ?: cfg.maxPorHora,
                    cooldownChatSeg = cooldownInput.text.toString().toIntOrNull() ?: cfg.cooldownChatSeg,
                    omitirAgradecimientosCortos = skipShortSwitch.isChecked,
                    silencioActivo = quietSwitch.isChecked,
                    silencioInicioHora = quietStartInput.text.toString().toIntOrNull() ?: cfg.silencioInicioHora,
                    silencioFinHora = quietEndInput.text.toString().toIntOrNull() ?: cfg.silencioFinHora,
                    appsEscuchadas = selectedApps
                )
                Toast.makeText(this, "Configuración guardada.", Toast.LENGTH_SHORT).show()
                refreshUi()
            }
            .setNegativeButton("Cancelar", null)
            .show()
    }
}
