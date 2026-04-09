// HTTP entry point — used for remote/deployed servers (Railway, etc.)
// Clients connect via HTTP instead of stdio, so this server can run
// in the cloud and serve multiple users.
//
// Transport: Streamable HTTP (the MCP standard for remote servers)
// Each POST to /mcp gets its own fresh server instance (stateless mode).

import express from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer } from "./server.js";

const app = express();

// Parse incoming JSON bodies — MCP clients send JSON POST requests
app.use(express.json());

const PORT = process.env.PORT ?? 3000;

// ── GET /health ───────────────────────────────────────────────────────────────
// Railway and other hosting platforms ping this to know the server is alive.
app.get("/health", (_req, res) => {
  res.json({ status: "ok", server: "mcp-notion", version: "1.0.0" });
});

// ── POST /mcp ─────────────────────────────────────────────────────────────────
// This is the MCP endpoint. Clients send all MCP messages here.
// We create a fresh McpServer + transport per request (stateless mode).
app.post("/mcp", async (req, res) => {
  const server = createServer();

  // sessionIdGenerator: undefined = stateless (no persistent sessions)
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  // Clean up the transport when the client disconnects
  res.on("close", () => transport.close());

  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

// ── Start listening ───────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`MCP Notion server running`);
  console.log(`  Health:  http://localhost:${PORT}/health`);
  console.log(`  MCP:     http://localhost:${PORT}/mcp`);
  console.log(`\nTo test with Inspector:`);
  console.log(`  npx @modelcontextprotocol/inspector`);
  console.log(`  Then enter: http://localhost:${PORT}/mcp`);
});
