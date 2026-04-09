import "dotenv/config";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@notionhq/client";
import { z } from "zod";

const notionToken = process.env.NOTION_TOKEN;
if (!notionToken) {
  throw new Error("Missing NOTION_TOKEN in .env");
}

// One Notion client shared across all tool calls.
// The Client handles auth headers and retries automatically.
const notion = new Client({ auth: notionToken });

// ── Property simplifier ────────────────────────────────────────────────────────
// Notion returns verbose property objects. This extracts the plain value.
// Example: { type: "title", title: [{ plain_text: "My Page" }] } → "My Page"
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractPropertyValue(property: any): unknown {
  switch (property.type) {
    case "title":
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return property.title.map((t: any) => t.plain_text).join("");
    case "rich_text":
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return property.rich_text.map((t: any) => t.plain_text).join("");
    case "number":
      return property.number;
    case "select":
      return property.select?.name ?? null;
    case "multi_select":
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return property.multi_select.map((s: any) => s.name);
    case "date":
      return property.date?.start ?? null;
    case "checkbox":
      return property.checkbox;
    case "url":
      return property.url;
    case "email":
      return property.email;
    case "phone_number":
      return property.phone_number;
    case "status":
      return property.status?.name ?? null;
    case "people":
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return property.people.map((p: any) => p.name ?? p.id);
    case "relation":
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return property.relation.map((r: any) => r.id);
    default:
      // Return a placeholder for property types we don't handle yet
      return `[${property.type}]`;
  }
}

// ── Page simplifier ────────────────────────────────────────────────────────────
// Converts a raw Notion page response into a clean, readable object.
// Keeps the id and url (needed for follow-up get/update calls).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function simplifyPage(page: any): Record<string, unknown> {
  const properties: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(page.properties)) {
    properties[key] = extractPropertyValue(value);
  }

  return {
    id: page.id,
    url: page.url,
    created_time: page.created_time,
    last_edited_time: page.last_edited_time,
    properties,
  };
}

