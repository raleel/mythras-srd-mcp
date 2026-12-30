# Mythras Imperative SRD MCP Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy a public, free, read-only remote MCP server on Cloudflare Workers (`https://mcp.mythras.net`) exposing the English edition of the *Mythras Imperative* SRD (`raleel/mythras-srd`) via Tools, Resources, and Prompts.

**Architecture:** A build-time sync script fetches the 8 English chapters and `LICENSE` from `raleel/mythras-srd`, splits headings (`H1`–`H4`, keeping `H5`–`H6` inside `H4`), and compiles a committed JSON bundle + prebuilt BM25 search index under `src/generated/`. A stateless Cloudflare Worker serves Streamable HTTP MCP at `/mcp` using `@modelcontextprotocol/server` v2 + `createMcpHandler` (`agents/mcp/server`), a self-contained HTML landing page with ORC attribution at `/`, and JSON status at `/health`.

**Tech Stack:** TypeScript, Cloudflare Workers (`wrangler`), `agents` (`agents/mcp/server`), `@modelcontextprotocol/server` (v2), `zod`, `vitest`, `tsx`, GitHub Actions.

**Spec:** `C:\Users\D3K105\.gemini\antigravity\brain\44f3fabf-28fa-48bc-80f9-cdc0377d6ea0\2026-12-29-mythras-srd-mcp-design.md` (copied into `docs/superpowers/specs/2026-12-29-mythras-srd-mcp-design.md` in Task 1).

## Global Constraints

- **Project directory & repo:** Local path `C:\Users\D3K105\.gemini\antigravity\scratch\mythras-srd-mcp`; target GitHub repository `raleel/mythras-srd-mcp` (does not exist yet).
- **Environment prerequisite:** `C:\Program Files\Git\cmd\git.exe` is installed on Windows (may need explicit path if not on sandbox PATH). `node`/`npm` are not currently on PATH and must be installed/verified (Node.js >= 20 LTS) before running `npm` commands.
- **Cloudflare Workers Free plan:** $0/month, 100,000 requests/day, 64 MiB uncompressed bundle limit, **10 ms CPU time per request** (prebuilt search index queries must run in <2 ms).
- **Stateless MCP server only:** Use `createMcpHandler` from `agents/mcp/server`, `McpServer` and `ResourceTemplate` from `@modelcontextprotocol/server`, and `zod`. Do NOT add Durable Objects, D1, KV, or Vectorize.
- **Wrangler config (`wrangler.jsonc`):** Set `"compatibility_date": "2026-12-29"` (enables `nodejs_compat` automatically), `"observability": { "enabled": true, "traces": { "enabled": true } }`, and Custom Domain route `{ "pattern": "mcp.mythras.net", "custom_domain": true }`. Do NOT hard-code `account_id` (rely on CI secrets / `wrangler login`). Zone `d9f0994dd1c31ab48451c2fe7463132b` (`mythras.net`) has no conflicting record for `mcp.mythras.net`.
- **System namespace:** Use `system: "mythras-imperative"` across all URIs (`srd://mythras-imperative/...`), index records, and `/health`.
- **Scope (v1):** English chapters above the `---` divider in `raleel/mythras-srd/rules/en/_sidebar.md` (`README.md`, `0002_Characters.md` .. `0008_Creatures.md`; 8 chapters, ~285 KB, 0 images) plus `LICENSE`.
- **ORC Licensing:** Reproduce the ORC Notice, Attribution (*"Based on Mythras Imperative, Written by Pete Nash and Lawrence Whitaker, and published by The Design Mechanism, Copyright 2023"*), and Reserved Material notice on `/`, in `README.md`, and in `srd://mythras-imperative/license`. Label the server as an unofficial SRD reference server. Normalize upstream typo `Pete NashNash` to `Pete Nash` in display text.
- **Public read-only CORS/Origin handling:** Configure `createMcpHandler` with `route: "/mcp"`, `allowedHostnames: ["mcp.mythras.net", "localhost", "127.0.0.1"]`, `allowedOriginHostnames: "*"` accompanied by a prominent code comment warning that Origin validation must be restricted if authentication or write tools are ever added, plus permissive wildcard CORS headers and `OPTIONS` preflight support on `/mcp` and `/health`.
- **Safe section truncation:** `get_section` defaults `includeSubsections` to `false` (appending compact child `sectionId`s when children exist). When `includeSubsections` is `true`, cap output at **30,000 chars**, truncating cleanly at a section boundary and listing remaining child `sectionId`s.

