package com.agentdroid.sample.agentdroid

import android.app.Activity
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.compose.ui.test.junit4.ComposeTestRule
import com.agentdroid.runtime.CommandEnvelope
import com.agentdroid.runtime.CommandResponse
import com.agentdroid.sample.agentdroid.ActionDispatcher
import com.agentdroid.sample.agentdroid.CrashLogTrap
import com.agentdroid.sample.agentdroid.UiTreeWalker
import org.json.JSONObject
import org.robolectric.annotation.LooperMode
import org.robolectric.shadows.ShadowLooper
import java.lang.reflect.Method
import java.net.InetSocketAddress
import java.nio.charset.StandardCharsets
import java.util.concurrent.CompletableFuture
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Main AgentDroid session that runs a headless Android session with HTTP bridge.
 * Uses a thread-safe command queue: HTTP handlers enqueue commands, the JUnit test thread executes them.
 *
 * The composeRule must be provided by the JUnit test class as a @get:Rule so that
 * ActivityScenarioRule is properly applied and Compose test hooks are initialized.
 * The activityProvider lambda returns the Activity from composeRule.activity.
 *
 * IMPORTANT: Uses Java's built-in com.sun.net.httpserver.HttpServer via reflection
 * to avoid the keep-alive deadlock with Node fetch(). The hand-rolled ServerSocket HTTP
 * reader would deadlock when Node's fetch() uses HTTP/1.1 keep-alive with
 * chunked transfer encoding. HttpServer handles this correctly.
 * Reflection is used because HttpServer is in jdk.httpserver module which is not
 * exported at compile time.
 */
