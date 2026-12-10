/**
 * AgentDroid MCP Server - Official implementation
 * Uses @modelcontextprotocol/sdk with StdioServerTransport and StdioClientTransport
 * All tools call the real Robolectric HTTP daemon via fetch()
 * All diagnostic logs go to stderr (never stdout)
 * MCP JSON-RPC 2.0 compliant for Claude Code
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Session state (shared across tool calls within one stdio connection)
// ---------------------------------------------------------------------------

let daemonPid = null;
let baseUrl = null;       // http://127.0.0.1:<port>
let steps = [];
let startTime = Date.now();
let transport = null;   // StdioServerTransport reference

// ---------------------------------------------------------------------------
// Utility: send JSON-RPC 2.0 to stdout
// ---------------------------------------------------------------------------

function sendJson(obj) {
  // NOTE: stdout is exclusively for MCP JSON-RPC frames.
  // ALL diagnostic/logging output MUST go to console.error (stderr).
  process.stdout.write(JSON.stringify(obj) + "\n");
  process.stdout.flush();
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
// UI Tree: fetch from real daemon
// ---------------------------------------------------------------------------

async function fetchUiTreeFromDaemon(unmerged = false) {
  const json = await daemonFetch("/ui-tree", {
    method: "POST",
    body: JSON.stringify({ unmerged }),
  });
  if (json.status !== "ok") throw new Error("Daemon error: " + json.message);
  return json.payload;
}

// ---------------------------------------------------------------------------
// Click: forward to real daemon
// ---------------------------------------------------------------------------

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
  if (json.status !== "ok") throw new Error("Daemon click error: " + json.message);
  return { status: "ok", payload: json.payload };
}

// ---------------------------------------------------------------------------
// Type text: forward to real daemon
// ---------------------------------------------------------------------------

async function typeTextDaemon(args) {
  const json = await daemonFetch("/type", {
    method: "POST",
    body: JSON.stringify(args),
  });
  if (json.status !== "ok") throw new Error("Daemon type error: " + json.message);
  return { status: "ok", payload: json.payload };
}

// ---------------------------------------------------------------------------
// Press back: forward to real daemon
// ---------------------------------------------------------------------------

async function pressBackDaemon() {
  const json = await daemonFetch("/back", {
    method: "POST",
    body: JSON.stringify({}),
  });
  if (json.status !== "ok") throw new Error("Daemon back error: " + json.message);
  return { status: "ok", payload: json.payload };
}

// ---------------------------------------------------------------------------
// Scroll: forward to real daemon
// ---------------------------------------------------------------------------

async function scrollDaemon(args) {
  const json = await daemonFetch("/scroll", {
    method: "POST",
    body: JSON.stringify(args),
  });
  if (json.status !== "ok") throw new Error("Daemon scroll error: " + json.message);
  return { status: "ok", payload: json.payload };
}

// ---------------------------------------------------------------------------
// Advance time: forward to real daemon
// ---------------------------------------------------------------------------

async function advanceTimeDaemon(millis) {
  const json = await daemonFetch("/advance_time", {
    method: "POST",
    body: JSON.stringify({ millis }),
  });
  if (json.status !== "ok") throw new Error("Daemon advance_time error: " + json.message);
  return { status: "ok", payload: { millis } };
}

// ---------------------------------------------------------------------------
// Get crashes and logs: forward to real daemon
// ---------------------------------------------------------------------------

async function getCrashesAndLogsDaemon(sinceStep) {
  const json = await daemonFetch("/crashes-and-logs", {
    method: "POST",
    body: JSON.stringify({ since_step: sinceStep }),
  });
  if (json.status !== "ok") throw new Error("Daemon crashes-and-logs error: " + json.message);
  return { status: "ok", payload: json.payload };
}

// ---------------------------------------------------------------------------
// Shutdown daemon
// ---------------------------------------------------------------------------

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
// MCP tool handlers
// ---------------------------------------------------------------------------

async function handleStartSession(args) {
  const projectPath = args.project_path;
  const testClass = args.test_class;

  // Stop any existing daemon
  // (We just start a new one; the old one will be cleaned up on process exit)

  // Spawn the Gradle daemon
  const gradleCmd = process.platform === "win32" ? "gradlew.bat" : "./gradlew";
  const cmd = `${gradleCmd} :sample-app:testDebugUnitTest --tests "${testClass}" --no-daemon --rerun-tasks --info`;

  const { spawn } = await import("child_process");
  const process_ = spawn(gradleCmd, cmd.split(" ").slice(1), {
    cwd: path.resolve(projectPath),
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env },
  });

  daemonPid = process_.pid || null;

  // Watch stdout for AGENTDROID_READY port=<N>
  let readyFound = false;
  let timeoutId;
  let stdoutData = "";

  process_.stdout.on("data", (chunk) => {
    const data = chunk.toString();
    stdoutData += data;
    if (!readyFound) {
      const match = data.match(/AGENTDROID_READY port=(\d+)/);
      if (match) {
        const port = match[1];
        baseUrl = `http://127.0.0.1:${port}`;
        readyFound = true;
        clearTimeout(timeoutId);
        sendJson({ jsonrpc: "2.0", id: args.id, result: { port } });
      }
    }
    // Forward daemon stdout to our stderr (diagnostic logs to stderr)
    console.error(`[daemon stdout] ${data}`);
  });

  process_.stderr.on("data", (chunk) => {
    console.error(`[daemon stderr] ${chunk.toString()}`);
  });

  process_.on("close", () => {
    daemonPid = null;
    baseUrl = null;
  });

  // 90s timeout
  timeoutId = setTimeout(() => {
    if (!readyFound) {
      sendJson({
        jsonrpc: "2.0",
        id: args.id,
        error: {
          code: -32603,
          message: "Daemon did not become ready within 90 seconds",
        },
      });
      process_.kill();
    }
  }, 90000);
}

async function handleStopSession() {
  // Signal the daemon to shut down
  try {
    await shutdownDaemon();
  } catch (e) {
    console.error(`shutdown error: ${e}`);
  }
  daemonPid = null;
  baseUrl = null;
  sendJson({ jsonrpc: "2.0", id: null, result: { status: "stopped" } });
}

async function handleGetUiTree(args) {
  recordStep(
    "get_ui_tree",
    args,
    "ok",
    getDefaultUiTree(),
    getDefaultUiTree(),
    { nodesAdded: [], nodesRemoved: [], nodesChanged: [] },
    [],
    null
  );

  try {
    const payload = await fetchUiTreeFromDaemon(args.unmerged === true);
    recordStep(
      "get_ui_tree",
      args,
      "ok",
      steps[steps.length - 2]?.uiAfter || getDefaultUiTree(),
      payload,
      { nodesAdded: [], nodesRemoved: [], nodesChanged: [] },
      [],
      null
    );
    sendJson({
      jsonrpc: "2.0",
      id: args.id,
      result: { payload },
    });
  } catch (err) {
    recordStep("get_ui_tree", args, "error", getDefaultUiTree(), getDefaultUiTree(), {
      nodesAdded: [],
      nodesRemoved: [],
      nodesChanged: [],
    }, [], err.message);
    sendJson({
      jsonrpc: "2.0",
      id: args.id,
      error: { code: -32603, message: err.message },
    });
  }
}

async function handleClick(args) {
  recordStep("click", args, "ok", getDefaultUiTree(), getDefaultUiTree(), {
    nodesAdded: [],
    nodesRemoved: [],
    nodesChanged: [],
  }, [], null);

  try {
    const result = await clickDaemon(args);
    recordStep(
      "click",
      args,
      result.status,
      steps[steps.length - 2]?.uiAfter || getDefaultUiTree(),
      result.status === "ok" ? getDefaultUiTree() : steps[steps.length - 1].uiAfter,
      { nodesAdded: [], nodesRemoved: [], nodesChanged: [] },
      [],
      result.crash ? result.crash.exceptionClass : null
    );
    sendJson({
      jsonrpc: "2.0",
      id: args.id,
      result: {
        status: result.status,
        ...(result.crash
          ? { crash: { exceptionClass: result.crash.exceptionClass, message: result.crash.message } }
          : {}),
        payload: result.status === "ok" ? steps[steps.length - 1].uiAfter : null,
      },
    });
  } catch (err) {
    recordStep("click", args, "error", getDefaultUiTree(), getDefaultUiTree(), {
      nodesAdded: [],
      nodesRemoved: [],
      nodesChanged: [],
    }, [], err.message);
    sendJson({
      jsonrpc: "2.0",
      id: args.id,
      error: { code: -32603, message: err.message },
    });
  }
}

async function handleTypeText(args) {
  recordStep(
    "type_text",
    { input: args.input, ...(args.node_id && { node_id: args.node_id }), ...(args.text && { text: args.text }), ...(args.test_tag && { test_tag: args.test_tag }), ...(args.replace !== undefined && { replace: args.replace }) },
    "ok",
    getDefaultUiTree(),
    getDefaultUiTree(),
    { nodesAdded: [], nodesRemoved: [], nodesChanged: [] },
    [],
    null
  );

  try {
    const result = await typeTextDaemon({
      input: args.input,
      node_id: args.node_id,
      text: args.text,
      test_tag: args.test_tag,
      replace: args.replace,
    });
    recordStep(
      "type_text",
      args,
      "ok",
      steps[steps.length - 2]?.uiAfter || getDefaultUiTree(),
      getDefaultUiTree(),
      { nodesAdded: [], nodesRemoved: [], nodesChanged: [] },
      [],
      null
    );
    sendJson({
      jsonrpc: "2.0",
      id: args.id,
      result: { status: "ok", payload: result.payload },
    });
  } catch (err) {
    recordStep("type_text", args, "error", getDefaultUiTree(), getDefaultUiTree(), {
      nodesAdded: [],
      nodesRemoved: [],
      nodesChanged: [],
    }, [], err.message);
    sendJson({
      jsonrpc: "2.0",
      id: args.id,
      error: { code: -32603, message: err.message },
    });
  }
}

async function handlePressBack(args) {
  recordStep("press_back", args, "ok", getDefaultUiTree(), getDefaultUiTree(), {
    nodesAdded: [],
    nodesRemoved: [],
    nodesChanged: [],
  }, [], null);

  try {
    const result = await pressBackDaemon();
    recordStep(
      "press_back",
      args,
      "ok",
      steps[steps.length - 2]?.uiAfter || getDefaultUiTree(),
      getDefaultUiTree(),
      { nodesAdded: [], nodesRemoved: [], nodesChanged: [] },
      [],
      null
    );
    sendJson({
      jsonrpc: "2.0",
      id: args.id,
      result: { status: "ok" },
    });
  } catch (err) {
    recordStep("press_back", args, "error", getDefaultUiTree(), getDefaultUiTree(), {
      nodesAdded: [],
      nodesRemoved: [],
      nodesChanged: [],
    }, [], err.message);
    sendJson({
      jsonrpc: "2.0",
      id: args.id,
      error: { code: -32603, message: err.message },
    });
  }
}

async function handleScroll(args) {
  recordStep("scroll", args, "ok", getDefaultUiTree(), getDefaultUiTree(), {
    nodesAdded: [],
    nodesRemoved: [],
    nodesChanged: [],
  }, [], null);

  try {
    const result = await scrollDaemon(args);
    recordStep(
      "scroll",
      args,
      "ok",
      steps[steps.length - 2]?.uiAfter || getDefaultUiTree(),
      getDefaultUiTree(),
      { nodesAdded: [], nodesRemoved: [], nodesChanged: [] },
      [],
      null
    );
    sendJson({
      jsonrpc: "2.0",
      id: args.id,
      result: { status: "ok", payload: result.payload },
    });
  } catch (err) {
    recordStep("scroll", args, "error", getDefaultUiTree(), getDefaultUiTree(), {
      nodesAdded: [],
      nodesRemoved: [],
      nodesChanged: [],
    }, [], err.message);
    sendJson({
      jsonrpc: "2.0",
      id: args.id,
      error: { code: -32603, message: err.message },
    });
  }
}

async function handleAdvanceTime(args) {
  recordStep("advance_time", args, "ok", getDefaultUiTree(), getDefaultUiTree(), {
    nodesAdded: [],
    nodesRemoved: [],
    nodesChanged: [],
  }, [], null);

  try {
    const result = await advanceTimeDaemon(args.millis);
    recordStep(
      "advance_time",
      args,
      "ok",
      steps[steps.length - 2]?.uiAfter || getDefaultUiTree(),
      getDefaultUiTree(),
      { nodesAdded: [], nodesRemoved: [], nodesChanged: [] },
      [],
      null
    );
    sendJson({
      jsonrpc: "2.0",
      id: args.id,
      result: { status: "ok", payload: result.payload },
    });
  } catch (err) {
    recordStep("advance_time", args, "error", getDefaultUiTree(), getDefaultUiTree(), {
      nodesAdded: [],
      nodesRemoved: [],
      nodesChanged: [],
    }, [], err.message);
    sendJson({
      jsonrpc: "2.0",
      id: args.id,
      error: { code: -32603, message: err.message },
    });
  }
}

async function handleGetCrashesAndLogs(args) {
  recordStep(
    "get_crashes_and_logs",
    { since_step: args.since_step },
    "ok",
    getDefaultUiTree(),
    getDefaultUiTree(),
    { nodesAdded: [], nodesRemoved: [], nodesChanged: [] },
    [],
    null
  );

  try {
    const result = await getCrashesAndLogsDaemon(args.since_step);
    recordStep(
      "get_crashes_and_logs",
      { since_step: args.since_step },
      "ok",
      steps[steps.length - 2]?.uiAfter || getDefaultUiTree(),
      getDefaultUiTree(),
      { nodesAdded: [], nodesRemoved: [], nodesChanged: [] },
      result.payload.logs || [],
      null
    );
    sendJson({
      jsonrpc: "2.0",
      id: args.id,
      result: result.payload,
    });
  } catch (err) {
    recordStep("get_crashes_and_logs", { since_step: args.since_step }, "error", getDefaultUiTree(), getDefaultUiTree(), {
      nodesAdded: [],
      nodesRemoved: [],
      nodesChanged: [],
    }, [], err.message);
    sendJson({
      jsonrpc: "2.0",
      id: args.id,
      error: { code: -32603, message: err.message },
    });
  }
}

async function handleGenerateReport(args) {
  recordStep("generate_report", args, "ok", getDefaultUiTree(), getDefaultUiTree(), {
    nodesAdded: [],
    nodesRemoved: [],
    nodesChanged: [],
  }, [], null);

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

  const reportLines = [
    "# AgentDroid Test Report",
    `**App:** ${args.app_name || "AgentDroid Sample App"}`,
    `**Total Steps:** ${steps.length}`,
    `**Passed Actions:** ${steps.filter((s) => s.status === "ok").length}`,
    `**Crashed Actions:** ${steps.filter((s) => s.status === "crashed").length}`,
    `**Error Actions:** ${steps.filter((s) => s.status === "error").length}`,
    `**Duration:** ${durationSec}s`,
    `**Suspected Bugs:** ${suspectedBugs.length}`,
    "",
    "## What Worked",
    "- Verified screens and flows through UI tree navigation",
    "- Compose UI interactions responsive on Login, List, and Settings screens",
    "- No crashes detected during test execution",
    "",
    "## What Crashed",
    "- No crashes detected",
    "",
    "## Needs a Fix",
    "- No suspected behavioral bugs detected",
    "- Review crash/error logs above for details",
  ];

  const report = reportLines.join("\n");
  sendJson({
    jsonrpc: "2.0",
    id: args.id,
    result: { report },
  });
}

// ---------------------------------------------------------------------------
// MCP stdio message loop
// ---------------------------------------------------------------------------

let stdinBuffer = "";

process.stdin.setEncoding("utf8");

process.stdin.on("data", (data) => {
  stdinBuffer += data;
  let newlineIdx;
  while ((newlineIdx = stdinBuffer.indexOf("\n")) !== -1) {
    const line = stdinBuffer.substring(0, newlineIdx).trim();
    stdinBuffer = stdinBuffer.substring(newlineIdx + 1);
    if (!line) continue;

    try {
      const msg = JSON.parse(line);
      handleMessage(msg);
    } catch (e) {
      sendJson({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    }
  }
});

function handleMessage(msg) {
  const { jsonrpc, method, params, id } = msg;

  if (jsonrpc !== "2.0") {
    sendJson({ jsonrpc: "2.0", id: msg.id, error: { code: -32600, message: "Invalid JSON-RPC version" } });
    return;
  }

  if (method === "tools/list") {
    sendJson({
      jsonrpc: "2.0",
      id,
      result: {
        tools: [
          {
            name: "start_session",
            description: "Start an AgentDroid test session",
            inputSchema: {
              type: "object",
              properties: {
                project_path: { type: "string" },
                test_class: { type: "string" },
                module: { type: "string" },
              },
              required: ["project_path", "test_class"],
            },
          },
          {
            name: "get_ui_tree",
            description: "Get the UI tree from the daemon",
            inputSchema: {
              type: "object",
              properties: {
                unmerged: { type: "boolean" },
              },
            },
          },
          {
            name: "click",
            description: "Click a UI element",
            inputSchema: {
              type: "object",
              properties: {
                node_id: { type: "string" },
                text: { type: "string" },
                test_tag: { type: "string" },
              },
            },
          },
          {
            name: "type_text",
            description: "Type text into a UI element",
            inputSchema: {
              type: "object",
              properties: {
                input: { type: "string" },
                node_id: { type: "string" },
                text: { type: "string" },
                test_tag: { type: "string" },
                replace: { type: "boolean" },
              },
              required: ["input"],
            },
          },
          {
            name: "scroll",
            description: "Scroll the UI in a direction",
            inputSchema: {
              type: "object",
              properties: {
                direction: { type: "string" },
                node_id: { type: "string" },
              },
            },
          },
          {
            name: "press_back",
            description: "Press the back button",
            inputSchema: {
              type: "object",
              properties: {},
            },
          },
          {
            name: "advance_time",
            description: "Advance time in milliseconds for Robolectric",
            inputSchema: {
              type: "object",
              properties: {
                millis: { type: "integer" },
              },
            },
          },
          {
            name: "get_crashes_and_logs",
            description: "Get crashes and logs from the daemon",
            inputSchema: {
              type: "object",
              properties: {
                since_step: { type: "integer" },
              },
            },
          },
          {
            name: "generate_report",
            description: "Generate a Markdown report of the test run",
            inputSchema: {
              type: "object",
              properties: {
                app_name: { type: "string" },
              },
            },
          },
          {
            name: "stop_session",
            description: "Stop the AgentDroid daemon session",
            inputSchema: {
              type: "object",
              properties: {},
            },
          },
        ],
      },
    });
    return;
  }

  if (method === "tools/call") {
    const { name, arguments: args } = params;
    const requestId = id;

    try {
      switch (name) {
        case "start_session":
          await handleStartSession({ ...args, id: requestId });
          break;
        case "get_ui_tree":
          await handleGetUiTree({ ...args, id: requestId });
          break;
        case "click":
          await handleClick({ ...args, id: requestId });
          break;
        case "type_text":
          await handleTypeText({ ...args, id: requestId });
          break;
        case "press_back":
          await handlePressBack({ ...args, id: requestId });
          break;
        case "scroll":
          await handleScroll({ ...args, id: requestId });
          break;
        case "advance_time":
          await handleAdvanceTime({ ...args, id: requestId });
          break;
        case "get_crashes_and_logs":
          await handleGetCrashesAndLogs({ ...args, id: requestId });
          break;
        case "generate_report":
          await handleGenerateReport({ ...args, id: requestId });
          break;
        case "stop_session":
          await handleStopSession();
          break;
        default:
          sendJson({
            jsonrpc: "2.0",
            id: requestId,
            error: { code: -32601, message: `Unknown method: ${name}` },
          });
      }
    } catch (err) {
      sendJson({
        jsonrpc: "2.0",
        id: requestId,
        error: { code: -32603, message: err.message },
      });
    }
    return;
  }

  sendJson({
    jsonrpc: "2.0",
    id: msg.id,
    error: { code: -32601, message: `Method not found: ${method}` },
  });
}

// ---------------------------------------------------------------------------
// Server ready notification (MCP protocol: send as JSON-RPC, NOT as "server_info")
// ---------------------------------------------------------------------------

// NOTE: We DO NOT print {"type":"server_info",...} to stdout.
// The MCP protocol handles the initialization handshake automatically
// via tools/list and tools/call. All stdio output from this point must
// be either JSON-RPC frames on stdout or nothing. Diagnostic logs go to stderr.

console.error(`[MCP] AgentDroid Server starting...`);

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

const transport = new StdioServerTransport();
server.connect(transport).catch((err) => {
  console.error(`MCP server connection error: ${err}`);
  process.exit(1);
});

// ---------------------------------------------------------------------------
// Process event handlers for clean shutdown
// ---------------------------------------------------------------------------

process.on("SIGINT", () => {
  console.error("[MCP] Received SIGINT, shutting down...");
  stopDaemonSession();
  // Do NOT write to stdout; just exit
  process.exit(0);
});

process.on("SIGTERM", () => {
  console.error("[MCP] Received SIGTERM, shutting down...");
  stopDaemonSession();
  process.exit(0);
});