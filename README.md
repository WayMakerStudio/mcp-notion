# mcp-notion

MCP server for Notion. Connects AI agents like Claude to your Notion workspace so they can read and write databases and pages through natural language.

## What it does

| Tool | Description |
|---|---|
| `query-database` | List pages from any Notion database with optional filters |
| `get-page` | Read all properties of a single page by ID |
| `create-page` | Create a new page (row) in a database |
| `update-page` | Update properties on an existing page |

**Resource:** `notion://workspace` — confirms the integration is connected and shows the bot user info.

## Prerequisites

- Node.js 18+
- A Notion account
- A Notion Internal Integration (see setup below)

## Setup

### 1. Create a Notion integration

1. Go to [notion.so/my-integrations](https://www.notion.so/my-integrations)
2. Click **New integration**
3. Name it (e.g. `MCP Forge`), set type to **Internal**
4. Click **Submit**, then copy the **Internal Integration Secret** (starts with `ntn_...`)

### 2. Share your databases with the integration

For each Notion database you want to access:
1. Open the database full-screen in Notion
2. Click **···** (top right) → **Connect to** → select your integration

### 3. Configure environment

```bash
cp .env.example .env
```

Edit `.env`:
```
NOTION_TOKEN=ntn_your_token_here
```

### 4. Install and build

```bash
npm install
npm run build
```

## Running

### Local (stdio) — for Claude Desktop and MCP Inspector

```bash
npm run start:stdio
```

### Remote (HTTP) — for hosted/deployed use

```bash
npm start
```

Server runs on port 3000 by default. Set `PORT` in `.env` to change it.

## Testing with MCP Inspector

### stdio mode
```bash
npm run inspect
```

### HTTP mode
```bash
npm start          # in one terminal
npm run inspect:http   # in another terminal
# Enter: http://localhost:3000/mcp
```

## Claude Desktop setup

Add to `%APPDATA%\Claude\claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "notion": {
      "command": "node",
      "args": ["C:\\absolute\\path\\to\\mcp-notion\\build\\index.js"]
    }
  }
}
```

Restart Claude Desktop after saving.

## Usage examples

Once connected to Claude Desktop, you can say:

- *"Show me the last 5 entries in my Learning Journal database"*
- *"Create a new entry in MCP Servers Built for mcp-notion, Status = Testing, Tools Exposed = 4"*
- *"Update the mcp-notion entry — change Status to Deployed"*
- *"What's in my Revenue & Outreach database?"*

## Property format reference

When Claude constructs properties, it uses Notion's format. For reference:

| Property type | Format |
|---|---|
| Title | `{"Name": {"title": [{"text": {"content": "value"}}]}}` |
| Text | `{"Notes": {"rich_text": [{"text": {"content": "value"}}]}}` |
| Select | `{"Status": {"select": {"name": "Done"}}}` |
| Date | `{"Date": {"date": {"start": "2024-01-15"}}}` |
| Number | `{"Hours": {"number": 2.5}}` |
| Checkbox | `{"Done": {"checkbox": true}}` |

## Deployment (Railway)

```bash
railway login
railway init
railway up
```

Set `NOTION_TOKEN` in Railway environment variables. The `/health` endpoint confirms the server is running.

## Finding database IDs

Open any database full-screen in Notion. The ID is in the URL:
`notion.so/workspace/`**`6eb022f5bdf6492fb6e2f3bf00f864f7`**`?v=...`
