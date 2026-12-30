# Mythras Imperative SRD MCP Server — Design Document

**Date:** 2026-12-29  
**Status:** Ready for user approval (builder review complete)  
**Target host:** `https://mcp.mythras.net` (Cloudflare Workers Free plan)  
**Upstream source:** `raleel/mythras-srd` (`rules/en/` and `LICENSE`), backing `https://srd.mythras.net`

---

## 1. Intent & Why

This project creates a public, zero-install, free remote Model Context Protocol (MCP) server exposing the English edition of the *Mythras Imperative* SRD (`raleel/mythras-srd`, backing `https://srd.mythras.net`).

It serves two goals equally:

1. **Community utility:** Give GMs, players, game designers, and virtual tabletop (VTT) integrations a fast, live rules reference over MCP without requiring local file clones.
2. **MCP learning project:** Provide a clean, readable, well-structured codebase that exercises all three core MCP primitives (**Tools**, **Resources**, and **Prompts**) over modern stateless Streamable HTTP transport.

The first release covers *Mythras Imperative* (English only). Internal URIs, schemas, and data loaders are namespaced with a `system` key (`mythras-imperative`) so *BRP UGE* (`brpugesrd.xyz`) can be added later—either in the same Worker or as a sister Worker at `https://mcp.brpugesrd.xyz`—without breaking URIs or rewriting server logic.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Serve all **8 English chapters** of *Mythras Imperative* from `raleel/mythras-srd/rules/en/`:
  - `README.md` (Introduction)
  - `0002_Characters.md` (Characters)
  - `0003_Skills.md` (Skills)
  - `0004_Game_System.md` (Game System)
  - `0005_Combat.md` (Combat)
  - `0006_Vehicles.md` (Vehicles)
  - `0007_Magic.md` (Magic and Powers)
  - `0008_Creatures.md` (Creatures)
  - Total: ~285 KB of Markdown, 0 images.
- Expose a public, read-only Streamable HTTP MCP endpoint at `https://mcp.mythras.net/mcp`.
- Exercise all three core MCP primitives cleanly:
  - **Tools** for browsing chapters/sections, ranked full-text search, and targeted section retrieval.
  - **Resources** (static and template) for direct reading of the TOC, ORC License, chapters, and individual sections.
  - **Prompts** for starter GM, player, and rules-lookup workflows.
- Host for **$0/month** on Cloudflare Workers with zero sleep/cold-start delays and a custom domain (`mcp.mythras.net`, DNS already managed on Cloudflare).
- Provide a self-contained HTML landing page at `/` with client setup snippets (native Streamable HTTP, Claude Desktop via `mcp-remote`, Cursor, MCP Inspector, VTT clients) and full ORC License attribution.
- Keep the codebase modular and approachable as a learning project.
- Support easy refreshes when `raleel/mythras-srd` updates via a sync script and GitHub Actions workflow.

### Non-Goals (v1)
- The 42 non-English translation directories under `raleel/mythras-srd/rules/`.
- *BRP UGE* (`raleel/brpugesrd`) and *Classic Fantasy Imperative* (`raleel/cfi-srd`) content (deferred; `system` namespace preserves clean future expansion).
- Structured entity/stat-block parsers (e.g., typed JSON objects for individual creatures, spells, weapons, or vehicles).
- Dice rolling, random character generation (`imperative-char-gen.js`), or persistent campaign state.
- Authentication, API keys, user accounts, or write operations.

### Anti-Goals
- **Over-engineering storage:** Do not add D1, KV, Vectorize, or Durable Objects when ~285 KB of static rules text fits trivially in a stateless Worker bundle.
- **Blowing out client context windows:** Do not return entire 76 KB chapters (such as `0005_Combat.md`) blindly from search queries or careless parent-section lookups.
- **ORC License omissions:** Do not omit or misstate the ORC Notice, Attribution, or Reserved Material notice.
- **Fragile Markdown parsing:** Do not rely on brittle custom regex parsers for individual stat blocks that break on minor upstream formatting edits.

---

## 3. Constraints