## Review Focus

1. **Fenced code blocks with `#` lines:** Markdown code fences containing `#` comments must not be parsed as headings or split sections (pinned in Task 2).
2. **Skipped heading levels & stat-block subheadings:** `H2 -> H4` skips (as in `0007_Magic.md` and `0008_Creatures.md`) must link `H4` cleanly to its `H2` parent, and `H5`–`H6` headings must remain intact inside their parent `H4` body (pinned in Task 2).
3. **Duplicate heading titles within a chapter:** Repeated heading slugs in one chapter must get unique, deterministic `-2`/`-3` suffixed `sectionId`s without overwriting earlier sections (pinned in Task 2).
4. **Empty/punctuation-only queries and unknown IDs/URIs:** Empty/whitespace/punctuation-only search queries must return `[]`, and unknown `chapter`, `sectionId`, or resource URIs must return clean structured MCP errors (`isError: true` for tools, clean error for unknown resources) without unhandled throws (pinned in Tasks 3, 4, 5).
5. **Oversized chapter retrieval & cross-origin VTT requests:** `get_section("combat", true)` (~76 KB) must truncate cleanly at a section boundary under 30,000 chars with `remainingChildIds`; cross-origin `OPTIONS /mcp` preflight and `POST /mcp` from an arbitrary VTT origin must succeed with CORS headers instead of `403` (pinned in Tasks 4, 6).

## File Structure

| Path | Responsibility |
|---|---|
| `package.json`, `tsconfig.json`, `wrangler.jsonc`, `vitest.config.ts`, `.gitignore` | Project config, scripts, Workers config, test runner |
| `src/types.ts` | Shared TypeScript interfaces for SRD records, search index, and health payload |
| `src/parser/markdown-parser.ts` | Parse `_sidebar.md` and split chapter Markdown (`H1`–`H4`, keeping `H5`–`H6`) |
| `src/search/search-engine.ts` | Tokenizer, BM25 index builder, and fast query/snippet engine |
| `scripts/sync-srd.ts` | Fetch upstream English chapters + `LICENSE` from `raleel/mythras-srd` and emit generated JSON |
| `src/generated/srd-bundle.json` | Committed snapshot of parsed chapters, sections, license, commit SHA, and timestamp |
| `src/generated/search-index.json` | Committed prebuilt BM25 inverted index |
| `src/data/srd-store.ts` | Read-only store for chapter/section browsing, search, safe truncated retrieval, TOC, license, and health |
| `src/mcp/server.ts` | `McpServer` factory registering 4 Tools, static + template Resources, and 3 Prompts |
| `src/web/landing-page.ts` | Self-contained HTML landing page with setup snippets and ORC attribution |
| `src/index.ts` | Cloudflare Worker HTTP entrypoint (`/`, `/health`, `/mcp` + CORS) |
| `tests/*.test.ts` | Unit, MCP protocol, and HTTP integration tests |
| `README.md` | Overview, MCP learning guide, setup snippets, dev commands, ORC notice |
| `.github/workflows/deploy.yml` | CI tests, weekly upstream sync PR workflow, and Cloudflare deploy on `main` |

---

### Task 1: Project Scaffolding, Prerequisites & Shared Types

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `wrangler.jsonc`
- Create: `vitest.config.ts`
- Create: `.gitignore`
- Create: `src/types.ts`
- Create: `docs/superpowers/specs/2026-12-29-mythras-srd-mcp-design.md` (copy of approved spec)
- Create: `docs/superpowers/plans/2026-12-29-mythras-srd-mcp-plan.md` (copy of this plan)
- Test: `tests/smoke.test.ts`

