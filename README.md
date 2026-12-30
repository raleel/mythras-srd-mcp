# Mythras Imperative SRD MCP Server

Unofficial, public, read-only remote **Model Context Protocol (MCP)** server exposing the English edition of the *Mythras Imperative* SRD ([srd.mythras.net](https://srd.mythras.net)) on Cloudflare Workers.

- **Live MCP endpoint:** `https://mcp.mythras.net/mcp` (Streamable HTTP)
- **Landing page:** `https://mcp.mythras.net/`
- **Health JSON:** `https://mcp.mythras.net/health`
- **Upstream SRD source:** [`raleel/mythras-srd`](https://github.com/raleel/mythras-srd) (`rules/en/` and `LICENSE`)

## Connecting an MCP Client

### Streamable HTTP (VTTs, web clients, agents)
```text
https://mcp.mythras.net/mcp
```

### Claude Desktop (via `mcp-remote`)
```json
{
  "mcpServers": {
    "mythras-srd": {
      "command": "npx",
      "args": ["mcp-remote", "https://mcp.mythras.net/mcp"]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "mythras-srd": {
      "url": "https://mcp.mythras.net/mcp"
    }
  }
}
```

### MCP Inspector
```bash
npx @modelcontextprotocol/inspector
```
Select **Streamable HTTP** and connect to `https://mcp.mythras.net/mcp`.

## MCP Learning Guide (Architecture)

This repo is intentionally small, stateless, and readable—no D1, KV, Vectorize, or Durable Objects required—and exercises all three core MCP primitives:

| Primitive | File | What It Exposes |
|---|---|---|
| **Tools** | `src/mcp/server.ts` | `list_chapters`, `list_sections`, `search_rules`, `get_section` (safe 30,000-char cap) |
| **Resources** | `src/mcp/server.ts` | `srd://mythras-imperative/toc`, `srd://mythras-imperative/license`, 8 chapter resources, and `srd://mythras-imperative/sections/{chapterSlug}/{sectionSlug}` |
| **Prompts** | `src/mcp/server.ts` | `explain_rule`, `gm_ruling`, `lookup_stat_block` |
| **Parser** | `src/parser/markdown-parser.ts` | Parses `_sidebar.md` and splits `H1`–`H4` headings (preserving `H5`–`H6` stat-block subheadings inside `H4`) |
| **Search** | `src/search/search-engine.ts` | Prebuilt weighted BM25 inverted index (`title` 3x, `breadcrumb` 2x, `body` 1x) running in ~1 ms/query |
| **Sync Script** | `scripts/sync-srd.ts` | Fetches English chapters + `LICENSE` from `raleel/mythras-srd` and writes `src/generated/*.json` |
| **Worker Entry** | `src/index.ts` | Stateless `createMcpHandler` at `/mcp` with CORS, `/` HTML landing page, and `/health` JSON |

Because all URIs and index records are namespaced with `system: "mythras-imperative"`, adding *BRP UGE* (`brpugesrd.xyz`) later—either in this Worker or as a sister Worker at `https://mcp.brpugesrd.xyz`—requires no breaking changes to existing URIs or tools.

## Local Development

```bash
npm install
npm run sync       # Refresh English SRD chapters & rebuild src/generated/
npm run typecheck  # TypeScript check
npm test           # Vitest unit, MCP protocol, and HTTP tests
npm run dev        # Run locally with Wrangler
```

## Deployment & CI/CD

`wrangler.jsonc` configures a Cloudflare Worker with Custom Domain routing for `mcp.mythras.net`, `observability.enabled = true`, and `observability.traces.enabled = true`.

`.github/workflows/deploy.yml`:
- **`test`**: runs `npm run typecheck` and `npm test` on PRs and pushes to `main`.
- **`sync`**: runs weekly (and via `workflow_dispatch`), executes `npm run sync`, validates the bundle, and opens a pull request **only** if `src/generated/` changed.

Deployments to `https://mcp.mythras.net` are handled directly by **Cloudflare Workers Builds** on push to `main` (no `CLOUDFLARE_API_TOKEN` secret required in GitHub Actions).

## Security Note on Public CORS / Origin Handling

Because this server is strictly public, unauthenticated, and read-only, `src/index.ts` configures `allowedOriginHostnames: "*"` and permissive CORS headers so browser VTTs and web MCP clients can connect from any origin. **If authentication, user state, or write tools are ever added, restrict `allowedOriginHostnames` to explicit trusted hostnames and tighten CORS accordingly.**

## ORC License & Attribution

This is an **unofficial** SRD reference server hosting only Licensed Material under the ORC License from [`raleel/mythras-srd`](https://github.com/raleel/mythras-srd).

- **ORC Notice:** *Mythras Imperative* is licensed under the ORC License located at the Library of Congress and available online at [Paizo.com](https://paizo.com/community/blog/v5748dyo6sico) and others. All warranties are disclaimed as set forth therein.
- **Attribution:** *Based on Mythras Imperative, Written by Pete Nash and Lawrence Whitaker, and published by The Design Mechanism, Copyright 2023.* Parent work: *Mythras*, The Design Mechanism Copyright 2016, Written by Pete Nash and Lawrence Whitaker.
- **Reserved Material:** The names *Mythras* and *Mythras Imperative* (save for attribution), their logos, parent games *Mythras* and *Classic Fantasy*, and all artwork, graphics, and trade dress are Reserved Material.