// ── Server factory ─────────────────────────────────────────────────────────────
// Both the stdio and HTTP entry points call this to get a configured server.
export function createServer(): McpServer {
  const server = new McpServer({
    name: "mcp-notion",
    version: "1.0.0",
  });

  // ── TOOL 1: query-database ─────────────────────────────────────────────────
  // Fetches pages from a database. This is the main "read" tool.
  // Use the database ID from the Notion URL: notion.so/<workspace>/<database-id>?v=...
  server.registerTool(
    "query-database",
    {
      title: "Query Database",
      description:
        "Returns pages from a Notion database. Accepts an optional filter in Notion filter format. Returns simplified page objects with all property values readable as plain text.",
      inputSchema: {
        database_id: z
          .string()
          .describe(
            "The Notion database ID. Found in the database URL after the workspace name."
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(10)
          .describe("Maximum number of pages to return (1–100, default 10)"),
        filter: z
          .string()
          .optional()
          .describe(
            'Optional filter as a JSON string using Notion filter format. Example: {"property":"Status","select":{"equals":"Done"}}'
          ),
      },
    },
    async ({ database_id, limit, filter }) => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const params: any = {
          database_id,
          page_size: limit ?? 10,
        };

        if (filter) {
          params.filter = JSON.parse(filter);
        }

        const response = await notion.databases.query(params);
        const pages = response.results.map(simplifyPage);

        return {
          content: [{ type: "text", text: JSON.stringify(pages, null, 2) }],
        };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [
            { type: "text", text: `Error querying database: ${message}` },
          ],
        };
      }
    }
  );

  // ── TOOL 2: get-page ───────────────────────────────────────────────────────
  // Retrieves a single page's properties by ID.
  // Use this when you already know the page ID (e.g. from a query-database result).
  server.registerTool(
    "get-page",
    {
      title: "Get Page",
      description:
        "Returns the properties of a single Notion page by its ID. Use this to read a specific entry after finding it with query-database.",
      inputSchema: {
        page_id: z
          .string()
          .describe(
            "The Notion page ID. Found in the page URL or in query-database results."
          ),
      },
    },
    async ({ page_id }) => {
      try {
        const page = await notion.pages.retrieve({ page_id });
        return {
          content: [
            { type: "text", text: JSON.stringify(simplifyPage(page), null, 2) },
          ],
        };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [
            { type: "text", text: `Error retrieving page: ${message}` },
          ],
        };
      }
    }
  );

  // ── TOOL 3: create-page ────────────────────────────────────────────────────
  // Creates a new page (a new row) in a database.
  // Properties must use Notion's own format — the description shows examples.
  server.registerTool(
    "create-page",
    {
      title: "Create Page",
      description: `Creates a new page (row) in a Notion database.

The properties field must use Notion's property format as a JSON string. Common formats:

Title field:    {"Name": {"title": [{"text": {"content": "My entry"}}]}}
Text field:     {"Notes": {"rich_text": [{"text": {"content": "Some text"}}]}}
Select field:   {"Status": {"select": {"name": "In Progress"}}}
Date field:     {"Date": {"date": {"start": "2024-01-15"}}}
Number field:   {"Hours": {"number": 2.5}}
Checkbox field: {"Done": {"checkbox": true}}

Combine multiple properties in one object:
{"Name": {"title": [{"text": {"content": "My entry"}}]}, "Hours": {"number": 2}}`,
      inputSchema: {
        database_id: z
          .string()
          .describe("The Notion database ID to create the page in"),
        properties: z
          .string()
          .describe(
            "Page properties as a JSON string using Notion property format (see tool description for examples)"
          ),
      },
    },
    async ({ database_id, properties }) => {
      try {
        const parsedProperties = JSON.parse(properties);
        const page = await notion.pages.create({
          parent: { database_id },
          properties: parsedProperties,
        });

        return {
          content: [
            {
              type: "text",
              text: `Page created successfully:\n${JSON.stringify(simplifyPage(page), null, 2)}`,
            },
          ],
        };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [
            { type: "text", text: `Error creating page: ${message}` },
          ],
        };
      }
    }
  );

  // ── TOOL 4: update-page ────────────────────────────────────────────────────
  // Updates properties on an existing page.
  // Only include the fields you want to change — others are left untouched.
  server.registerTool(
    "update-page",
    {
      title: "Update Page",
      description: `Updates properties on an existing Notion page. Only include the properties you want to change — all others are left as-is.

The properties field must use Notion's property format as a JSON string. Common formats:

Title field:    {"Name": {"title": [{"text": {"content": "New title"}}]}}
Text field:     {"Notes": {"rich_text": [{"text": {"content": "Updated text"}}]}}
Select field:   {"Status": {"select": {"name": "Done"}}}
Date field:     {"Date": {"date": {"start": "2024-01-15"}}}
Number field:   {"Hours": {"number": 3}}
Checkbox field: {"Done": {"checkbox": true}}`,
      inputSchema: {
        page_id: z
          .string()
          .describe("The Notion page ID to update"),
        properties: z
          .string()
          .describe(
            "Properties to update as a JSON string using Notion property format (see tool description for examples)"
          ),
      },
    },
    async ({ page_id, properties }) => {
      try {
        const parsedProperties = JSON.parse(properties);
        const page = await notion.pages.update({
          page_id,
          properties: parsedProperties,
        });

        return {
          content: [
            {
              type: "text",
              text: `Page updated successfully:\n${JSON.stringify(simplifyPage(page), null, 2)}`,
            },
          ],
        };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [
            { type: "text", text: `Error updating page: ${message}` },
          ],
        };
      }
    }
  );

  // ── RESOURCE: notion://workspace ───────────────────────────────────────────
  // Returns info about the connected workspace and bot user.
  // Claude can read this to confirm the integration is working and see the bot name.
  server.registerResource(
    "workspace-info",
    "notion://workspace",
    {
      title: "Notion Workspace Info",
      description:
        "Information about the connected Notion workspace and bot user. Confirms the integration is working.",
      mimeType: "application/json",
    },
    async () => {
      try {
        const user = await notion.users.me({});
        return {
          contents: [
            {
              uri: "notion://workspace",
              mimeType: "application/json",
              text: JSON.stringify(user, null, 2),
            },
          ],
        };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          contents: [
            {
              uri: "notion://workspace",
              mimeType: "application/json",
              text: JSON.stringify({ error: message }),
            },
          ],
        };
      }
    }
  );

  return server;
}