**Interfaces:**
- Produces in `src/types.ts`:
  - `export const SYSTEM_ID = "mythras-imperative" as const;`
  - `export interface SidebarEntry { slug: string; title: string; filename: string; order: number; }`
  - `export interface SectionRecord { id: string; system: string; chapter: string; chapterTitle: string; title: string; level: 1 | 2 | 3 | 4; parentId: string | null; childIds: string[]; breadcrumb: string[]; body: string; charCount: number; sourceUrl: string; }`
  - `export interface ChapterRecord { slug: string; system: string; title: string; filename: string; order: number; rootSectionId: string; sectionCount: number; charCount: number; topLevelHeadings: string[]; fullMarkdown: string; sourceUrl: string; }`
  - `export interface SrdBundle { system: string; sourceRepo: string; sourceCommit: string; builtAt: string; licenseMarkdown: string; attribution: string; chapters: ChapterRecord[]; sections: SectionRecord[]; }`
  - `export interface SerializedSearchIndex { docCount: number; avgFieldLengths: { title: number; breadcrumb: number; body: number }; docLengths: Record<string, { title: number; breadcrumb: number; body: number }>; postings: Record<string, Array<{ id: string; tfTitle: number; tfBreadcrumb: number; tfBody: number }>>; }`
  - `export interface SearchHit { sectionId: string; chapter: string; chapterTitle: string; title: string; breadcrumb: string[]; score: number; snippet: string; sourceUrl: string; }`
  - `export interface HealthInfo { status: "ok"; system: string; chapters: number; sections: number; sourceCommit: string; builtAt: string; }`

- [ ] **Step 1: Verify Node.js >= 20 LTS and Git prerequisites**
  - Check `node -v`, `npm -v`, and `& "C:\Program Files\Git\cmd\git.exe" --version`.
  - If `node`/`npm` are missing, ask user permission / install `OpenJS.NodeJS.LTS` via `winget install -e --id OpenJS.NodeJS.LTS` outside the sandbox and refresh PATH before continuing.
- [ ] **Step 2: Create project directory and initialize Git**
  - Create `C:\Users\D3K105\.gemini\antigravity\scratch\mythras-srd-mcp`, copy spec and plan into `docs/superpowers/specs/` and `docs/superpowers/plans/`, and run `git init -b main`.
- [ ] **Step 3: Write config files and `src/types.ts`**
  - `package.json`: `"type": "module"`, scripts: `dev` (`wrangler dev`), `deploy` (`wrangler deploy`), `typecheck` (`tsc --noEmit`), `test` (`vitest run`), `sync` (`tsx scripts/sync-srd.ts`).
  - `tsconfig.json`: strict ESNext/Bundler module resolution targeting Workers (`@cloudflare/workers-types`, `resolveJsonModule: true`).
  - `wrangler.jsonc`: `"name": "mythras-srd-mcp"`, `"main": "src/index.ts"`, `"compatibility_date": "2026-12-29"`, `"observability": { "enabled": true, "traces": { "enabled": true } }`, `"routes": [{ "pattern": "mcp.mythras.net", "custom_domain": true }]`.
  - `vitest.config.ts`: Node test environment matching `tests/**/*.test.ts`.
  - `.gitignore`: ignore `node_modules/`, `.wrangler/`, `dist/`, `.dev.vars`.
- [ ] **Step 4: Install dependencies and generate Worker types**
  - Run `npm install agents @modelcontextprotocol/server zod` and `npm install -D wrangler vitest tsx typescript @cloudflare/workers-types`.
  - Run `npx wrangler types`.
- [ ] **Step 5: Write failing smoke test in `tests/smoke.test.ts` and verify pass**
  - Assert `SYSTEM_ID === "mythras-imperative"`.
  - Run `npm run typecheck; npm test`. Expected: PASS.
- [ ] **Step 6: Commit**
  - `git add .` and `git commit -m "chore: scaffold project config and shared types"`

---

### Task 2: SRD Sidebar & Markdown Heading Parser

**Files:**
- Create: `src/parser/markdown-parser.ts`
- Test: `tests/markdown-parser.test.ts`

**Interfaces:**
- Consumes: `SidebarEntry`, `ChapterRecord`, `SectionRecord` from `src/types.ts`.
- Produces:
  - `export function slugify(text: string): string`
  - `export function parseSidebar(markdown: string): SidebarEntry[]`
  - `export function parseChapterMarkdown(entry: SidebarEntry, markdown: string, system: string): { chapter: ChapterRecord; sections: SectionRecord[] }`

