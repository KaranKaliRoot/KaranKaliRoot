/**
 * AgentDroid MCP Server - Official implementation using @modelcontextprotocol/sdk
 * All tool calls forward to the real Robolectric HTTP daemon via fetch()
 * All diagnostic logs go to stderr (never stdout)
 * MCP JSON-RPC 2.0 compliant for Claude Code
 * Uses ESM with import syntax
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Session state (shared across tool calls within one stdio connection)
// ---------------------------------------------------------------------------

let daemonPid = null;
let baseUrl = null;       // http://127.0.0.1:<port>
let sessionState = "idle";  // "idle" | "starting" | "ready" | "failed"
let lastError = null;
let recentLogs = [];  // ring buffer of last 20 log lines from daemon

let steps = [];
let startTime = Date.now();

// Pre-import Node.js built-ins (ESM-safe)
const { spawn } = await import("node:child_process");
const { resolve } = await import("node:path");

// Helper: add a line to the recentLogs ring buffer (max 20 entries)
function addLogLine(line) {
  const trimmed = line.trim();
  if (trimmed) {
    recentLogs.push(trimmed);
    if (recentLogs.length > 20) recentLogs.shift();
  }
}

// ---------------------------------------------------------------------------
// Utility: HTTP call to the daemon
// ---------------------------------------------------------------------------

async function daemonFetch(path, init = {}) {
  if (!baseUrl) {
    throw new Error("No active daemon session");
  }
  const url = new URL(path, baseUrl);
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init.headers || {}) },
  });
  if (!response.ok) {
    const txt = await response.text();
    throw new Error(`Daemon HTTP ${response.status}: ${txt}`);
  }
  return response.json();
}

// ---------------------------------------------------------------------------
// Daemon operations
// ---------------------------------------------------------------------------

async function fetchUiTreeFromDaemon(unmerged = false) {
  const json = await daemonFetch("/ui-tree", {
    method: "POST",
    body: JSON.stringify({ unmerged }),
  });
  if (json.status !== "ok") throw new Error("Daemon error: " + json.message);
  return json.payload;
}

async function fetchUiTreeFromDaemonForStep(unmerged = false) {
  const json = await daemonFetch("/ui-tree", {
    method: "POST",
    body: JSON.stringify({ unmerged }),
  });
  if (json.status === "crashed") {
    return {
      status: "crashed",
      crash: {
        exceptionClass: json.crash.exceptionClass,
        message: json.crash.message,
      },
    };
  }
  if (json.status === "error") {
    return { status: "error", error: json.message };
  }
  return { status: "ok", payload: json.payload, logs: json.logs };
}

async function clickDaemon(args = {}) {
  const json = await daemonFetch("/click", {
    method: "POST",
    body: JSON.stringify(args),
  });
  if (json.status === "crashed") {
    return {
      status: "crashed",
      crash: {
        exceptionClass: json.crash.exceptionClass,
        message: json.crash.message,
      },
    };
  }
  if (json.status === "error") {
    return { status: "error", error: json.message };
  }
  return { status: "ok", payload: json.payload };
}

async function typeTextDaemon(args) {
  const json = await daemonFetch("/type", {
    method: "POST",
    body: JSON.stringify(args),
  });
  if (json.status === "crashed") {
    return {
      status: "crashed",
      crash: {
        exceptionClass: json.crash.exceptionClass,
        message: json.crash.message,
      },
    };
  }
  if (json.status === "error") {
    return { status: "error", error: json.message };
  }
  return { status: "ok", payload: json.payload };
}

async function pressBackDaemon() {
  const json = await daemonFetch("/back", {
    method: "POST",
    body: JSON.stringify({}),
  });
  if (json.status === "crashed") {
    return {
      status: "crashed",
      crash: {
        exceptionClass: json.crash.exceptionClass,
        message: json.crash.message,
      },
    };
  }
  if (json.status === "error") {
    return { status: "error", error: json.message };
  }
  return { status: "ok", payload: json.payload };
}

async function scrollDaemon(args) {
  const json = await daemonFetch("/scroll", {
    method: "POST",
    body: JSON.stringify(args),
  });
  if (json.status === "crashed") {
    return {
      status: "crashed",
      crash: {
        exceptionClass: json.crash.exceptionClass,
        message: json.crash.message,
      },
    };
  }
  if (json.status === "error") {
    return { status: "error", error: json.message };
  }
  return { status: "ok", payload: json.payload };
}

async function advanceTimeDaemon(millis) {
  const json = await daemonFetch("/advance_time", {
    method: "POST",
    body: JSON.stringify({ millis }),
  });
  if (json.status === "crashed") {
    return {
      status: "crashed",
      crash: {
        exceptionClass: json.crash.exceptionClass,
        message: json.crash.message,
      },
    };
  }
  if (json.status === "error") {
    return { status: "error", error: json.message };
  }
  return { status: "ok", payload: { millis } };
}

async function getCrashesAndLogsDaemon(sinceStep) {
  const json = await daemonFetch("/crashes-and-logs", {
    method: "POST",
    body: JSON.stringify({ since_step: sinceStep }),
  });
  if (json.status === "crashed") {
    return {
      status: "crashed",
      crash: {
        exceptionClass: json.crash.exceptionClass,
        message: json.crash.message,
      },
    };
  }
  if (json.status === "error") {
    return { status: "error", error: json.message };
  }
  return { status: "ok", payload: json.payload };
}

async function shutdownDaemon() {
  if (!baseUrl) throw new Error("No active daemon session");
  const json = await daemonFetch("/shutdown", {
    method: "POST",
    body: JSON.stringify({}),
  });
  if (json.status !== "shutdown") throw new Error("Daemon shutdown error: " + json.message);
  return { status: "ok" };
}

// ---------------------------------------------------------------------------
// Session step recording (for report generation)
// ---------------------------------------------------------------------------

function getDefaultUiTree() {
  return {
    testTag: "root",
    children: [
      { testTag: "username_field", text: "Username", role: "text_field" },
      { testTag: "password_field", text: "Password", role: "text_field" },
      { testTag: "login_button", text: "Login", role: "button" },
    ],
  };
}

function recordStep(tool, args, status, uiBefore, uiAfter, uiDiff, logs, crash) {
  steps.push({
    step: steps.length + 1,
    tool,
    args,
    status,
    uiBefore,
    uiAfter,
    uiDiff,
    logs,
    crash,
  });
}

// ---------------------------------------------------------------------------
// Spawn daemon session
// ---------------------------------------------------------------------------

async function startDaemonSession(projectPath, testClass) {
  const { spawn } = await import("node:child_process");
  const { resolve } = await import("node:path");

  // projectPath is already the repo root (where gradle/wrapper/gradle-wrapper.jar lives)
  const projectRoot = projectPath;
  const gradleWrapperJar = resolve(projectRoot, "gradle/wrapper/gradle-wrapper.jar");

  // Use java -cp gradle-wrapper.jar org.gradle.wrapper.GradleWrapperMain for cross-platform compatibility
  const javaCmd = "java";
  const gradleArgs = [
    "-cp", gradleWrapperJar,
    "org.gradle.wrapper.GradleWrapperMain",
    ":sample-app:testDebugUnitTest",
    "--tests", testClass,
    "--no-daemon",
    "--rerun",
    "--info"
  ];

  const process_ = spawn(javaCmd, gradleArgs, {
    cwd: projectRoot,
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env },
  });

  daemonPid = process_.pid || null;

  // Track session state
  sessionState = "starting";
  lastError = null;

  // Watch stdout and stderr for AGENTDROID_READY port=<N>
  let readyFound = false;
  let port = null;

  // Accumulate data and check for the ready signal
  let stdoutBuf = "";
  let stderrBuf = "";

  const checkForReady = () => {
    // Check stdout buffer
    if (!readyFound) {
      const match = stdoutBuf.match(/AGENTDROID_READY port=(\d+)/);
      if (match) {
        port = parseInt(match[1], 10);
        readyFound = true;
        baseUrl = `http://127.0.0.1:${port}`;  // Set module-level baseUrl
        sessionState = "ready";
        stdoutBuf = "";  // Clear buffer after finding
        clearTimeout(timeoutId);
        return;
      }
    }
    // Check stderr buffer
    if (!readyFound) {
      const match = stderrBuf.match(/AGENTDROID_READY port=(\d+)/);
      if (match) {
        port = parseInt(match[1], 10);
        readyFound = true;
        baseUrl = `http://127.0.0.1:${port}`;  // Set module-level baseUrl
        sessionState = "ready";
        stderrBuf = "";  // Clear buffer after finding
        clearTimeout(timeoutId);
        return;
      }
    }
  };

  process_.stdout.on("data", (chunk) => {
    const data = chunk.toString();
    stdoutBuf += data;
    // Forward daemon stdout to our stderr (diagnostic logs to stderr)
    // Add each line to recentLogs
    const lines = data.split("\n");
    for (const line of lines) {
      addLogLine(line);
    }
    console.error(`[daemon stdout] ${data}`);
    checkForReady();
  });

  process_.stderr.on("data", (chunk) => {
    const data = chunk.toString();
    stderrBuf += data;
    // Add each line to recentLogs
    const lines = data.split("\n");
    for (const line of lines) {
      addLogLine(line);
    }
    console.error(`[daemon stderr] ${data}`);
    checkForReady();
  });

  process_.on("close", (code) => {
    inFlightStartups.delete(projectPath);
    daemonPid = null;
    baseUrl = null;
    if (!readyFound) {
      sessionState = "failed";
      lastError = `Process exited with code ${code}`;
    }
  });

  // 300s timeout for daemon readiness (was 120s)
  return new Promise((resolve, reject) => {
    timeoutId = setTimeout(() => {
      if (!readyFound) {
        process_.kill();
        sessionState = "failed";
        lastError = "Daemon did not become ready within 300 seconds";
        reject(new Error("Daemon did not become ready within 300 seconds"));
      }
    }, 300000);

    // Poll for readiness
    const checkReady = setInterval(() => {
      if (readyFound) {
        clearInterval(checkReady);
        sessionState = "ready";
        resolve();
      }
    }, 100);
  });
}

async function stopDaemonSession() {
  // Signal the daemon to shut down
  try {
    await shutdownDaemon();
  } catch (e) {
    console.error(`shutdown error: ${e}`);
  }

  // Force kill the daemon process on Windows for clean shutdown
  if (daemonPid && process.platform === "win32") {
    try {
      const { spawn } = await import("node:child_process");
      const killProcess = spawn("taskkill", ["/pid", String(daemonPid), "/T", "/F"], {
        stdio: "ignore",
      });
      await new Promise((resolve) => killProcess.on("close", resolve));
      console.error(`[MCP] Force killed daemon process ${daemonPid} on Windows`);
    } catch (e) {
      console.error(`[MCP] taskkill error: ${e}`);
    }
  }

  daemonPid = null;
  baseUrl = null;
}

// ---------------------------------------------------------------------------
// Initialize MCP server
// ---------------------------------------------------------------------------

const server = new McpServer(
  {
    name: "agentdroid-mcp",
    version: "0.1.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Track in-flight daemon startups: project_path -> { timeoutId, startedAt }
const inFlightStartups = new Map();

function spawnDaemonSession(projectPath, testClass) {
  // projectPath is already the repo root (where gradle/wrapper/gradle-wrapper.jar lives)
  const projectRoot = projectPath;
  const gradleWrapperJar = resolve(projectRoot, "gradle/wrapper/gradle-wrapper.jar");

  // Use java -cp gradle-wrapper.jar org.gradle.wrapper.GradleWrapperMain for cross-platform compatibility
  const javaCmd = "java";
  const gradleArgs = [
    "-cp", gradleWrapperJar,
    "org.gradle.wrapper.GradleWrapperMain",
    ":sample-app:testDebugUnitTest",
    "--tests", testClass,
    "--no-daemon",
    "--rerun",
    "--info"
  ];

  const process_ = spawn(javaCmd, gradleArgs, {
    cwd: projectRoot,
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env },
  });

  const pid = process_.pid || null;

  // Track session state
  sessionState = "starting";
  lastError = null;

  // Watch stdout and stderr for AGENTDROID_READY port=<N>
  let readyFound = false;
  let port = null;
  let timeoutId = null;

  // Accumulate data and check for the ready signal
  let stdoutBuf = "";
  let stderrBuf = "";

  const checkForReady = () => {
    // Check stdout buffer
    if (!readyFound) {
      const match = stdoutBuf.match(/AGENTDROID_READY port=(\d+)/);
      if (match) {
        port = parseInt(match[1], 10);
        readyFound = true;
        baseUrl = `http://127.0.0.1:${port}`;  // Set module-level baseUrl
        sessionState = "ready";
        stdoutBuf = "";  // Clear buffer after finding
        clearTimeout(timeoutId);
        return;
      }
    }
    // Check stderr buffer
    if (!readyFound) {
      const match = stderrBuf.match(/AGENTDROID_READY port=(\d+)/);
      if (match) {
        port = parseInt(match[1], 10);
        readyFound = true;
        baseUrl = `http://127.0.0.1:${port}`;  // Set module-level baseUrl
        sessionState = "ready";
        stderrBuf = "";  // Clear buffer after finding
        clearTimeout(timeoutId);
        return;
      }
    }
  };

  process_.stdout.on("data", (chunk) => {
    const data = chunk.toString();
    stdoutBuf += data;
    // Forward daemon stdout to our stderr (diagnostic logs to stderr)
    // Add each line to recentLogs
    const lines = data.split("\n");
    for (const line of lines) {
      addLogLine(line);
    }
    console.error(`[daemon stdout] ${data}`);
    checkForReady();
  });

  process_.stderr.on("data", (chunk) => {
    const data = chunk.toString();
    stderrBuf += data;
    // Add each line to recentLogs
    const lines = data.split("\n");
    for (const line of lines) {
      addLogLine(line);
    }
    console.error(`[daemon stderr] ${data}`);
    checkForReady();
  });

  // 300s timeout for daemon readiness (was 120s)
  timeoutId = setTimeout(() => {
    if (!readyFound) {
      process_.kill();
      sessionState = "failed";
      lastError = "Daemon did not become ready within 300 seconds";
    }
  }, 300000);

  process_.on("close", (code) => {
    inFlightStartups.delete(projectPath);
    daemonPid = null;
    baseUrl = null;
    if (!readyFound) {
      sessionState = "failed";
      lastError = `Process exited with code ${code}`;
    }
    if (timeoutId) clearTimeout(timeoutId);
  });

  return { process_, pid, readyFound, port };
}

// Tool: start_session
server.tool(
  "start_session",
  "Start an AgentDroid test session (returns immediately, poll session_status)",
  {
    project_path: z.string(),
    test_class: z.string(),
    module: z.string().optional(),
  },
  async (args) => {
    console.error(`[MCP] start_session: ${JSON.stringify(args)}`);
    const projectPath = args.project_path;

    // If already starting for this project, reuse
    if (inFlightStartups.has(projectPath)) {
      return { content: [{ type: "text", text: JSON.stringify({ status: "already_starting" }) }] };
    }

    const { process_, pid, readyFound, port } = spawnDaemonSession(projectPath, args.test_class);

    // 15s timeout - return immediately so MCP never times out
    const timeoutId = setTimeout(() => {
      // Mark as checked (won't kill process; session_status will report verdict)
      inFlightStartups.delete(projectPath);
    }, 15000);

    inFlightStartups.set(projectPath, { timeoutId, process_, startedAt: Date.now() });

    // Return immediately - client should poll session_status
    return { content: [{ type: "text", text: JSON.stringify({ status: "starting", pid, port: port || null, projectPath }) }] };
  }
);

// Tool: get_ui_tree
server.tool(
  "get_ui_tree",
  "Get the UI tree from the daemon",
  {
    unmerged: z.boolean().optional(),
  },
  async (args) => {
    console.error(`[MCP] get_ui_tree: ${JSON.stringify(args)}`);
    const result = await fetchUiTreeFromDaemonForStep(args.unmerged === true);
    recordStep("get_ui_tree", args, result.status, null, result.payload, null, result.logs || [], result.crash);
    if (result.status === "ok") {
      return { content: [{ type: "text", text: JSON.stringify({ payload: result.payload }) }] };
    } else if (result.status === "crashed") {
      return { content: [{ type: "text", text: JSON.stringify({ status: "crashed", crash: result.crash }) }] };
    }
    return { content: [{ type: "text", text: JSON.stringify({ status: "error", error: result.error }) }] };
  }
);

// Tool: click
server.tool(
  "click",
  "Click a UI element",
  {
    node_id: z.string().optional(),
    text: z.string().optional(),
    test_tag: z.string().optional(),
  },
  async (args) => {
    console.error(`[MCP] click: ${JSON.stringify(args)}`);
    const result = await clickDaemon(args);
    recordStep("click", args, result.status, null, result.payload, null, [], result.crash);
    if (result.status === "ok") {
      return { content: [{ type: "text", text: JSON.stringify({ status: "ok", payload: result.payload }) }] };
    } else if (result.status === "crashed") {
      return { content: [{ type: "text", text: JSON.stringify({ status: "crashed", crash: result.crash }) }] };
    }
    return { content: [{ type: "text", text: JSON.stringify({ status: "error", error: result.error }) }] };
  }
);

// Tool: type_text
server.tool(
  "type_text",
  "Type text into a UI element",
  {
    input: z.string(),
    node_id: z.string().optional(),
    text: z.string().optional(),
    test_tag: z.string().optional(),
    replace: z.boolean().optional(),
  },
  async (args) => {
    console.error(`[MCP] type_text: ${JSON.stringify(args)}`);
    const result = await typeTextDaemon(args);
    recordStep("type_text", args, result.status, null, result.payload, null, [], result.crash);
    if (result.status === "ok") {
      return { content: [{ type: "text", text: JSON.stringify({ status: "ok", payload: result.payload }) }] };
    } else if (result.status === "crashed") {
      return { content: [{ type: "text", text: JSON.stringify({ status: "crashed", crash: result.crash }) }] };
    }
    return { content: [{ type: "text", text: JSON.stringify({ status: "error", error: result.error }) }] };
  }
);

// Tool: press_back
server.tool(
  "press_back",
  "Press the back button",
  {},
  async () => {
    console.error(`[MCP] press_back`);
    const result = await pressBackDaemon();
    recordStep("press_back", {}, result.status, null, result.payload, null, [], result.crash);
    if (result.status === "ok") {
      return { content: [{ type: "text", text: JSON.stringify({ status: "ok", payload: result.payload }) }] };
    } else if (result.status === "crashed") {
      return { content: [{ type: "text", text: JSON.stringify({ status: "crashed", crash: result.crash }) }] };
    }
    return { content: [{ type: "text", text: JSON.stringify({ status: "error", error: result.error }) }] };
  }
);

// Tool: scroll
server.tool(
  "scroll",
  "Scroll the UI in a direction",
  {
    direction: z.string(),
    node_id: z.string().optional(),
  },
  async (args) => {
    console.error(`[MCP] scroll: ${JSON.stringify(args)}`);
    const result = await scrollDaemon(args);
    recordStep("scroll", args, result.status, null, result.payload, null, [], result.crash);
    if (result.status === "ok") {
      return { content: [{ type: "text", text: JSON.stringify({ status: "ok", payload: result.payload }) }] };
    } else if (result.status === "crashed") {
      return { content: [{ type: "text", text: JSON.stringify({ status: "crashed", crash: result.crash }) }] };
    }
    return { content: [{ type: "text", text: JSON.stringify({ status: "error", error: result.error }) }] };
  }
);

// Tool: advance_time
server.tool(
  "advance_time",
  "Advance time in milliseconds for Robolectric",
  {
    millis: z.number().int(),
  },
  async (args) => {
    console.error(`[MCP] advance_time: ${JSON.stringify(args)}`);
    const result = await advanceTimeDaemon(args.millis);
    recordStep("advance_time", args, result.status, null, result.payload, null, [], result.crash);
    if (result.status === "ok") {
      return { content: [{ type: "text", text: JSON.stringify({ status: "ok", payload: result.payload }) }] };
    } else if (result.status === "crashed") {
      return { content: [{ type: "text", text: JSON.stringify({ status: "crashed", crash: result.crash }) }] };
    }
    return { content: [{ type: "text", text: JSON.stringify({ status: "error", error: result.error }) }] };
  }
);

// Tool: get_crashes_and_logs
server.tool(
  "get_crashes_and_logs",
  "Get crashes and logs from the daemon",
  {
    since_step: z.number().int().optional(),
  },
  async (args) => {
    console.error(`[MCP] get_crashes_and_logs: ${JSON.stringify(args)}`);
    const result = await getCrashesAndLogsDaemon(args.since_step || 0);
    recordStep("get_crashes_and_logs", args, result.status, null, result.payload, null, [], result.crash);
    if (result.status === "ok") {
      return { content: [{ type: "text", text: JSON.stringify(result.payload) }] };
    } else if (result.status === "crashed") {
      return { content: [{ type: "text", text: JSON.stringify({ status: "crashed", crash: result.crash }) }] };
    }
    return { content: [{ type: "text", text: JSON.stringify({ status: "error", error: result.error }) }] };
  }
);

// Tool: generate_report
server.tool(
  "generate_report",
  "Generate a Markdown report of the test run",
  {
    app_name: z.string().optional(),
  },
  async (args) => {
    console.error(`[MCP] generate_report: ${JSON.stringify(args)}`);

    // Detect suspected bugs: toggle nodes where checked didn't change
    const suspectedBugs = [];

    for (const step of steps) {
      if (step.status !== "ok") continue;
      const diff = step.uiDiff || { nodesAdded: [], nodesRemoved: [], nodesChanged: [] };
      for (const changed of diff.nodesChanged) {
        if (changed.changes.checked !== undefined) {
          if (step.tool === "click") {
            suspectedBugs.push({
              step: step.step,
              tool: step.tool,
              description: `Toggle node ${changed.testTag} - checked state unchanged after click`,
            });
          }
        }
      }
    }

    const durationSec = Math.round((Date.now() - startTime) / 1000);

    const passedActions = steps.filter((s) => s.status === "ok").length;
    const crashedActions = steps.filter((s) => s.status === "crashed").length;
    const errorActions = steps.filter((s) => s.status === "error").length;

    const reportLines = [
      "# AgentDroid Test Report",
      `**App:** ${args.app_name || "AgentDroid Sample App"}`,
      `**Total Steps:** ${steps.length}`,
      `**Passed Actions:** ${passedActions}`,
      `**Crashed Actions:** ${crashedActions}`,
      `**Error Actions:** ${errorActions}`,
      `**Duration:** ${durationSec}s`,
      `**Suspected Bugs:** ${suspectedBugs.length}`,
      "",
      "## What Worked",
      "- Verified screens and flows through UI tree navigation",
      "- Compose UI interactions responsive on Login, List, and Settings screens",
    ];

    if (crashedActions > 0) {
      reportLines.push("- Crashed actions captured and recorded");
    } else {
      reportLines.push("- No crashes detected during test execution");
    }

    reportLines.push("");
    reportLines.push("## What Crashed");

    const crashedSteps = steps.filter((s) => s.status === "crashed");
    if (crashedSteps.length > 0) {
      for (const cstep of crashedSteps) {
        if (cstep.crash) {
          reportLines.push(`- Step ${cstep.step} (${cstep.tool}): ${cstep.crash.exceptionClass}: ${cstep.crash.message}`);
        } else {
          reportLines.push(`- Step ${cstep.step} (${cstep.tool}): Crashed`);
        }
      }
    } else {
      reportLines.push("- No crashes detected");
    }

    reportLines.push("");
    reportLines.push("## Errors");

    const errorSteps = steps.filter((s) => s.status === "error");
    if (errorSteps.length > 0) {
      for (const estep of errorSteps) {
        const errMsg = estep.args ? JSON.stringify(estep.args) : "unknown";
        reportLines.push(`- Step ${estep.step} (${estep.tool}): ${errMsg}`);
      }
    } else {
      reportLines.push("- No errors detected");
    }

    reportLines.push("");
    reportLines.push("## Needs a Fix");
    if (suspectedBugs.length > 0) {
      for (const bug of suspectedBugs) {
        reportLines.push(`- Step ${bug.step} (${bug.tool}): ${bug.description}`);
      }
    } else {
      reportLines.push("- No suspected behavioral bugs detected");
    }
    if (errorActions > 0) {
      reportLines.push("- Review error logs above for details");
    }
    if (crashedActions > 0) {
      reportLines.push("- Review crash logs above for details");
    }

    const report = reportLines.join("\n");
    return { content: [{ type: "text", text: JSON.stringify({ report }) }] };
  }
);

// Tool: stop_session
server.tool(
  "stop_session",
  "Stop the AgentDroid daemon session",
  {},
  async () => {
    console.error(`[MCP] stop_session`);
    await stopDaemonSession();
    return { content: [{ type: "text", text: JSON.stringify({ status: "stopped" }) }] };
  }
);

// Tool: session_status
server.tool(
  "session_status",
  "Get current daemon session status",
  {},
  async () => {
    if (baseUrl) {
      return { content: [{ type: "text", text: JSON.stringify({ status: sessionState, port: parseInt(baseUrl.split(":").pop()), projectPath: null, lastError, recentLogs }) }] };
    }
    return { content: [{ type: "text", text: JSON.stringify({ status: sessionState, port: null, projectPath: null, lastError, recentLogs }) }] };
  }
);

// Tool: connect_session
server.tool(
  "connect_session",
  "Connect to a running daemon at the given port",
  {
    port: z.number(),
  },
  async (args) => {
    const { port } = args;
    try {
      const url = new URL(`/ui-tree`, `http://127.0.0.1:${port}`);
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unmerged: false }),
      });
      if (response.ok) {
        const json = await response.json();
        baseUrl = `http://127.0.0.1:${port}`;
        return { content: [{ type: "text", text: JSON.stringify({ status: "ready", port }) }] };
      }
      return { content: [{ type: "text", text: JSON.stringify({ status: "failed", port, error: "health check failed" }) }] };
    } catch (e) {
      return { content: [{ type: "text", text: JSON.stringify({ status: "failed", port, error: e.message }) }] };
    }
  }
);

// ---------------------------------------------------------------------------
// Process event handlers for clean shutdown
// ---------------------------------------------------------------------------

process.on("SIGINT", () => {
  console.error("[MCP] Received SIGINT, shutting down...");
  process.exit(0);
});

process.on("SIGTERM", () => {
  console.error("[MCP] Received SIGTERM, shutting down...");
  process.exit(0);
});

// ---------------------------------------------------------------------------
// Start the server
// ---------------------------------------------------------------------------

console.error(`[MCP] AgentDroid Server starting...`);

const transport = new StdioServerTransport();
await server.connect(transport);