class AgentDroidSession(
    private val composeRule: ComposeTestRule,
    private val activityProvider: () -> Activity,
    private val port: Int = 0
) {

    private val TAG = "AgentDroidSession"
    private val commandQueue = LinkedBlockingQueue<CommandEnvelope>()
    private val stepCounter = AtomicLong(0)
    private val isRunning = AtomicBoolean(false)
    private var httpServer: Any? = null
    private var actualPort: Int = 0

    // Reflection holders for HttpServer
    private var httpServerClass: Class<*>? = null
    private var createMethod: Method? = null
    private var createContextMethod: Method? = null
    private var setExecutorMethod: Method? = null
    private var startMethod: Method? = null
    private var getAddressMethod: Method? = null
    private var stopMethod: Method? = null
    private var httpExchangeClass: Class<*>? = null
    private var requestBodyMethod: Method? = null
    private var requestMethodMethod: Method? = null
    private var requestURIMethod: Method? = null
    private var responseHeadersMethod: Method? = null
    private var sendResponseHeadersMethod: Method? = null
    private var responseBodyMethod: Method? = null
    private var closeMethod: Method? = null

    // Action dispatcher for executing UI actions
    private lateinit var actionDispatcher: ActionDispatcher
    private lateinit var uiTreeWalker: UiTreeWalker
    private lateinit var crashLogTrap: CrashLogTrap

    // Activity accessed from the test thread only
    private var activity: Activity? = null

    init {
        initHttpServerReflection()
    }

    private fun initHttpServerReflection() {
        try {
            val hsc = Class.forName("com.sun.net.httpserver.HttpServer")
            httpServerClass = hsc
            createMethod = hsc.getMethod("create", InetSocketAddress::class.java, Int::class.java)
            val handlerClass = Class.forName("com.sun.net.httpserver.HttpHandler")
            createContextMethod = hsc.getMethod("createContext", String::class.java, handlerClass)
            setExecutorMethod = hsc.getMethod("setExecutor", java.util.concurrent.Executor::class.java)
            startMethod = hsc.getMethod("start")
            getAddressMethod = hsc.getMethod("getAddress")
            stopMethod = hsc.getMethod("stop", Int::class.java)

            val hec = Class.forName("com.sun.net.httpserver.HttpExchange")
            httpExchangeClass = hec
            requestBodyMethod = hec.getMethod("getRequestBody")
            requestMethodMethod = hec.getMethod("getRequestMethod")
            requestURIMethod = hec.getMethod("getRequestURI")
            responseHeadersMethod = hec.getMethod("getResponseHeaders")
            sendResponseHeadersMethod = hec.getMethod("sendResponseHeaders", Int::class.java, Long::class.java)
            responseBodyMethod = hec.getMethod("getResponseBody")
            closeMethod = hec.getMethod("close")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to initialize HttpServer reflection", e)
        }
    }

    /**
     * Starts the AgentDroid session.
     * This must be called from a JUnit @Test method (Robolectric thread) after composeRule
     * has been initialized by JUnit (which applies ActivityScenarioRule).
     * @return The actual port the server is bound to
     */
    @LooperMode(LooperMode.Mode.PAUSED)
    fun start(): Int {
        if (isRunning.getAndSet(true)) {
            throw IllegalStateException("Session already started")
        }

        Log.i(TAG, "Starting AgentDroid session")

        // Get activity from the provider - ActivityScenarioRule already initialized it
        activity = activityProvider()

        // Wait for UI to be fully composed and idle before starting
        composeRule.waitForIdle()
        ShadowLooper.idleMainLooper()

        // Initialize dispatchers - the activity is already managed by ActivityScenarioRule,
        // so we must NOT create a second ActivityController to avoid "Base context already set"
        uiTreeWalker = UiTreeWalker(composeRule as AndroidComposeTestRule<*, *>, activity!!)
        crashLogTrap = CrashLogTrap()
        actionDispatcher = ActionDispatcher(
            composeRule as AndroidComposeTestRule<*, *>,
            uiTreeWalker,
            crashLogTrap,
            activity!!,
            /* activityController */ null
        )

        // Start HTTP server using Java's built-in HttpServer via reflection (fixes keep-alive deadlock)
        startHttpServer()

        // Signal ready
        println("AGENTDROID_READY port=$actualPort")
        System.out.flush()

        // Run the command processing loop
        runCommandLoop()

        return actualPort
    }

    private fun startHttpServer() {
        try {
            val hsc = httpServerClass
            val cm = createMethod
            val ccm = createContextMethod
            val sem = setExecutorMethod
            val sm = startMethod
            val gam = getAddressMethod
            if (hsc == null || cm == null || ccm == null || sem == null || sm == null || gam == null) {
                Log.e(TAG, "HttpServer reflection not initialized")
                return
            }

            httpServer = cm.invoke(null, InetSocketAddress("127.0.0.1", port), 0)

            // Create HttpHandler via anonymous class using reflection
            val handlerClass = Class.forName("com.sun.net.httpserver.HttpHandler")
            val handler = java.lang.reflect.Proxy.newProxyInstance(
                handlerClass.classLoader,
                arrayOf(handlerClass),
                { _, _, args ->
                    if (args.size > 0) {
                        handleHttpExchange(args[0])
                    }
                    null
                }
            )

            ccm.invoke(httpServer, "/", handler)
            sem.invoke(httpServer, null) // creates a new thread per request
            sm.invoke(httpServer)
            val address = gam.invoke(httpServer) as InetSocketAddress
            actualPort = address.port
            println("[AgentDroid] HttpServer started on port $actualPort")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start HttpServer", e)
        }
    }

    @Suppress("UNUSED_PARAMETER")
    private fun handleHttpExchange(exchange: Any) {
        val startTime = System.currentTimeMillis()
        try {
            // Read request body cleanly via exchange.requestBody (avoids keep-alive deadlock)
            val rbm = requestBodyMethod
            val rmm = requestMethodMethod
            val rum = requestURIMethod
            val rhm = responseHeadersMethod
            val srhm = sendResponseHeadersMethod
            val rbm2 = responseBodyMethod
            val cm = closeMethod

            if (rbm == null || rmm == null || rum == null || rhm == null || srhm == null || rbm2 == null || cm == null) {
                Log.e(TAG, "HttpExchange reflection not initialized")
                return
            }

            val requestBody = rbm.invoke(exchange) as java.io.InputStream
            val bodyBytes = requestBody.readBytes().toString(StandardCharsets.UTF_8)
            val requestMethod = rmm.invoke(exchange) as String
            val requestURI = rum.invoke(exchange) as java.net.URI

            // Parse the path and query params
            val pathWithoutQuery = requestURI.path
            val queryParams = mutableMapOf<String, String>()
            val query = requestURI.query
            if (query != null) {
                for (param in query.split("&")) {
                    val kv = param.split("=", limit = 2)
                    if (kv.size == 2) {
                        queryParams[kv[0]] = java.net.URLDecoder.decode(kv[1], "UTF-8")
                    }
                }
            }

            // Parse payload as JSONObject
            val payload = JSONObject()
            if (bodyBytes.isNotEmpty()) {
                try {
                    val json = JSONObject(bodyBytes)
                    val keys = json.keys()
                    while (keys.hasNext()) {
                        val key = keys.next()
                        payload.put(key, json.get(key))
                    }
                } catch (e: Exception) {
                    // Ignore parse errors - payload stays empty
                }
            }
            // Add query params to payload
            for ((k, v) in queryParams) {
                payload.put(k, v)
            }

            val step = stepCounter.incrementAndGet()
            val future = CompletableFuture<CommandResponse>()

            val endpoint = pathWithoutQuery.substring(1)
            val envelope = CommandEnvelope(step, endpoint, payload, future)
            commandQueue.put(envelope)

            // Wait for response with timeout (30s max for ui-tree, 15s for others) - no request can hang past timeout
            val timeout = if (envelope.type == "ui-tree") 30 else 15
            try {
                val response = future.get(timeout.toLong(), TimeUnit.SECONDS)

                // Build JSON response
                val json = response.toJson()
                val jsonBytes = json.toString().toByteArray(StandardCharsets.UTF_8)

                // Always set Content-Type and send response
                val responseHeaders = rhm.invoke(exchange) as java.util.Map<*, *>
                val list = java.util.Collections.singletonList("application/json; charset=UTF-8") as java.util.List<String>
                (responseHeaders as java.util.Map<String, java.util.List<String>>).put("Content-Type", list)
                srhm.invoke(exchange, 200, jsonBytes.size.toLong())
                val responseBody = rbm2.invoke(exchange) as java.io.OutputStream
                responseBody.write(jsonBytes)
                cm.invoke(exchange)

                val elapsed = System.currentTimeMillis() - startTime
                if (envelope.type == "type") {
                    println("[AgentDroid] type_text response sent in ${elapsed}ms (status=${response.status})")
                } else {
                    println("[AgentDroid] $requestMethod $pathWithoutQuery completed in ${elapsed}ms (status=${response.status})")
                }
            } catch (e: java.util.concurrent.TimeoutException) {
                val timeout = if (envelope.type == "ui-tree") 30 else 15
                println("[AgentDroid][ERROR] ${envelope.type} future TIMEOUT after ${timeout}s! step=${envelope.step}")
                // Send timeout error response
                val json = JSONObject().put("error", "Command timeout after ${timeout}s")
                val jsonBytes = json.toString().toByteArray(StandardCharsets.UTF_8)
                val responseHeaders = rhm.invoke(exchange) as java.util.Map<*, *>
                val list = java.util.Collections.singletonList("application/json; charset=UTF-8") as java.util.List<String>
                (responseHeaders as java.util.Map<String, java.util.List<String>>).put("Content-Type", list)
                srhm.invoke(exchange, 504, jsonBytes.size.toLong())
                val responseBody = rbm2.invoke(exchange) as java.io.OutputStream
                responseBody.write(jsonBytes)
                cm.invoke(exchange)
            }
        } catch (e: Exception) {
            println("[AgentDroid][ERROR] Error handling HTTP exchange: ${e.message}")
            e.printStackTrace()
            try {
                val rhm = responseHeadersMethod
                val srhm = sendResponseHeadersMethod
                val rbm2 = responseBodyMethod
                val cm = closeMethod
                if (rhm != null && srhm != null && rbm2 != null && cm != null) {
                    val json = JSONObject().put("error", "Internal server error")
                    val jsonBytes = json.toString().toByteArray(StandardCharsets.UTF_8)
                    val responseHeaders = rhm.invoke(exchange) as java.util.Map<*, *>
                    val list = java.util.Collections.singletonList("application/json; charset=UTF-8") as java.util.List<String>
                    (responseHeaders as java.util.Map<String, java.util.List<String>>).put("Content-Type", list)
                    srhm.invoke(exchange, 500, jsonBytes.size.toLong())
                    val responseBody = rbm2.invoke(exchange) as java.io.OutputStream
                    responseBody.write(jsonBytes)
                    cm.invoke(exchange)
                }
            } catch (e2: Exception) {
                // ignore
            }
        }
    }

    private fun runCommandLoop() {
        while (isRunning.get()) {
            try {
                val envelope = commandQueue.poll(100, TimeUnit.MILLISECONDS)
                if (envelope != null) {
                    println("[AgentDroid] Executing command: ${envelope.type} (step=${envelope.step}) at ${System.currentTimeMillis()}")
                    // Execute the command on this thread (Robolectric thread)
                    val response = executeCommand(envelope)
                    println("[AgentDroid] Command executed, completing future for ${envelope.type}")
                    envelope.future.complete(response)
                    println("[AgentDroid] Command ${envelope.type} completed (status=${response.status}) at ${System.currentTimeMillis()}")
                }
            } catch (e: InterruptedException) {
                Thread.currentThread().interrupt()
                break
            } catch (e: Exception) {
                Log.e(TAG, "Error in command loop", e)
            }
        }

        // Cleanup
        try {
            stopMethod?.invoke(httpServer, 0)
        } catch (e: Exception) {
            Log.e(TAG, "Error stopping HttpServer", e)
        }
        Log.i(TAG, "Command loop ended, server stopped")
    }

    private fun executeCommand(envelope: CommandEnvelope): CommandResponse {
        val response = when (envelope.type) {
            "ui-tree" -> actionDispatcher.executeUiTree(
                envelope.payload.optBoolean("unmerged", false),
                envelope.step
            )
            "click" -> actionDispatcher.executeClick(envelope.payload, envelope.step)
            "type" -> actionDispatcher.executeType(envelope.payload, envelope.step)
            "scroll" -> actionDispatcher.executeScroll(envelope.payload, envelope.step)
            "back" -> actionDispatcher.executeBack(envelope.step)
            "advance-time" -> actionDispatcher.executeAdvanceTime(envelope.payload, envelope.step)
            "crashes-and-logs" -> actionDispatcher.executeCrashesAndLogs(
                envelope.payload.optLong("since_step", 0),
                envelope.step
            )
            "shutdown" -> {
                isRunning.set(false)
                CommandResponse("shutdown", envelope.step, JSONObject())
            }
            else -> CommandResponse("error", envelope.step, JSONObject().put("error", "Unknown endpoint: ${envelope.type}"))
        }

        // Log error/crashed responses for debugging (println so it appears in Robolectric stdout)
        if (response.status == "error" || response.status == "crashed") {
            val errorDetail = response.payload?.optString("error") ?: response.crash?.message ?: "Unknown error"
            println("[AgentDroid][ERROR] Command ${envelope.type} (step=${envelope.step}) returned ${response.status}: $errorDetail")
        }

        return response
    }

    /**
     * Stops the session gracefully.
     */
    fun shutdown() {
        isRunning.set(false)
        try {
            stopMethod?.invoke(httpServer, 0)
        } catch (e: Exception) {
            Log.e(TAG, "Error stopping HttpServer", e)
        }
        Log.i(TAG, "Command loop ended, server stopped")
    }
}