- [ ] **Step 1: Write failing tests in `tests/markdown-parser.test.ts`**
  - `test("parseSidebar reads only links above --- divider and assigns ordered slugs")`: feeds sample `_sidebar.md` with 3 chapter links, `---`, and external links; expects 3 entries with `slug`, `title`, `filename`, `order` (`0, 1, 2`).
  - `test("parseChapterMarkdown ignores # lines inside fenced code blocks")`: feeds chapter with triple-backtick and tilde fences containing `# not a heading`; expects only real headings become sections.
  - `test("parseChapterMarkdown links skipped H2 -> H4 headings to H2 parent and keeps H5-H6 inside H4 body")`: feeds `H1`, `H2`, `H4` (with `H5` and `H6` sub-blocks); expects `H4.parentId` equals `H2.id`, `H4.breadcrumb` skips missing `H3`, and `H4.body` contains both `#####` and `######` blocks intact.
  - `test("parseChapterMarkdown disambiguates duplicate heading slugs deterministically")`: feeds two `#### Notes` sections in the same chapter; expects IDs `<slug>/notes` and `<slug>/notes-2`, both present in `sections`.
  - `test("parseChapterMarkdown attaches Docsify sourceUrl and chapter topLevelHeadings")`: checks `sourceUrl` starts with `https://srd.mythras.net/#/en/<filename>` and `topLevelHeadings` matches `H2` titles.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run tests/markdown-parser.test.ts`
  - Expected: FAIL (`Cannot find module '../src/parser/markdown-parser'`).
- [ ] **Step 3: Implement `slugify`, `parseSidebar`, and `parseChapterMarkdown` in `src/parser/markdown-parser.ts`**
  - Track active fenced code block delimiter (`` ``` `` or `~~~`) so code lines are never parsed as headings.
  - Maintain a heading stack keyed by numeric level (`1`–`4`) to resolve `parentId`, `childIds`, and `breadcrumb` across skipped levels.
  - Normalize CRLF to LF; trim leading/trailing blank lines on section bodies; compute `charCount` from `body.length`.
  - Build `sourceUrl` as `https://srd.mythras.net/#/en/${entry.filename.replace(/\.md$/i, "")}` for chapter root and append `?id=${slugify(title)}` for child sections (Docsify anchor convention).
- [ ] **Step 4: Run tests to verify they pass**
  - Run: `npx vitest run tests/markdown-parser.test.ts`
  - Expected: PASS (5/5).
- [ ] **Step 5: Commit**
  - `git add src/parser/markdown-parser.ts tests/markdown-parser.test.ts`
  - `git commit -m "feat: add SRD sidebar and H1-H4 markdown parser"`

---

### Task 3: Prebuilt BM25 Search Engine & Upstream Sync Script

**Files:**
- Create: `src/search/search-engine.ts`
- Create: `scripts/sync-srd.ts`
- Generate: `src/generated/srd-bundle.json`, `src/generated/search-index.json`
- Test: `tests/search-engine.test.ts`

**Interfaces:**
- Consumes: `SectionRecord`, `SerializedSearchIndex`, `SearchHit`, `SrdBundle`, `SYSTEM_ID` from `src/types.ts`; `parseSidebar`, `parseChapterMarkdown` from `src/parser/markdown-parser.ts`.
- Produces:
  - `export function tokenize(text: string): string[]`
  - `export function buildSearchIndex(sections: SectionRecord[]): SerializedSearchIndex`
  - `export class SearchEngine { constructor(index: SerializedSearchIndex, sections: SectionRecord[]); search(query: string, options?: { chapter?: string; limit?: number }): SearchHit[]; }`

