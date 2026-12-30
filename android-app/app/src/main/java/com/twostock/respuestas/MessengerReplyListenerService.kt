package com.twostock.respuestas

import android.app.Notification
import android.app.PendingIntent
import android.app.Person
import android.app.RemoteInput
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.security.MessageDigest
import java.util.Collections
import java.util.LinkedHashMap
import kotlin.random.Random

class MessengerReplyListenerService : NotificationListenerService() {

    private val handler = Handler(Looper.getMainLooper())

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return
        if (!ReplyStore.isServiceActive(this)) return

        val pkg = sbn.packageName ?: return
        val config = ReplyStore.loadConfig(this)
        if (!config.appsEscuchadas.contains(pkg)) return

        val notification = sbn.notification ?: return
        if ((notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return

        val extras = notification.extras
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
            extras != null &&
            extras.getBoolean(Notification.EXTRA_IS_GROUP_CONVERSATION, false)
        ) {
            return
        }

        val (sender, incomingText, isFromSelf) = extractSenderAndMessage(notification)
        if (isFromSelf || sender.isBlank() || incomingText.isBlank()) return
        if (isSystemNotice(incomingText)) return

        val senderKey = ReplyEngine.normalize(sender)

        // Cache notification contentIntent so tapping an activity item opens that exact chat
        notification.contentIntent?.let { ci ->
            cacheChatIntent(pkg, senderKey, ci)
        }

        val msgHash = sha1("$pkg|$senderKey|${ReplyEngine.normalize(incomingText)}")
        if (ReplyStore.wasRecentlyProcessed(this, msgHash)) return
        ReplyStore.markHashProcessed(this, msgHash)

        if (ReplyStore.isChatIgnored(config, sender)) {
            ReplyStore.appendActivity(
                this,
                sender,
                incomingText,
                "",
                "Omitido (chat ignorado)",
                true,
                pkg,
                senderKey
            )
            notifyUiUpdated()
            return
        }

        val replyAction = findReplyAction(notification)
        if (replyAction == null) {
            ReplyStore.appendActivity(
                this,
                sender,
                incomingText,
                "",
                "Sin botón de respuesta directa",
                true,
                pkg,
                senderKey
            )
            notifyUiUpdated()
            return
        }

        if (ReplyEngine.isQuietHoursActive(config)) {
            ReplyStore.appendActivity(
                this,
                sender,
                incomingText,
                "",
                "Omitido (horario de silencio)",
                true,
                pkg,
                senderKey
            )
            notifyUiUpdated()
            return
        }

        if (config.maxPorHora > 0 && ReplyStore.getRecentHourCount(this) >= config.maxPorHora) {
            ReplyStore.appendActivity(
                this,
                sender,
                incomingText,
                "",
                "Omitido (límite por hora)",
                true,
                pkg,
                senderKey
            )
            notifyUiUpdated()
            return
        }

        if (ReplyStore.isSenderInCooldown(this, senderKey, config.cooldownChatSeg)) {
            ReplyStore.appendActivity(
                this,
                sender,
                incomingText,
                "",
                "Omitido (enfriamiento)",
                true,
                pkg,
                senderKey
            )
            notifyUiUpdated()
            return
        }

        val evaluation = ReplyEngine.evaluate(incomingText, config, pkg)
        if (evaluation.skipped || evaluation.reply.isBlank()) {
            ReplyStore.appendActivity(
                this,
                sender,
                incomingText,
                "",
                evaluation.ruleName,
                true,
                pkg,
                senderKey
            )
            notifyUiUpdated()
            return
        }

        val delayMinMs = config.pausaMinSeg.coerceAtLeast(1) * 1000L
        val delayMaxMs = config.pausaMaxSeg.coerceAtLeast(config.pausaMinSeg) * 1000L
        val delayMs = if (delayMaxMs > delayMinMs) {
            Random.nextLong(delayMinMs, delayMaxMs + 1L)
        } else {
            delayMinMs
        }

        handler.postDelayed({
            if (!ReplyStore.isServiceActive(this)) return@postDelayed
            val latest = ReplyStore.loadConfig(this)
            if (ReplyStore.isChatIgnored(latest, sender)) return@postDelayed
            if (ReplyEngine.isQuietHoursActive(latest)) return@postDelayed
            if (ReplyStore.isSenderInCooldown(this, senderKey, latest.cooldownChatSeg)) return@postDelayed
            if (latest.maxPorHora > 0 && ReplyStore.getRecentHourCount(this) >= latest.maxPorHora) {
                return@postDelayed
            }
            val sent = sendRemoteReply(replyAction, evaluation.reply)
            if (sent) {
                ReplyStore.recordSentTimestamp(this)
                ReplyStore.markSenderCooldown(this, senderKey)
                ReplyStore.appendActivity(
                    this,
                    sender,
                    incomingText,
                    evaluation.reply,
                    evaluation.ruleName,
                    false,
                    pkg,
                    senderKey
                )
            } else {
                ReplyStore.appendActivity(
                    this,
                    sender,
                    incomingText,
                    "",
                    "Error al enviar vía notificación",
                    true,
                    pkg,
                    senderKey
                )
            }
            notifyUiUpdated()
        }, delayMs)
    }

