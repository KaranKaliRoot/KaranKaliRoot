package com.agentdroid.runtime

import org.json.JSONArray
import org.json.JSONObject

/**
 * Envelope for a command sent from HTTP handler to the Robolectric thread.
 */
data class CommandEnvelope(
    val step: Long,
    val type: String, // "ui-tree", "click", "type", "scroll", "back", "advance-time", "crashes-and-logs", "shutdown"
    val payload: JSONObject,
    val future: java.util.concurrent.CompletableFuture<CommandResponse>
)

/**
 * Response from executing a command on the Robolectric thread.
 */
data class CommandResponse(
    val status: String, // "ok", "crashed", "error", "shutdown"
    val step: Long,
    val payload: JSONObject?,
    val crash: CrashInfo? = null,
    val logs: List<LogEntry> = emptyList()
) {
    fun toJson(): JSONObject {
        val json = JSONObject()
        json.put("status", status)
        json.put("step", step)
        if (payload != null) json.put("payload", payload)
        if (crash != null) json.put("crash", crash.toJson())
        if (logs.isNotEmpty()) json.put("logs", JSONArray(logs.map { it.toJson() }))
        return json
    }
}

/**
 * Information about a captured crash.
 */
data class CrashInfo(
    val step: Long,
    val triggerAction: String,
    val exceptionClass: String,
    val message: String,
    val appStackFrames: List<String>,
    val fullStackTrace: String,
    val lastUiTree: JSONObject?
) {
    fun toJson(): JSONObject {
        val json = JSONObject()
        json.put("step", step)
        json.put("triggerAction", triggerAction)
        json.put("exceptionClass", exceptionClass)
        json.put("message", message)
        json.put("appStackFrames", JSONArray(appStackFrames))
        json.put("fullStackTrace", fullStackTrace)
        if (lastUiTree != null) json.put("lastUiTree", lastUiTree)
        return json
    }
}

/**
 * A log entry from ShadowLog.
 */
data class LogEntry(
    val step: Long,
    val tag: String,
    val level: String, // "VERBOSE", "DEBUG", "INFO", "WARN", "ERROR", "ASSERT"
    val message: String
) {
    fun toJson(): JSONObject {
        val json = JSONObject()
        json.put("step", step)
        json.put("tag", tag)
        json.put("level", level)
        json.put("message", message)
        return json
    }
}

/**
 * Compact UI node representation.
 */
data class UiNode(
    val nodeId: String,
    val role: String,
    val text: String?,
    val contentDescription: String?,
    val testTag: String?,
    val enabled: Boolean,
    val checked: Boolean?,
    val clickable: Boolean,
    val editable: Boolean,
    val actions: List<String>
) {
    fun toJson(): JSONObject {
        val json = JSONObject()
        json.put("nodeId", nodeId)
        json.put("role", role)
        json.put("text", text)
        json.put("contentDescription", contentDescription)
        json.put("testTag", testTag)
        json.put("enabled", enabled)
        json.put("checked", checked)
        json.put("clickable", clickable)
        json.put("editable", editable)
        json.put("actions", JSONArray(actions))
        return json
    }
}

/**
 * Full UI tree response.
 */
data class UiTree(
    val step: Long,
    val nodes: List<UiNode>,
    val screenName: String?
) {
    fun toJson(): JSONObject {
        val json = JSONObject()
        json.put("step", step)
        json.put("nodes", JSONArray(nodes.map { it.toJson() }))
        json.put("screenName", screenName)
        return json
    }
}