- [ ] **Step 1: Write failing tests in `tests/search-engine.test.ts`**
  - `test("ranks title and breadcrumb matches above body-only matches")`: builds index with 3 sections matching `"parry"` in title, breadcrumb, and body; expects title match ranked first, breadcrumb second, body third.
  - `test("filters results by chapter and clamps limit to 1..20 with default 5")`: verifies chapter filtering, default cap of 5, and clamping for `limit: 0` -> `1` and `limit: 99` -> `20`.
  - `test("generates match-centered snippet around 250 chars")`: searches for a term deep inside a >800-char body; expects snippet length <= 280 chars and containing the matched term.
  - `test("returns empty array for empty, whitespace, punctuation-only, and unmatched queries")`: asserts `search("")`, `search("   ")`, `search("!?.,")`, and `search("xyzzynonexistent")` all return `[]`.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run tests/search-engine.test.ts`
  - Expected: FAIL (`Cannot find module '../src/search/search-engine'`).
- [ ] **Step 3: Implement `tokenize`, `buildSearchIndex`, and `SearchEngine` in `src/search/search-engine.ts`**
  - Lowercase ASCII/Unicode word tokenizer stripping short stopwords only if helpful (keep game terms like `"ap"`, `"sr"`, `"d2"`, `"hp"` intact—do not drop 2-char tokens!).
  - Weighted BM25 (`k1 = 1.2`, `b = 0.75`) scoring title (weight `3`), breadcrumb (weight `2`), and body (weight `1`).
  - Match-centered snippet window (~250 chars with `...` ellipsis when trimmed).
- [ ] **Step 4: Run unit test to verify it passes**
  - Run: `npx vitest run tests/search-engine.test.ts`
  - Expected: PASS (4/4).
- [ ] **Step 5: Implement `scripts/sync-srd.ts` and run `npm run sync`**
  - Fetch `main` commit SHA via `https://api.github.com/repos/raleel/mythras-srd/commits/main` (supporting optional `GITHUB_TOKEN` env var).
  - Fetch `rules/en/_sidebar.md`, the 8 chapters listed above `---`, and `LICENSE` from `https://raw.githubusercontent.com/raleel/mythras-srd/${commitSha}/...`.
  - Normalize `Pete NashNash` -> `Pete Nash` in `attribution` and `licenseMarkdown`.
  - Build `SrdBundle` and `SerializedSearchIndex`; assert `chapters.length === 8` and `sections.length > 250`.
  - Write formatted `src/generated/srd-bundle.json` and compact `src/generated/search-index.json`.
  - Run `npm run sync` (outside sandbox if network is blocked). Confirm both files exist and check sizes (expected combined <1.5 MB).
- [ ] **Step 6: Add performance test on the real synced corpus**
  - In `tests/search-engine.test.ts`, add `test("searches synced Mythras Imperative corpus in under 5 ms")` running 10 queries like `"combat action"`, `"special effects"`, `"folk magic"`, `"action points"` against `src/generated/` and asserting average <5 ms.
  - Run `npx vitest run tests/search-engine.test.ts`. Expected: PASS.
- [ ] **Step 7: Commit**
  - `git add src/search/search-engine.ts scripts/sync-srd.ts src/generated/ tests/search-engine.test.ts`
  - `git commit -m "feat: add BM25 search engine and upstream SRD sync script"`

---

### Task 4: Read-Only SRD Store & Safe Section Retrieval

**Files:**
- Create: `src/data/srd-store.ts`
- Test: `tests/srd-store.test.ts`

**Interfaces:**
- Consumes: `SrdBundle`, `SerializedSearchIndex`, `ChapterRecord`, `SectionRecord`, `SearchHit`, `HealthInfo` from `src/types.ts`; `SearchEngine` from `src/search/search-engine.ts`; `src/generated/srd-bundle.json` & `src/generated/search-index.json`.
- Produces:
  - `export const MAX_SECTION_CHARS = 30_000;`
  - `export interface SectionSummary { id: string; title: string; level: number; breadcrumb: string[]; charCount: number; hasChildren: boolean; }`
  - `export interface GetSectionResult { section: SectionRecord; markdown: string; childSections: Array<{ id: string; title: string; charCount: number }>; truncated: boolean; remainingChildIds: string[]; sourceUrl: string; attribution: string; }`
  - `export class SrdStore`:
    - `constructor(bundle: SrdBundle, searchIndex: SerializedSearchIndex)`
    - `listChapters(): Array<Pick<ChapterRecord, "slug" | "title" | "sectionCount" | "charCount" | "topLevelHeadings" | "sourceUrl">>`
    - `listSections(chapter: string, parentSectionId?: string): SectionSummary[] | null`
    - `searchRules(query: string, chapter?: string, limit?: number): SearchHit[]`
    - `getSection(sectionId: string, includeSubsections?: boolean): GetSectionResult | null`
    - `getChapterMarkdown(chapterSlug: string): { chapter: ChapterRecord; markdown: string } | null`
    - `getTableOfContents(): string`
    - `getLicense(): string`
    - `getHealthInfo(): HealthInfo`
  - `export function createDefaultSrdStore(): SrdStore`