- **Cloudflare Workers Free Plan:**
  - **$0/month**, 100,000 requests/day.
  - **64 MiB uncompressed** Worker bundle limit (~285 KB Markdown + prebuilt index is <1% of the limit).
  - **10 ms CPU time per request** — requires a prebuilt search index loaded at module/build time so queries complete in roughly <1–2 ms.
- **Runtime & SDK:**
  - Stateless Streamable HTTP MCP server using Cloudflare's `agents` (`createMcpHandler` from `agents/mcp/server`) + MCP SDK v2 (`@modelcontextprotocol/server`) + `zod`.
  - No Durable Objects, no WebSocket session state.
  - In `wrangler.jsonc`: enable `nodejs_compat` compatibility flag, use a current `compatibility_date`, and set both `observability.enabled: true` and `observability.traces.enabled: true`.
- **Custom Domain:**
  - `mythras.net` DNS is already hosted on Cloudflare (zone `d9f0994dd1c31ab48451c2fe7463132b`).
  - Verified read-only: no existing DNS record for `mcp.mythras.net`, so binding `mcp.mythras.net` via Wrangler Custom Domain routing (`routes` with `custom_domain: true`) has no DNS conflicts.
- **ORC Licensing:**
  - Reproduce the upstream ORC Notice, Attribution, and Reserved Material notice from `raleel/mythras-srd/LICENSE` on:
    1. The `/` HTML landing page.
    2. The repository `README.md`.
    3. The `srd://mythras-imperative/license` MCP Resource.
  - Attribution text from upstream `LICENSE`:
    - *Based on Mythras Imperative, Written by Pete Nash and Lawrence Whitaker, and published by The Design Mechanism, Copyright 2023*
    - Upstream Reserved Material base: *Mythras*, The Design Mechanism Copyright 2016, Written by Pete Nash and Lawrence Whitaker. (Note: upstream `LICENSE` contains the typo `Pete NashNash`; normalize cleanly to `Pete Nash` in display text or note verbatim in the mirrored license file.)
  - Clearly note that *"Mythras"* and *"Mythras Imperative"* are Reserved Material save for attribution, that ORC explicitly permits AI use of Licensed Material, and label this server as an **unofficial** SRD reference server.
- **Browser / VTT CORS & Origin Handling:**
  - Web-based MCP clients (MCP Inspector, Cloudflare AI Playground, browser-hosted VTTs) connect from arbitrary origins.
  - Because this server is strictly public, unauthenticated, and read-only, respond to `OPTIONS` preflight requests and include permissive CORS headers on `/mcp` and `/health`.
  - Configure `createMcpHandler` with `allowedOriginHostnames: "*"`, accompanied by a prominent code comment warning that **if authentication or private/write tools are ever added, Origin validation must be restricted to explicit allowlisted hostnames**.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Outcome |
|---|---|---|---|
| **1. TypeScript + Official MCP SDK on Cloudflare Workers** | Build-time heading/search index bundled directly into a stateless Worker using `createMcpHandler` + `@modelcontextprotocol/server`. | $0/month, 100k req/day, zero sleep, native free Custom Domains on Cloudflare DNS. Requires domain DNS on Cloudflare (now done). | **Chosen** |
| **2. TypeScript + Official MCP SDK on Deno Deploy** | Same indexed SRD bundle deployed from GitHub to Deno Deploy. | Up to 5 free custom subdomains via plain CNAME + TXT at any registrar, zero sleep. Smaller free-tier quota and occasional npm/Deno quirks; unnecessary now that DNS is on Cloudflare. | Rejected |
| **3. TypeScript + Official MCP SDK on Vercel Hobby** | Node.js serverless function at `/mcp` with static `/` page. | Standard Node runtime and plain CNAME custom domains, but strictly non-commercial Hobby license and serverless cold starts. | Rejected |

*Also eliminated earlier:* FastMCP Cloud (custom domains restricted to Enterprise tier) and Render free tier (sleeps after 15 minutes, causing 30–60s MCP client timeouts).

---

## 5. Design Details

