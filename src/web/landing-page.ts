import type { HealthInfo } from "../types";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderLandingPage(health: HealthInfo): string {
  const shortCommit = escapeHtml(health.sourceCommit.slice(0, 7));
  const builtAt = escapeHtml(health.builtAt);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Mythras Imperative SRD — MCP Server</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f6f4ef;
      --card: #ffffff;
      --text: #1f1e1b;
      --muted: #5f5b52;
      --border: #ddd6c7;
      --accent: #7a2e22;
      --code-bg: #f0ece2;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #161513;
        --card: #1f1d1a;
        --text: #f0ece2;
        --muted: #b1aa9c;
        --border: #35312a;
        --accent: #d9826c;
        --code-bg: #292620;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.6;
    }
    main {
      max-width: 860px;
      margin: 0 auto;
      padding: 2.5rem 1.25rem 4rem;
    }
    header { margin-bottom: 2rem; }
    .badge {
      display: inline-block;
      font-size: 0.78rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--accent);
      border: 1px solid var(--border);
      background: var(--card);
      border-radius: 999px;
      padding: 0.2rem 0.65rem;
      margin-bottom: 0.75rem;
    }
    h1 { font-size: 2rem; margin: 0 0 0.5rem; line-height: 1.2; }
    h2 { font-size: 1.25rem; margin: 0 0 0.75rem; }
    h3 { font-size: 1rem; margin: 1.1rem 0 0.35rem; }
    p { margin: 0 0 0.85rem; }
    a { color: var(--accent); }
    section {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 1.35rem 1.5rem;
      margin-bottom: 1.25rem;
    }
    code, pre {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.88rem;
    }
    code {
      background: var(--code-bg);
      padding: 0.12rem 0.35rem;
      border-radius: 4px;
    }
    pre {
      background: var(--code-bg);
      padding: 0.85rem 1rem;
      border-radius: 6px;
      overflow-x: auto;
      margin: 0.5rem 0 0.9rem;
    }
    pre code { background: transparent; padding: 0; }
    ul { margin: 0.4rem 0 0.8rem; padding-left: 1.3rem; }
    li { margin-bottom: 0.3rem; }
    .meta {
      color: var(--muted);
      font-size: 0.9rem;
    }
    footer {
      color: var(--muted);
      font-size: 0.88rem;
      margin-top: 2rem;
    }
  </style>
</head>
<body>
  <main>
    <header>
      <div class="badge">Unofficial SRD Reference · Read-Only MCP</div>
      <h1>Mythras Imperative SRD MCP Server</h1>
      <p>
        Public, zero-install, read-only Model Context Protocol (MCP) server exposing the
        English edition of the <em>Mythras Imperative</em> SRD
        (<a href="https://srd.mythras.net">srd.mythras.net</a>) over Streamable HTTP.
      </p>
      <p class="meta">
        Endpoint: <code>https://mcp.mythras.net/mcp</code> ·
        ${health.chapters} chapters · ${health.sections} indexed sections ·
        Source commit: <code>${shortCommit}</code> ·
        Built: <code>${builtAt}</code>
      </p>
    </header>

    <section>
      <h2>Connect Your MCP Client</h2>

      <h3>Native Streamable HTTP (VTTs, agents, Cursor, MCP Inspector)</h3>
      <pre><code>https://mcp.mythras.net/mcp</code></pre>

      <h3>Claude Desktop (via <code>mcp-remote</code>)</h3>
      <pre><code>{
  "mcpServers": {
    "mythras-srd": {
      "command": "npx",
      "args": ["mcp-remote", "https://mcp.mythras.net/mcp"]
    }
  }
}</code></pre>

      <h3>Cursor (<code>.cursor/mcp.json</code>)</h3>
      <pre><code>{
  "mcpServers": {
    "mythras-srd": {
      "url": "https://mcp.mythras.net/mcp"
    }
  }
}</code></pre>

      <h3>MCP Inspector</h3>
      <pre><code>npx @modelcontextprotocol/inspector</code></pre>
      <p class="meta">Choose <strong>Streamable HTTP</strong> and enter <code>https://mcp.mythras.net/mcp</code>.</p>
    </section>

    <section>
      <h2>Available MCP Primitives</h2>

      <h3>Tools (read-only)</h3>
      <ul>
        <li><code>list_chapters</code> — Browse all 8 English chapters, sizes, section counts, and source URLs.</li>
        <li><code>list_sections</code> — List section IDs within a chapter or under a parent section ID.</li>
        <li><code>search_rules</code> — Ranked BM25 keyword search returning short snippets and section IDs.</li>
        <li><code>get_section</code> — Retrieve section Markdown (defaults <code>includeSubsections: false</code>; caps large pulls at 30,000 chars).</li>
      </ul>

      <h3>Resources</h3>
      <ul>
        <li><code>srd://mythras-imperative/toc</code> — Full table of contents.</li>
        <li><code>srd://mythras-imperative/license</code> — ORC License notice, attribution, and Reserved Material notice.</li>
        <li><code>srd://mythras-imperative/chapters/&lt;chapterSlug&gt;</code> — Full Markdown for each of the 8 chapters.</li>
        <li><code>srd://mythras-imperative/sections/{chapterSlug}/{sectionSlug}</code> — Resource template for individual sections.</li>
      </ul>

      <h3>Prompts</h3>
      <ul>
        <li><code>explain_rule</code> — Search and explain a rule with citations.</li>
        <li><code>gm_ruling</code> — Produce a concise, table-ready GM ruling grounded in the SRD.</li>
        <li><code>lookup_stat_block</code> — Locate a creature, vehicle, weapon, or spell and show it verbatim.</li>
      </ul>
    </section>

    <section>
      <h2>ORC License &amp; Attribution</h2>
      <p>
        This is an <strong>unofficial</strong> community reference server hosting only Licensed Material
        under the ORC License from <a href="https://github.com/raleel/mythras-srd">raleel/mythras-srd</a>.
      </p>
      <p>
        <strong>ORC Notice:</strong> <em>Mythras Imperative</em> is licensed under the ORC License located
        at the Library of Congress and available online at
        <a href="https://paizo.com/community/blog/v5748dyo6sico">Paizo.com</a> and others. All warranties
        are disclaimed as set forth therein.
      </p>
      <p>
        <strong>Attribution:</strong> Based on <em>Mythras Imperative</em>, Written by Pete Nash and
        Lawrence Whitaker, and published by The Design Mechanism, Copyright 2023. Based on
        <em>Mythras</em>, The Design Mechanism Copyright 2016, Written by Pete Nash and Lawrence Whitaker.
      </p>
      <p>
        <strong>Reserved Material:</strong> The names <em>Mythras</em> and <em>Mythras Imperative</em>
        (save for attribution), their logos, parent games <em>Mythras</em> and <em>Classic Fantasy</em>,
        and all artwork, graphics, and trade dress are Reserved Material. Read the full notice at the
        <code>srd://mythras-imperative/license</code> MCP resource.
      </p>
    </section>

    <footer>
      Links: <a href="https://srd.mythras.net">SRD Website</a> ·
      <a href="https://github.com/raleel/mythras-srd">SRD Markdown Source</a> ·
      <a href="https://github.com/raleel/mythras-srd-mcp">Server Source Code</a> ·
      <a href="/health">Health JSON</a>
    </footer>
  </main>
</body>
</html>`;
}
