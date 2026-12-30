import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseChapterMarkdown, parseSidebar } from "../src/parser/markdown-parser";
import { buildSearchIndex } from "../src/search/search-engine";
import { SYSTEM_ID, type ChapterRecord, type SectionRecord, type SrdBundle } from "../src/types";

const SOURCE_REPO = "raleel/mythras-srd";
const DEFAULT_BRANCH = "main";
const ATTRIBUTION =
  "Based on Mythras Imperative, Written by Pete Nash and Lawrence Whitaker, and published by The Design Mechanism, Copyright 2023";

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "mythras-srd-mcp-sync"
  };
  const token = process.env.GITHUB_TOKEN;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { headers: githubHeaders() });
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
  }
  return response.text();
}

async function fetchHeadCommitSha(): Promise<string> {
  const url = `https://api.github.com/repos/${SOURCE_REPO}/commits/${DEFAULT_BRANCH}`;
  const response = await fetch(url, { headers: githubHeaders() });
  if (!response.ok) {
    throw new Error(`Failed to fetch commit SHA from ${url}: ${response.status} ${response.statusText}`);
  }
  const data = (await response.json()) as { sha?: string };
  if (!data.sha) {
    throw new Error("GitHub API response did not include commit sha");
  }
  return data.sha;
}

function normalizeAttribution(text: string): string {
  return text.replace(/Pete NashNash/g, "Pete Nash");
}

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  console.log(`Syncing English SRD from ${SOURCE_REPO} (${DEFAULT_BRANCH})...`);
  const sourceCommit = await fetchHeadCommitSha();

  const generatedDir = path.resolve("src/generated");
  const bundlePath = path.join(generatedDir, "srd-bundle.json");
  if (!force) {
    try {
      const existing = JSON.parse(await readFile(bundlePath, "utf8")) as { sourceCommit?: string };
      if (existing.sourceCommit === sourceCommit) {
        console.log(`Already synced at commit ${sourceCommit.slice(0, 7)}; skipping (use --force to rebuild).`);
        return;
      }
    } catch {
      // Missing or unreadable existing bundle — proceed with full sync.
    }
  }

  const rawBase = `https://raw.githubusercontent.com/${SOURCE_REPO}/${sourceCommit}`;

  const [sidebarMd, rawLicenseMd] = await Promise.all([
    fetchText(`${rawBase}/rules/en/_sidebar.md`),
    fetchText(`${rawBase}/LICENSE`)
  ]);

  const entries = parseSidebar(sidebarMd);
  if (entries.length !== 8) {
    throw new Error(`Expected 8 English chapters in _sidebar.md, found ${entries.length}`);
  }

  const chapters: ChapterRecord[] = [];
  const sections: SectionRecord[] = [];

  for (const entry of entries) {
    const markdown = await fetchText(`${rawBase}/rules/en/${entry.filename}`);
    const parsed = parseChapterMarkdown(entry, markdown, SYSTEM_ID);
    chapters.push(parsed.chapter);
    sections.push(...parsed.sections);
    console.log(`  - ${entry.filename}: ${parsed.sections.length} sections`);
  }

  if (sections.length <= 250) {
    throw new Error(`Expected >250 sections across Mythras Imperative, got ${sections.length}`);
  }

  const bundle: SrdBundle = {
    system: SYSTEM_ID,
    sourceRepo: SOURCE_REPO,
    sourceCommit,
    builtAt: new Date().toISOString(),
    licenseMarkdown: normalizeAttribution(rawLicenseMd.replace(/\r\n/g, "\n").trim()),
    attribution: ATTRIBUTION,
    chapters,
    sections
  };

  const searchIndex = buildSearchIndex(sections);

  await mkdir(generatedDir, { recursive: true });

  await writeFile(
    bundlePath,
    `${JSON.stringify(bundle, null, 2)}\n`,
    "utf8"
  );
  await writeFile(
    path.join(generatedDir, "search-index.json"),
    JSON.stringify(searchIndex),
    "utf8"
  );

  console.log(
    `Done. Wrote ${chapters.length} chapters, ${sections.length} sections (commit ${sourceCommit.slice(0, 7)}).`
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