    private data class ParsedNotification(
        val sender: String,
        val text: String,
        val isFromSelf: Boolean
    )

    private fun extractSenderAndMessage(notification: Notification): ParsedNotification {
        val extras = notification.extras ?: return ParsedNotification("", "", false)
        var sender = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
        var text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim().orEmpty()
        if (text.isEmpty()) {
            text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()
        }

        var isFromSelf = false
        val selfDisplay = extras.getCharSequence(Notification.EXTRA_SELF_DISPLAY_NAME)?.toString()?.trim().orEmpty()
        val selfPersonName = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            @Suppress("DEPRECATION")
            extras.getParcelable<Person>(Notification.EXTRA_MESSAGING_PERSON)?.name?.toString()?.trim().orEmpty()
        } else {
            ""
        }
        val selfNorms = listOf(selfDisplay, selfPersonName)
            .map { ReplyEngine.normalize(it) }
            .filter { it.isNotEmpty() }
            .toSet()

        @Suppress("DEPRECATION")
        val rawMessages = extras.getParcelableArray(Notification.EXTRA_MESSAGES)
        if (!rawMessages.isNullOrEmpty()) {
            val lastBundle = rawMessages.last() as? Bundle
            if (lastBundle != null) {
                val msgText = lastBundle.getCharSequence("text")?.toString()?.trim().orEmpty()
                val msgSender = lastBundle.getCharSequence("sender")?.toString()?.trim().orEmpty()
                val personName = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    @Suppress("DEPRECATION")
                    lastBundle.getParcelable<Person>("sender_person")?.name?.toString()?.trim().orEmpty()
                } else {
                    ""
                }
                val finalSender = personName.ifEmpty { msgSender }
                if (finalSender.isNotEmpty() && selfNorms.contains(ReplyEngine.normalize(finalSender))) {
                    isFromSelf = true
                }
                if (msgText.isNotEmpty()) text = msgText
                if (finalSender.isNotEmpty()) sender = finalSender
            }
        }

        return ParsedNotification(sender, text, isFromSelf)
    }

    private fun findReplyAction(notification: Notification): Notification.Action? {
        val candidates = mutableListOf<Notification.Action>()
        notification.actions?.let { candidates.addAll(it) }
        try {
            Notification.WearableExtender(notification).actions?.let { candidates.addAll(it) }
        } catch (_: Exception) {
        }

        val withInputs = candidates.filter { !it.remoteInputs.isNullOrEmpty() && it.actionIntent != null }
        if (withInputs.isEmpty()) return null

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            withInputs.firstOrNull { it.semanticAction == Notification.Action.SEMANTIC_ACTION_REPLY }
                ?.let { return it }
        }

        withInputs.firstOrNull { action ->
            val lbl = ReplyEngine.normalize(action.title?.toString().orEmpty())
            lbl.contains("responder") || lbl.contains("reply")
        }?.let { return it }

        return withInputs.first()
    }

    private fun sendRemoteReply(action: Notification.Action, replyText: String): Boolean {
        return try {
            val remoteInputs = action.remoteInputs ?: return false
            val replyIntent = Intent()
            val resultsBundle = Bundle()
            for (input in remoteInputs) {
                resultsBundle.putCharSequence(input.resultKey, replyText)
            }
            RemoteInput.addResultsToIntent(remoteInputs, replyIntent, resultsBundle)
            action.actionIntent.send(this, 0, replyIntent)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun isSystemNotice(text: String): Boolean {
        val norm = ReplyEngine.normalize(text)
        if (norm.isEmpty()) return true
        val prefixes = listOf(
            "enviaste un",
            "tu:",
            "you:",
            "you sent",
            "respondiste",
            "you replied",
            "activo ahora",
            "active now",
            "escribiendo",
            "typing",
            "llamada perdida",
            "missed call",
            "reacciono con",
            "reacted with",
            "le dio me gusta"
        )
        return prefixes.any { norm.startsWith(it) }
    }

    private fun sha1(input: String): String {
        val digest = MessageDigest.getInstance("SHA-1").digest(input.toByteArray(Charsets.UTF_8))
        return digest.take(8).joinToString("") { "%02x".format(it) }
    }

    private fun notifyUiUpdated() {
        sendBroadcast(Intent(ACTION_ACTIVITY_UPDATED).setPackage(packageName))
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    companion object {
        const val ACTION_ACTIVITY_UPDATED = "com.twostock.respuestas.ACTIVITY_UPDATED"
        private const val MAX_CACHED_CHATS = 100
        private val chatIntents: MutableMap<String, PendingIntent> = Collections.synchronizedMap(
            object : LinkedHashMap<String, PendingIntent>(64, 0.75f, true) {
                override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, PendingIntent>?): Boolean {
                    return size > MAX_CACHED_CHATS
                }
            }
        )

        private fun cacheChatIntent(pkg: String, senderKey: String, pendingIntent: PendingIntent) {
            if (senderKey.isBlank()) return
            chatIntents["$pkg|$senderKey"] = pendingIntent
        }

        fun getChatIntent(pkg: String, senderKey: String): PendingIntent? {
            if (senderKey.isBlank()) return null
            return chatIntents["$pkg|$senderKey"]
        }
    }
}