- [ ] **Step 1: Write failing tests in `tests/srd-store.test.ts`**
  - `test("listChapters returns all 8 Mythras Imperative chapters")`: verifies count 8 and includes `"combat"` and `"magic-and-powers"` (exact slug derived from sidebar).
  - `test("listSections returns null for unknown chapter or unknown parentSectionId")`: verifies `null`, no throws.
  - `test("getSection defaults includeSubsections to false and lists child IDs")`: calls `getSection(combatRootId)` and asserts `truncated === false`, `childSections.length > 0`, and `markdown.length < 15_000`.
  - `test("getSection with includeSubsections=true truncates combat cleanly at <= 30000 chars")`: calls `getSection(combatRootId, true)` and asserts `truncated === true`, `markdown.length <= MAX_SECTION_CHARS`, and `remainingChildIds.length > 0`.
  - `test("getLicense includes ORC Notice, clean attribution without NashNash, and Reserved Material notice")`.
  - `test("getHealthInfo returns ok status, system id, counts, sourceCommit, builtAt")`.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run tests/srd-store.test.ts`
  - Expected: FAIL (`Cannot find module '../src/data/srd-store'`).
- [ ] **Step 3: Implement `SrdStore` and `createDefaultSrdStore()` in `src/data/srd-store.ts`**
  - Build `Map` lookups for chapters and sections in the constructor for O(1) reads.
  - In `getSection(sectionId, includeSubsections = false)`, when `includeSubsections` is `true`, depth-first concatenate heading + body of descendants, stopping **before** appending a section that would exceed `MAX_SECTION_CHARS` (always including the requested root section itself if it fits) and recording all skipped descendant IDs in `remainingChildIds`.
  - Cache a module-level singleton inside `createDefaultSrdStore()` so warm Worker isolates reuse parsed Maps and SearchEngine with zero repeated initialization cost.
- [ ] **Step 4: Run tests to verify they pass**
  - Run: `npx vitest run tests/srd-store.test.ts`
  - Expected: PASS (6/6).
- [ ] **Step 5: Commit**
  - `git add src/data/srd-store.ts tests/srd-store.test.ts`
  - `git commit -m "feat: add read-only SrdStore with safe section truncation"`

---

### Task 5: MCP Server Factory (Tools, Resources, Prompts)

**Files:**
- Create: `src/mcp/server.ts`
- Test: `tests/mcp-server.test.ts`

**Interfaces:**
- Consumes: `SrdStore`, `createDefaultSrdStore` from `src/data/srd-store.ts`; `SYSTEM_ID` from `src/types.ts`.
- Produces:
  - `export function createMythrasMcpServer(store?: SrdStore): McpServer`

**MCP Surface Registered:**
- **Tools** (all with `annotations: { readOnlyHint: true }`):
  - `list_chapters` — no args.
  - `list_sections` — `{ chapter: z.string(), parentSectionId: z.string().optional() }`; returns `isError: true` if chapter or parent not found.
  - `search_rules` — `{ query: z.string(), chapter: z.string().optional(), limit: z.number().int().min(1).max(20).optional() }`.
  - `get_section` — `{ sectionId: z.string(), includeSubsections: z.boolean().optional() }`; returns `isError: true` if section not found; appends child ID list when `includeSubsections` is false and children exist, or truncation notice + `remainingChildIds` when truncated; includes `sourceUrl` and brief ORC attribution note.
- **Resources:**
  - `srd://mythras-imperative/toc` (`text/markdown`)
  - `srd://mythras-imperative/license` (`text/markdown`)
  - `srd://mythras-imperative/chapters/<chapterSlug>` (8 static resources, `text/markdown`)
  - `ResourceTemplate("srd://mythras-imperative/sections/{chapterSlug}/{sectionSlug}", { list: undefined })` (`text/markdown`; throws explicit MCP error message if section not found).
