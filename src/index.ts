// stdio entry point — used by Claude Desktop and MCP Inspector (local mode)
// All tools and resources are defined in server.ts
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";

const server = createServer();
const transport = new StdioServerTransport();
await server.connect(transport);