### User Decisions
- Host on **Cloudflare Workers** free tier.
- Attach a custom subdomain on `mythras.net`.
- Scope v1 to **`srd.mythras.net` (*Mythras Imperative*) English only**.
- **Option A** rules-text reference (clean Markdown browsing, search, and retrieval—no structured entity parsers).
- Public, read-only server that serves GMs/players/designers/VTTs and doubles as a hands-on MCP learning project.

### Architecture & Implementation Decisions (Our Calls)

- **Subdomain & Repo Name (`Our call`):**
  - Live URL: `https://mcp.mythras.net`
  - Repository: new standalone repo `raleel/mythras-srd-mcp` (does not exist yet; created locally at `C:\Users\D3K105\.gemini\antigravity\scratch\mythras-srd-mcp` during implementation, with GitHub repo creation and CI secret setup treated as explicit deployment steps).
- **Multi-SRD-Ready Namespacing (`Our call`):**
  - Every resource URI, index metadata record, and health payload carries `system: "mythras-imperative"`.
  - Adding `brp-uge` later requires only a new data source entry rather than changing URI schemes or tool contracts.
- **Source Ingestion & Heading Chunking (`Our call`):**
  - A build/sync script (`npm run sync`) reads the chapter list **above the `---` divider** in `raleel/mythras-srd/rules/en/_sidebar.md` (the 8 English chapters) plus `LICENSE` from GitHub, recording the upstream commit SHA and build timestamp.
  - Observed upstream structure across those 8 files:
    - Every chapter has exactly 1 `H1`.
    - Heading levels can skip: e.g., `0007_Magic.md` has 7 `H2`, 0 `H3`, 56 `H4`; `0008_Creatures.md` has 2 `H2`, 0 `H3`, 48 `H4`.
    - There are 54 `H5`–`H6` headings across the corpus (sub-blocks inside creature, vehicle, and combat entries).
  - **Chunking rule:** Split sections at `H1`–`H4` boundaries, keeping `H5`–`H6` headings and their content intact inside their parent `H4` section so stat blocks and Markdown tables are never fragmented.
  - **Section IDs:** Deterministic, readable `<chapterSlug>/<sectionSlug>` IDs (e.g., `combat/attack`), disambiguated with a numeric suffix if duplicate heading slugs occur within the same chapter.
  - **Metadata per section:** `id`, `system`, `chapter` (`chapterSlug`), `chapterTitle`, `title`, `level` (1–4), `parentId`, `childIds`, `breadcrumb` (e.g., `["Combat", "Combat Actions", "Proactive Actions", "Attack"]`), `body` (own Markdown text before the next `H1`–`H4`), `charCount`, and `sourceUrl` pointing to `https://srd.mythras.net/#/en/<filename>` (with Docsify-compatible heading anchor where applicable).
  - **Committed snapshot:** Store generated JSON data in `src/generated/` and commit it to the repo so local development, tests, and offline builds are deterministic and reproducible.
- **Search Engine (`Our call`):**
  - Prebuilt lightweight inverted/BM25 search index (serialized `minisearch` index or compact custom BM25 index) bundled into the Worker so queries stay well under the 10 ms CPU budget.
  - Boost `title` and `breadcrumb` matches over `body` matches.
  - Optional `chapter` filter and `limit` parameter (default `5`, max `20`).
  - Returns ranked snippets (~250 characters centered around the best match) along with `sectionId`, `chapter`, `breadcrumb`, `title`, `score`, and `sourceUrl`.