- **Prompts:**
  - `explain_rule` — `{ topic: z.string() }`
  - `gm_ruling` — `{ situation: z.string() }`
  - `lookup_stat_block` — `{ name: z.string() }`

- [ ] **Step 1: Write failing tests in `tests/mcp-server.test.ts`**
  - Verify against real `createMythrasMcpServer()` using the MCP SDK's in-memory client/server transport or JSON-RPC handler:
    - `tools/list` returns exactly `list_chapters`, `list_sections`, `search_rules`, `get_section`.
    - `tools/call` for each tool happy path + `isError: true` for unknown `chapter` (`list_sections`) and unknown `sectionId` (`get_section`).
    - `resources/list` includes `toc`, `license`, and all 8 chapters (10 static resources).
    - `resources/read` returns valid Markdown for `srd://mythras-imperative/toc`, `srd://mythras-imperative/license`, one chapter URI, and one section template URI; returns an error for a nonexistent section URI.
    - `prompts/list` returns `explain_rule`, `gm_ruling`, `lookup_stat_block`; `prompts/get` returns non-empty messages mentioning the provided argument.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run tests/mcp-server.test.ts`
  - Expected: FAIL (`Cannot find module '../src/mcp/server'`).
- [ ] **Step 3: Implement `createMythrasMcpServer` in `src/mcp/server.ts`**
  - Use `@modelcontextprotocol/server` v2 `McpServer` (`registerTool`, `registerResource`, `ResourceTemplate`, `registerPrompt`).
  - Keep tool outputs concise Markdown/JSON text optimized for LLM context efficiency.
- [ ] **Step 4: Run tests to verify they pass**
  - Run: `npx vitest run tests/mcp-server.test.ts`
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - `git add src/mcp/server.ts tests/mcp-server.test.ts`
  - `git commit -m "feat: register Mythras SRD tools, resources, and prompts"`

---

### Task 6: Cloudflare Worker Entrypoint, Landing Page & Local Smoke Test

**Files:**
- Create: `src/web/landing-page.ts`
- Create: `src/index.ts`
- Test: `tests/worker-http.test.ts`

**Interfaces:**
- Consumes: `createMythrasMcpServer` from `src/mcp/server.ts`; `createDefaultSrdStore` from `src/data/srd-store.ts`; `HealthInfo` from `src/types.ts`.
- Produces:
  - `export function renderLandingPage(health: HealthInfo): string`
  - Default Worker export `{ fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> } satisfies ExportedHandler<Env>`

- [ ] **Step 1: Write failing tests in `tests/worker-http.test.ts`**
  - `test("GET / returns HTML landing page with connection snippets and ORC attribution")`: checks status `200`, `text/html`, contains `https://mcp.mythras.net/mcp`, `mcp-remote`, `unofficial`, `Pete Nash and Lawrence Whitaker`, and `ORC License`.
  - `test("GET /health returns JSON health payload with CORS headers")`: checks status `200`, `Access-Control-Allow-Origin: *`, and fields `status: "ok"`, `system: "mythras-imperative"`, `chapters: 8`, `sections`, `sourceCommit`, `builtAt`.
  - `test("OPTIONS /mcp returns permissive CORS preflight for arbitrary VTT origin")`: sends `Origin: https://vtt.example.com` and `Access-Control-Request-Method: POST`; checks `204` or `200` and `Access-Control-Allow-Origin: *`.
  - `test("POST /mcp initialize and tools/list succeed from cross-origin VTT request")`: sends JSON-RPC `initialize` with `Origin: https://vtt.example.com` and `Accept: application/json, text/event-stream`; expects `200` (not `403`) and server info containing `mythras-srd-mcp`.
  - `test("unknown route returns 404")`: checks `GET /does-not-exist` returns `404`.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run tests/worker-http.test.ts`
  - Expected: FAIL (`Cannot find module '../src/index'`).
- [ ] **Step 3: Implement `src/web/landing-page.ts` and `src/index.ts`**
  - `renderLandingPage(health)`: clean, self-contained HTML/CSS (dark/neutral readable styling, no external CDN deps) showing overview, Tools/Resources/Prompts list, copy-paste snippets for Streamable HTTP (`https://mcp.mythras.net/mcp`), Claude Desktop (`npx mcp-remote https://mcp.mythras.net/mcp`), Cursor, and MCP Inspector, links to `https://srd.mythras.net` and `https://github.com/raleel/mythras-srd-mcp`, unofficial notice, and full ORC Notice/Attribution/Reserved Material.
  - `src/index.ts`: wrap `createMythrasMcpServer` in `createMcpHandler` from `agents/mcp/server` with `route: "/mcp"`, `allowedHostnames: ["mcp.mythras.net", "localhost", "127.0.0.1"]`, `allowedOriginHostnames: "*"` (with a prominent comment explaining that Origin validation must be restricted to allowlisted hostnames if auth/write tools are ever added), and permissive CORS headers. Route `/`, `/health`, `/mcp`, and `404`.
