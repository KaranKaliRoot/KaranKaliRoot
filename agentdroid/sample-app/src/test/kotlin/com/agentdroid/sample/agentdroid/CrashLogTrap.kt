package com.agentdroid.sample.agentdroid

import android.util.Log
import com.agentdroid.runtime.CrashInfo
import com.agentdroid.runtime.LogEntry
import com.agentdroid.runtime.UiTree
import org.robolectric.shadows.ShadowLog
import java.io.PrintWriter
import java.io.StringWriter
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicLong

/**
 * Traps unhandled crashes and logs during action execution.
 */
class CrashLogTrap {

    sealed class Result<out T> {
        data class Success<out T>(val value: T) : Result<T>()
        data class Failure(val crash: CrashInfo) : Result<Nothing>()
    }

    private val crashes = ConcurrentLinkedQueue<CrashInfo>()
    private val logs = ConcurrentLinkedQueue<LogEntry>()
    private var stepCounter = AtomicLong(0)
    private var lastUiTree: UiTree? = null
    private var defaultUncaughtHandler: Thread.UncaughtExceptionHandler? = null

    init {
        setupUncaughtExceptionHandler()
    }

    private fun setupUncaughtExceptionHandler() {
        defaultUncaughtHandler = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            val crashInfo = buildCrashInfo(-1, "uncaught_exception", throwable)
            crashes.add(crashInfo)
            Log.e("CrashLogTrap", "Uncaught exception trapped in thread ${thread.name}", throwable)
        }
    }

    /**
     * Executes a block and traps any exception as a CrashInfo.
     */
    fun <T> executeAndCapture(step: Long, actionName: String, block: () -> T): Result<T> {
        return try {
            val result = block()
            Result.Success(result)
        } catch (t: Throwable) {
            val crashInfo = buildCrashInfo(step, actionName, t)
            crashes.add(crashInfo)
            Result.Failure(crashInfo)
        }
    }

    /**
     * Updates the last known UI tree for crash reporting.
     */
    fun updateLastUiTree(tree: UiTree) {
        this.lastUiTree = tree
    }

    private fun buildCrashInfo(step: Long, actionName: String, throwable: Throwable): CrashInfo {
        val sw = StringWriter()
        throwable.printStackTrace(PrintWriter(sw))
        val fullStack = sw.toString()

        val appFrames = throwable.stackTrace
            .filter { it.className.startsWith("com.agentdroid") }
            .map { "${it.className}.${it.methodName}(${it.fileName}:${it.lineNumber})" }

        return CrashInfo(
            step = step,
            triggerAction = actionName,
            exceptionClass = throwable.javaClass.name,
            message = throwable.message ?: "No error message",
            appStackFrames = appFrames,
            fullStackTrace = fullStack,
            lastUiTree = lastUiTree?.toJson()
        )
    }

    /**
     * Capture logs from ShadowLog since a given step.
     */
    fun captureLogsSince(startStep: Long, currentStep: Long): List<LogEntry> {
        val shadowLogs = ShadowLog.getLogs()
        val newLogs = mutableListOf<LogEntry>()

        for (log in shadowLogs) {
            val levelStr = when (log.type) {
                android.util.Log.VERBOSE -> "VERBOSE"
                android.util.Log.DEBUG -> "DEBUG"
                android.util.Log.INFO -> "INFO"
                android.util.Log.WARN -> "WARN"
                android.util.Log.ERROR -> "ERROR"
                android.util.Log.ASSERT -> "ASSERT"
                else -> "UNKNOWN"
            }
            val entry = LogEntry(
                step = currentStep,
                tag = log.tag ?: "UNKNOWN",
                level = levelStr,
                message = log.msg ?: ""
            )
            newLogs.add(entry)
        }

        logs.addAll(newLogs)
        return newLogs
    }

    /**
     * Get all crashes since a specific step.
     */
    fun getCrashesSince(sinceStep: Long): List<CrashInfo> {
        return crashes.filter { it.step >= sinceStep }
    }

    /**
     * Get all logs since a specific step.
     */
    fun getLogsSince(sinceStep: Long): List<LogEntry> {
        return logs.filter { it.step >= sinceStep }
    }

    /**
     * Resets default exception handler on tear down.
     */
    fun restoreDefaultHandler() {
        if (defaultUncaughtHandler != null) {
            Thread.setDefaultUncaughtExceptionHandler(defaultUncaughtHandler)
        }
    }
}
