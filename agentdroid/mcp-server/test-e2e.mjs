/**
 * Minimal E2E test for AgentDroid MCP server.
 * Verifies: start_session returns within 15s (no 60s SDK timeout),
 * tools/list works, session_status polling works.
 *
 * Uses existing-process transport to avoid SDK stdio parsing issues.
 * FAILS if:
 *   - Valid elements return error status
 *   - Total Steps < 10
 *   - No crash captured when crash_button is clicked
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { PassThrough } from "node:stream";

// Helper to call a tool and assert the status is "ok" for valid elements
async function callToolAndAssert(client, name, args, validElements) {
  const result = await client.callTool({ name, arguments: args }, undefined, {});
  const parsed = JSON.parse(result.content[0].text);
  const isValid = validElements.some(e =>
    (e.test_tag && args.test_tag === e.test_tag) ||
    (e.node_id && args.node_id === e.node_id)
  );
  if (isValid && parsed.status !== "ok" && parsed.status !== "crashed") {
    throw new Error(`VALIDATION FAILED: ${name} with ${JSON.stringify(args)} returned status="${parsed.status}" but expected "ok" or "crashed". Full response: ${result.content[0].text}`);
  }
  return parsed;
}

async function runE2ETest() {
  console.log("=== AgentDroid MCP Server Minimal E2E Test ===\n");

  // Define valid test tags from Screen.kt for assertion
  const validElements = [
    { test_tag: "username_field" },
    { test_tag: "password_field" },
    { test_tag: "login_button" },
    { test_tag: "new_note_field" },
    { test_tag: "add_note_button" },
    { test_tag: "crash_button" },
    { test_tag: "settings_button" },
    { test_tag: "back_button" },
    { test_tag: "settings_back_button" },
  ];

  // 1. Spawn the MCP server process via StdioClientTransport
  console.log("Step 1: Spawning MCP server process...");
  const client = new Client(
    {
      name: "e2e-test-client",
      version: "1.0.0",
    },
    {
      capabilities: {},
    }
  );

  // Direct StdioClientTransport - spawns node index.mjs via the SDK
  // Use stderr: "inherit" so daemon stdout/stderr logs are visible in the test output
  const transport = new StdioClientTransport({
    command: "node",
    args: ["./index.mjs"],
    stderr: "inherit",
  });

  await client.connect(transport);
  console.log("  ✓ Connected to MCP server");

  // 2. Call tools/list and verify all 10 required tools
  console.log("\nStep 2: Calling tools/list...");
  const toolsResult = await client.listTools();
  console.log(`Found ${toolsResult.tools.length} tools registered`);

  const requiredToolNames = [
    "start_session",
    "get_ui_tree",
    "click",
    "type_text",
    "scroll",
    "press_back",
    "advance_time",
    "get_crashes_and_logs",
    "generate_report",
    "stop_session",
  ];

  for (const required of requiredToolNames) {
    const found = toolsResult.tools.some((t) => t.name === required);
    if (!found) {
      throw new Error(`Missing required tool: ${required}`);
    }
    console.log(`  ✓ ${required}`);
  }
  console.log("  ✓ All 10 required tools registered");

  // 3. Call start_session - non-blocking, returns within 15s
  console.log("\nStep 3: Calling start_session (15s max, non-blocking)...");
  const startResult = await client.callTool({
    name: "start_session",
    arguments: {
      project_path: resolve(".."),  // repo root E:\AgentDroid\agentdroid, where Gradle lives
      test_class: "com.agentdroid.sample.AgentDroidDaemonTest",
      module: "sample-app",
    },
  }, undefined, {
    timeout: 15000 // 15s hard timeout - returns immediately with status "starting"
  });
  const startJson = JSON.parse(startResult.content[0].text);
  console.log(`  ✓ start_session returned within 15s: status=${startJson.status}`);

  // Poll session_status until daemon is ready (up to 180s total)
  // Stop early if session turns "failed", surfacing lastError + recentLogs
  console.log("  Polling session_status every 5s (up to 180s total)...");
  let daemonReady = false;
  let maxRetries = 36; // 36 * 5s = 180s max
  let retryCount = 0;

  while (retryCount < maxRetries) {
    retryCount++;
    try {
      const statusResult = await client.callTool({
        name: "session_status",
        arguments: {},
      }, undefined, {
        timeout: 10000
      });
      const statusJson = JSON.parse(statusResult.content[0].text);
      console.log(`  session_status attempt ${retryCount}: status=${statusJson.status}`);

      // Check if failed - surface errors immediately
      if (statusJson.status === "failed") {
        console.error("  ✗ Daemon start failed");
        console.error(`  lastError: ${statusJson.lastError}`);
        console.error("  recentLogs:");
        for (const line of statusJson.recentLogs) {
          console.error(`    - ${line}`);
        }
        break;
      }

      // Check if ready
      if (statusJson.status === "ready") {
        daemonReady = true;
        console.log("  ✓ Daemon is ready!");
        break;
      }
    } catch (e) {
      console.log(`  session_status attempt ${retryCount}: error`);
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }

  if (!daemonReady) {
    console.error(`✗ Daemon did not become ready after ${maxRetries * 5}s (${maxRetries} polls)`);
    await client.close();
    process.exit(1);
  } else {
    console.log("  ✓ E2E test: daemon ready confirmed");
  }

  // 4. Drive the test flow: Login -> List -> Add Note -> Crash -> Settings -> report -> stop
  console.log("\nStep 4: Driving test flow...");

  // First, get UI tree to ensure UI is rendered
  console.log("  - Getting initial UI tree...");
  await client.callTool({
    name: "get_ui_tree",
    arguments: { unmerged: false },
  }, undefined, {});
  await new Promise((resolve) => setTimeout(resolve, 500));

  // Login - assertions for valid elements
  console.log("  - Typing username 'testuser'...");
  await callToolAndAssert(client, "type_text", {
    input: "testuser",
    test_tag: "username_field",
  }, validElements);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  console.log("  - Typing password 'testpass'...");
  await callToolAndAssert(client, "type_text", {
    input: "testpass",
    test_tag: "password_field",
  }, validElements);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  console.log("  - Clicking login_button...");
  await callToolAndAssert(client, "click", {
    test_tag: "login_button",
  }, validElements);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  // Add a note
  console.log("  - Typing new note...");
  await callToolAndAssert(client, "type_text", {
    input: "New Note from E2E",
    test_tag: "new_note_field",
  }, validElements);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  console.log("  - Clicking add_note_button...");
  await callToolAndAssert(client, "click", {
    test_tag: "add_note_button",
  }, validElements);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  // Click the crash button - this should return "crashed"
  console.log("  - Clicking crash_button...");
  const crashResult = await callToolAndAssert(client, "click", {
    test_tag: "crash_button",
  }, validElements);
  await new Promise((resolve) => setTimeout(resolve, 2000));

  // Get crashes and logs
  console.log("  - Getting crashes and logs...");
  const crashesResult = await client.callTool({
    name: "get_crashes_and_logs",
    arguments: { since_step: 0 },
  }, undefined, {});
  console.log("  crashes-and-logs retrieved");

  // Navigate to Settings
  console.log("  - Pressing back...");
  await callToolAndAssert(client, "press_back", {}, validElements);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  console.log("  - Typing username 'testuser2'...");
  await callToolAndAssert(client, "type_text", {
    input: "testuser2",
    test_tag: "username_field",
  }, validElements);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  console.log("  - Typing password 'testpass2'...");
  await callToolAndAssert(client, "type_text", {
    input: "testpass2",
    test_tag: "password_field",
  }, validElements);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  console.log("  - Clicking login_button...");
  await callToolAndAssert(client, "click", {
    test_tag: "login_button",
  }, validElements);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  console.log("  - Clicking settings_button...");
  await callToolAndAssert(client, "click", {
    test_tag: "settings_button",
  }, validElements);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  // 5. Generate report and stop session
  console.log("\nStep 5: Generating report and stopping session...");

  console.log("  - Generating report...");
  const reportResult = await client.callTool({
    name: "generate_report",
    arguments: {
      app_name: "AgentDroid Sample App",
    },
  }, undefined, {});
  console.log("  ✓ Report generated");
  const reportJson = JSON.parse(reportResult.content[0].text);
  console.log("  ========== MARKDOWN REPORT ==========");
  console.log(reportJson.report);
  console.log("  ====================================");

  // Validate report: Total Steps >= 10
  const totalStepsMatch = reportJson.report.match(/\*\*Total Steps:\*\* (\d+)/);
  if (totalStepsMatch) {
    const totalSteps = parseInt(totalStepsMatch[1], 10);
    if (totalSteps < 10) {
      throw new Error(`VALIDATION FAILED: Total Steps = ${totalSteps}, expected >= 10`);
    }
    console.log(`  ✓ Total Steps validation passed: ${totalSteps} >= 10`);
  } else {
    throw new Error("VALIDATION FAILED: Could not find Total Steps in report");
  }

  // Validate report: Crash captured
  const crashedMatch = reportJson.report.match(/\*\*Crashed Actions:\*\* (\d+)/);
  if (crashedMatch) {
    const crashedActions = parseInt(crashedMatch[1], 10);
    if (crashedActions === 0) {
      throw new Error("VALIDATION FAILED: Crashed Actions = 0, expected >= 1 (crash_button click should crash)");
    }
    console.log(`  ✓ Crash capture validation passed: ${crashedActions} >= 1`);
  } else {
    throw new Error("VALIDATION FAILED: Could not find Crashed Actions in report");
  }

  console.log("  - Stopping session...");
  const stopResult = await client.callTool({
    name: "stop_session",
    arguments: {},
  }, undefined, {});
  console.log("  ✓ stop_session completed");

  // Clean shutdown
  console.log("\nStep 6: Cleaning up...");
  await client.close();

  console.log("\n=== E2E Test PASSED ===");
}

runE2ETest()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error("E2E Test FAILED:", err);
    process.exit(1);
  });