- [ ] **Step 4: Run tests and typecheck**
  - Run: `npm run typecheck; npm test`
  - Expected: PASS.
- [ ] **Step 5: Local `wrangler dev` smoke test (single command)**
  - Start `npx wrangler dev --port 8787`, probe `http://127.0.0.1:8787/`, `/health`, `OPTIONS /mcp`, and `POST /mcp` (`initialize` + `tools/list`), then stop the dev server cleanly in the same command.
  - Expected: all probes return HTTP 200/204 with expected payloads.
- [ ] **Step 6: Commit**
  - `git add src/web/landing-page.ts src/index.ts tests/worker-http.test.ts`
  - `git commit -m "feat: add Cloudflare Worker entrypoint, CORS config, and landing page"`

---

### Task 7: Documentation, GitHub Actions CI/CD & Production Deployment

**Files:**
- Create: `README.md`
- Create: `.github/workflows/deploy.yml`

- [ ] **Step 1: Write `README.md`**
  - Cover: what the server is (unofficial *Mythras Imperative* English SRD MCP server), how to connect clients (Streamable HTTP, Claude Desktop `mcp-remote`, Cursor, MCP Inspector), how Tools/Resources/Prompts are structured (as an MCP learning guide), local dev (`npm run sync`, `npm test`, `npm run dev`), expanding later to `brp-uge`, and full ORC License / Attribution / Reserved Material notice.
- [ ] **Step 2: Write `.github/workflows/deploy.yml`**
  - `test` job (on `push` to `main` and `pull_request`): checkout, Node 22, `npm ci`, `npm run typecheck`, `npm test`.
  - `sync` job (on weekly `schedule` cron `"0 6 * * 1"` and `workflow_dispatch`, `permissions: { contents: write, pull-requests: write }`): run `npm run sync`; if `src/generated/` has diffs, open a PR with the updated commit SHA (never push directly to `main`).
  - `deploy` job (on `push` to `main`, `needs: test`): run `npx wrangler deploy` using `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets.
- [ ] **Step 3: Run full verification**
  - Run: `npm run typecheck; npm test; npx wrangler deploy --dry-run`
  - Expected: all pass cleanly and bundle size is well under 64 MiB uncompressed.
- [ ] **Step 4: Commit**
  - `git add README.md .github/workflows/deploy.yml`
  - `git commit -m "docs: add README and GitHub Actions sync/deploy workflow"`
- [ ] **Step 5: External deployment checklist (confirm with user before running writes)**
  - Create GitHub repo `raleel/mythras-srd-mcp` and push `main`.
  - Deploy Worker via `npx wrangler deploy` (binds `https://mcp.mythras.net`).
  - Configure `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets on `raleel/mythras-srd-mcp` for automated CI deploys.
  - Smoke-test live `https://mcp.mythras.net/health`, `https://mcp.mythras.net/`, and `POST https://mcp.mythras.net/mcp` (`initialize` + `tools/list`).
