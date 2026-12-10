package com.agentdroid.sample

import android.app.Activity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import com.agentdroid.sample.agentdroid.AgentDroidSession
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Rule
import org.junit.Test
import org.robolectric.annotation.Config
import org.robolectric.RobolectricTestRunner
import org.junit.runner.RunWith
import java.nio.charset.StandardCharsets

/**
 * End-to-end integration test for AgentDroid headless daemon.
 * Starts the AgentDroidSession against MainActivity and drives it via HTTP.
 *
 * Key: composeRule is declared as @get:Rule so JUnit applies ActivityScenarioRule
 * and initializes Compose test hooks. AgentDroidSession receives it via constructor.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class AgentDroidIntegrationTest {

    @get:Rule
    val composeRule = createAndroidComposeRule<MainActivity>()

    @Test
    fun fullEndToEndTest() {
        // Directly create and manage AgentDroidSession in the test method
        // Use explicit lambda for activityProvider
        val activityProvider: () -> Activity = { composeRule.activity as Activity }
        val session = AgentDroidSession(composeRule, activityProvider)
        val port = session.start()
        println("AgentDroid started on port $port")

        try {
            // 1. Fetch UI tree on Login screen
            val loginTree = fetchUiTree(port)
            println("Login screen UI tree: ${loginTree.toString(2)}")
            verifyLoginScreen(loginTree)

            // 2. Type username and password, click submit
            typeText(port, "username_field", "testuser")
            typeText(port, "password_field", "testpass")
            val listTree = clickNode(port, "login_button")
            println("List screen UI tree: ${listTree.toString(2)}")
            verifyListScreen(listTree)

            // 3. Add a note via type + click
            typeText(port, "new_note_field", "New Note from AgentDroid")
            val afterAddTree = clickNode(port, "add_note_button")
            println("After adding note: ${afterAddTree.toString(2)}")
            verifyNoteExists(afterAddTree, "New Note from AgentDroid")

            // 4. Click the intentional crash button
            val crashResponse = clickNodeExpectCrash(port, "crash_button")
            println("Crash response: ${crashResponse.toString(2)}")
            verifyCrashResponse(crashResponse)

            // 5. Verify daemon is still alive by fetching crashes and logs
            val crashesAndLogs = getCrashesAndLogs(port, 0)
            println("Crashes and logs: ${crashesAndLogs.toString(2)}")
            verifyCrashesAndLogs(crashesAndLogs)

            // 6. Test Settings screen - navigate back to List then to Settings
            // First go back to Login
            val backToLogin = pressBack(port)
            println("Back to login: ${backToLogin.toString(2)}")

            // Navigate to List again
            typeText(port, "username_field", "testuser2")
            typeText(port, "password_field", "testpass2")
            val listTree2 = clickNode(port, "login_button")
            println("List screen again: ${listTree2.toString(2)}")

            // Go to Settings
            val settingsTree = clickNode(port, "settings_button")
            println("Settings screen: ${settingsTree.toString(2)}")
            verifySettingsScreen(settingsTree)

            // 7. Toggle broken switch - verify it doesn't change (behavioral bug)
            val brokenSwitchBefore = findNode(settingsTree, "broken_switch")
            println("Broken switch before: $brokenSwitchBefore")

            val afterBrokenToggle = clickNode(port, "broken_switch")
            val brokenSwitchAfter = findNode(afterBrokenToggle, "broken_switch")
            println("Broken switch after: $brokenSwitchAfter")

            // Verify the switch state didn't change (intentional bug)
            assertSameSwitchState(brokenSwitchBefore, brokenSwitchAfter)

            // 8. Get final crashes and logs
            val finalCrashesAndLogs = getCrashesAndLogs(port, 0)
            println("Final crashes and logs: ${finalCrashesAndLogs.toString(2)}")

            // 9. Shutdown
            shutdown(port)
            println("Shutdown complete")

        } finally {
            session.shutdown()
        }
    }

    private fun fetchUiTree(port: Int, unmerged: Boolean = false): JSONObject {
        val payload = JSONObject().put("unmerged", unmerged)
        val response = post(port, "/ui-tree", payload)
        assertResponseOk(response)
        return response.getJSONObject("payload")
    }

    private fun clickNode(port: Int, testTag: String): JSONObject {
        val payload = JSONObject().put("testTag", testTag)
        val response = post(port, "/click", payload)
        assertResponseOk(response)
        return response.getJSONObject("payload")
    }

    private fun clickNodeExpectCrash(port: Int, testTag: String): JSONObject {
        val payload = JSONObject().put("testTag", testTag)
        val response = post(port, "/click", payload)
        // Crash returns status "crashed" but HTTP 200
        assertResponseStatus(response, "crashed")
        return response
    }

    private fun typeText(port: Int, testTag: String, input: String, replace: Boolean = true): JSONObject {
        val payload = JSONObject()
            .put("testTag", testTag)
            .put("input", input)
            .put("replace", replace)
        val response = post(port, "/type", payload)
        assertResponseOk(response)
        return response.getJSONObject("payload")
    }

    private fun pressBack(port: Int): JSONObject {
        val response = post(port, "/back", JSONObject())
        assertResponseOk(response)
        return response.getJSONObject("payload")
    }

    private fun getCrashesAndLogs(port: Int, sinceStep: Long): JSONObject {
        val payload = JSONObject().put("sinceStep", sinceStep)
        val response = post(port, "/crashes-and-logs", payload)
        assertResponseOk(response)
        return response.getJSONObject("payload")
    }

    private fun shutdown(port: Int) {
        val response = post(port, "/shutdown", JSONObject())
        assertResponseStatus(response, "shutdown")
    }

    private fun post(port: Int, path: String, payload: JSONObject): JSONObject {
        val url = "http://127.0.0.1:$port$path"
        val connection = java.net.URL(url).openConnection() as java.net.HttpURLConnection
        try {
            connection.requestMethod = "POST"
            connection.setRequestProperty("Content-Type", "application/json; charset=UTF-8")
            connection.doOutput = true
            connection.connectTimeout = 15000
            connection.readTimeout = 15000

            val outputBytes = payload.toString().toByteArray(StandardCharsets.UTF_8)
            connection.outputStream.write(outputBytes)
            connection.outputStream.flush()

            val responseCode = connection.responseCode
            val inputStream = if (responseCode in 200..299) {
                connection.inputStream
            } else {
                connection.errorStream ?: connection.inputStream
            }

            val responseText = inputStream.bufferedReader(StandardCharsets.UTF_8).use { it.readText() }
            return JSONObject(responseText)
        } finally {
            connection.disconnect()
        }
    }

    private fun assertResponseOk(response: JSONObject) {
        val status = response.getString("status")
        if (status != "ok") {
            throw AssertionError("Expected status 'ok' but got '$status': $response")
        }
    }

    private fun assertResponseStatus(response: JSONObject, expectedStatus: String) {
        val status = response.getString("status")
        if (status != expectedStatus) {
            throw AssertionError("Expected status '$expectedStatus' but got '$status': $response")
        }
    }

    private fun verifyLoginScreen(tree: JSONObject) {
        val nodes = tree.getJSONArray("nodes")
        val testTags = mutableSetOf<String>()
        for (i in 0 until nodes.length()) {
            val node = nodes.getJSONObject(i)
            if (node.has("testTag") && !node.isNull("testTag")) {
                testTags.add(node.getString("testTag"))
            }
        }
        assertTrue(testTags.contains("username_field"), "Missing username_field")
        assertTrue(testTags.contains("password_field"), "Missing password_field")
        assertTrue(testTags.contains("login_button"), "Missing login_button")
    }

    private fun verifyListScreen(tree: JSONObject) {
        val nodes = tree.getJSONArray("nodes")
        val testTags = mutableSetOf<String>()
        for (i in 0 until nodes.length()) {
            val node = nodes.getJSONObject(i)
            if (node.has("testTag") && !node.isNull("testTag")) {
                testTags.add(node.getString("testTag"))
            }
        }
        assertTrue(testTags.contains("list_title"), "Missing list_title")
        assertTrue(testTags.contains("new_note_field"), "Missing new_note_field")
        assertTrue(testTags.contains("add_note_button"), "Missing add_note_button")
        assertTrue(testTags.contains("crash_button"), "Missing crash_button")
    }

    private fun verifyNoteExists(tree: JSONObject, noteText: String) {
        val nodes = tree.getJSONArray("nodes")
        var found = false
        for (i in 0 until nodes.length()) {
            val node = nodes.getJSONObject(i)
            if (node.has("text") && !node.isNull("text")) {
                val text = node.getString("text")
                if (text.contains(noteText)) {
                    found = true
                    break
                }
            }
        }
        assertTrue(found, "Note '$noteText' not found in UI tree")
    }

    private fun verifyCrashResponse(response: JSONObject) {
        assertTrue(response.has("crash"), "Missing crash info in response")
        val crash = response.getJSONObject("crash")
        assertTrue(crash.getString("exceptionClass").contains("IllegalStateException"),
            "Expected IllegalStateException but got ${crash.getString("exceptionClass")}")
        assertTrue(crash.getString("message").contains("Intentional crash"),
            "Unexpected crash message: ${crash.getString("message")}")
    }

    private fun verifyCrashesAndLogs(response: JSONObject) {
        assertTrue(response.has("crashes"), "Missing crashes array")
        assertTrue(response.has("logs"), "Missing logs array")
        val crashes = response.getJSONArray("crashes")
        assertTrue(crashes.length() > 0, "Expected at least one crash")
    }

    private fun verifySettingsScreen(tree: JSONObject) {
        val nodes = tree.getJSONArray("nodes")
        val testTags = mutableSetOf<String>()
        for (i in 0 until nodes.length()) {
            val node = nodes.getJSONObject(i)
            if (node.has("testTag") && !node.isNull("testTag")) {
                testTags.add(node.getString("testTag"))
            }
        }
        assertTrue(testTags.contains("settings_title"), "Missing settings_title")
        assertTrue(testTags.contains("notifications_switch"), "Missing notifications_switch")
        assertTrue(testTags.contains("dark_mode_switch"), "Missing dark_mode_switch")
        assertTrue(testTags.contains("broken_switch"), "Missing broken_switch")
    }

    private fun findNode(tree: JSONObject, testTag: String): JSONObject? {
        val nodes = tree.getJSONArray("nodes")
        for (i in 0 until nodes.length()) {
            val node = nodes.getJSONObject(i)
            if (node.has("testTag") && !node.isNull("testTag") && node.getString("testTag") == testTag) {
                return node
            }
        }
        return null
    }

    private fun assertSameSwitchState(before: JSONObject?, after: JSONObject?) {
        val beforeChecked = before?.optBoolean("checked", false) ?: false
        val afterChecked = after?.optBoolean("checked", false) ?: false
        assertEquals(beforeChecked, afterChecked,
            "Broken switch state changed from $beforeChecked to $afterChecked (should stay same)")
    }

    private fun assertTrue(condition: Boolean, message: String) {
        if (!condition) throw AssertionError(message)
    }

    private fun assertEquals(expected: Any, actual: Any, message: String) {
        if (expected != actual) throw AssertionError("$message (expected: $expected, actual: $actual)")
    }
}