- **MCP Surface (`Our call`):**

  **Tools** (4 tools):
  1. `list_chapters()`
     - Returns all 8 chapters: `slug`, `title`, `sectionCount`, `charCount`, top-level `H2` headings, and `sourceUrl`.
  2. `list_sections({ chapter, parentSectionId? })`
     - Lists sections under a chapter or a specific parent section: `id`, `title`, `level`, `breadcrumb`, `charCount`, `hasChildren`.
  3. `search_rules({ query, chapter?, limit? })`
     - Ranked full-text search returning snippets and section metadata (never dumps whole chapters).
  4. `get_section({ sectionId, includeSubsections? })`
     - Returns Markdown for a specific section (or chapter root).
     - Defaults `includeSubsections` to `false` so clients do not accidentally pull 76 KB of `Combat`.
     - When `includeSubsections` is `false` and children exist, appends a compact list of child `sectionId`s (with titles and sizes) so the model can drill in selectively.
     - When `includeSubsections` is `true` and total output exceeds a safety cap (30,000 chars), truncates cleanly at a section boundary and lists the remaining unreturned child `sectionId`s for pagination.
     - Includes `sourceUrl` and a brief ORC attribution line.

  **Resources:**
  - `srd://mythras-imperative/toc` — Full Table of Contents across all 8 chapters.
  - `srd://mythras-imperative/license` — Full ORC License notice, Attribution, and Reserved Material notice.
  - `srd://mythras-imperative/chapters/<chapterSlug>` — 8 static resources (enumerable via `resources/list`) returning each full chapter's Markdown.
  - `srd://mythras-imperative/sections/{chapterSlug}/{sectionSlug}` — Resource template for reading any individual section directly.

  **Prompts** (3 prompts):
  1. `explain_rule({ topic })` — Instructs the LLM to search and read the relevant SRD sections and explain the rule clearly with section citations and `sourceUrl` links.
  2. `gm_ruling({ situation })` — Instructs the LLM to consult relevant SRD mechanics and give a concise, table-ready GM ruling grounded strictly in the SRD.
  3. `lookup_stat_block({ name })` — Instructs the LLM to locate a creature, vehicle, weapon, or spell in the SRD and present its stats/rules verbatim.

- **HTTP Routes (`Our call`):**
  - `POST`, `GET`, `DELETE`, `OPTIONS /mcp` — Stateless Streamable HTTP MCP handler via `createMcpHandler` (with CORS headers and explicit `allowedOriginHostnames: "*"` note).
  - `GET /` — Self-contained HTML landing page with overview, list of Tools/Resources/Prompts, copy-paste client setup snippets (Streamable HTTP URL, Claude Desktop via `mcp-remote`, Cursor, MCP Inspector), links to `srd.mythras.net` and the GitHub repo, and full ORC Notice/Attribution.
  - `GET /health` — JSON status response: `{ status, system, chapters, sections, sourceCommit, builtAt }`.
  - Any other path returns `404`.
- **Syncing & Deployment (`Our call`):**
  - `npm run sync` fetches the latest English chapter Markdown + `LICENSE` from `raleel/mythras-srd` and regenerates `src/generated/`.
  - `.github/workflows/deploy.yml` runs tests on PRs and pushes, supports manual dispatch (`workflow_dispatch`), runs a weekly scheduled sync check that **opens a PR** (using `pull-requests: write`) only when upstream `raleel/mythras-srd` has changed (so changes are reviewed before publishing), and deploys to Cloudflare Workers via Wrangler on push to `main` using `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets (configured during initial repo setup; no `account_id` hard-coded in `wrangler.jsonc`).

---

## 6. What's Left to the Builder

- Exact TypeScript project layout, `tsconfig.json`, `package.json`, `wrangler.jsonc`, and `wrangler types` generation.
- Choice between serialized `minisearch` vs. a small custom BM25 inverted index (provided it stays compact, runs comfortably under 10 ms CPU on Workers, and handles multi-word queries + title/breadcrumb boosting well).
- Exact HTML/CSS styling of the `/` landing page.
- Exact slugification and Docsify anchor generation details (must handle punctuation and duplicate headings deterministically).
- Unit and integration tests covering:
  - Heading parsing (including `H2 -> H4` skips and keeping `H5`–`H6` inside `H4`).
  - Search ranking and snippet generation.
  - MCP protocol invocations for every Tool, Resource, Resource Template, and Prompt.
  - HTTP routing (`/`, `/health`, `/mcp` + `OPTIONS` preflight CORS).
- Local verification with `wrangler dev` and MCP Inspector before deploying to `mcp.mythras.net`.
