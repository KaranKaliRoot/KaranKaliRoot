package com.agentdroid.sample

import android.app.Activity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import com.agentdroid.sample.agentdroid.AgentDroidSession
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.LooperMode
import org.robolectric.annotation.Config
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Blocking daemon entry point for MCP Server integration.
 *
 * - Declared as @get:Rule val composeRule so JUnit applies ActivityScenarioRule
 * - @Test fun runDaemon() starts AgentDroidSession, prints AGENTDROID_READY port=<N>
 *   flushed to stdout, and blocks until POST /shutdown is received via HTTP.
 *
 * This is the REAL daemon entry point that mcp-server's start_session() spawns.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@LooperMode(LooperMode.Mode.PAUSED)
class AgentDroidDaemonTest {

    @get:Rule
    val composeRule = createAndroidComposeRule<MainActivity>()

    @Test
    fun runDaemon() {
        // Start the AgentDroidSession
        // activityProvider returns the activity from composeRule's ActivityScenarioRule
        val session = AgentDroidSession(composeRule, { composeRule.activity as Activity })
        val port = session.start()

        // Print ready signal flushed to stdout
        // This is how mcp-server's start_session() watches for daemon readiness
        println("AGENTDROID_READY port=$port")
        System.out.flush()

        // Block until POST /shutdown is received via HTTP
        // The mcp-server sends POST /shutdown to the daemon's HTTP endpoint
        // The session's command loop will exit when the shutdown command completes
        // or we can wait here actively

        // Keep the test running - it will block on the session's command loop
        // The session processes HTTP requests including /shutdown
        // When /shutdown is received, session.shutdown() is called and the test ends
        //
        // We yield control periodically so the test framework can process things
        // The actual blocking happens via the HTTP command loop in AgentDroidSession
        while (true) {
            // Sleep and yield - the session's command loop processes HTTP requests
            Thread.sleep(1000)
        }
    }
}