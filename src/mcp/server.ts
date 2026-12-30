import { McpServer, ResourceNotFoundError, ResourceTemplate } from "@modelcontextprotocol/server";
import { z } from "zod";
import { createDefaultSrdStore, type SrdStore } from "../data/srd-store";
import { SYSTEM_ID } from "../types";

export const SERVER_NAME = "mythras-srd-mcp";
export const SERVER_VERSION = "1.0.0";

function errorToolResult(message: string) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }]
  };
}

/**
 * Create a stateless McpServer instance backed by the Mythras Imperative
 * English SRD bundle. Exercises all three core MCP primitives:
 *   - Tools: list_chapters, list_sections, search_rules, get_section
 *   - Resources: toc, license, 8 chapters, and a section URI template
 *   - Prompts: explain_rule, gm_ruling, lookup_stat_block
 */
export function createMythrasMcpServer(store: SrdStore = createDefaultSrdStore()): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION
  });

  // ---------------------------------------------------------------------------
  // Tools
  // ---------------------------------------------------------------------------

  server.registerTool(
    "list_chapters",
    {
      title: "List SRD Chapters",
      description:
        "List all 8 English chapters of the Mythras Imperative SRD with slugs, sizes, section counts, top-level headings, and source URLs.",
      annotations: { readOnlyHint: true }
    },
    async () => {
      const chapters = store.listChapters();
      const lines = chapters.map(
        (ch) =>
          `- **${ch.title}** (\`${ch.slug}\`) — ${ch.sectionCount} sections, ${ch.charCount.toLocaleString()} chars\n` +
          `  Top-level headings: ${ch.topLevelHeadings.join(", ") || "(none)"}\n` +
          `  Source: ${ch.sourceUrl}`
      );
      return {
        content: [{ type: "text", text: lines.join("\n") }]
      };
    }
  );

  server.registerTool(
    "list_sections",
    {
      title: "List Chapter Sections",
      description:
        "List section IDs, titles, heading levels, and sizes within a chapter or under a specific parent section ID.",
      inputSchema: z.object({
        chapter: z.string().describe("Chapter slug, e.g. 'combat' or 'magic-and-powers'"),
        parentSectionId: z
          .string()
          .optional()
          .describe("Optional parent section ID to list only its direct children")
      }),
      annotations: { readOnlyHint: true }
    },
    async ({ chapter, parentSectionId }) => {
      const sections = store.listSections(chapter, parentSectionId);
      if (!sections) {
        return errorToolResult(
          parentSectionId
            ? `No sections found for chapter '${chapter}' and parentSectionId '${parentSectionId}'. Use list_chapters or list_sections without parentSectionId to browse valid IDs.`
            : `Unknown chapter '${chapter}'. Use list_chapters to see valid chapter slugs.`
        );
      }

      if (sections.length === 0) {
        return {
          content: [{ type: "text", text: `No child sections found under '${parentSectionId ?? chapter}'.` }]
        };
      }

      const lines = sections.map((sec) => {
        const indent = "  ".repeat(Math.max(0, sec.level - 1));
        const childMark = sec.hasChildren ? " [+children]" : "";
        return `${indent}- \`${sec.id}\` — ${sec.title} (${sec.charCount.toLocaleString()} chars)${childMark}`;
      });
      return {
        content: [{ type: "text", text: lines.join("\n") }]
      };
    }
  );

  server.registerTool(
    "search_rules",
    {
      title: "Search SRD Rules",
      description:
        "Ranked BM25 full-text search across the Mythras Imperative English SRD. Returns short snippets and section IDs for targeted lookup via get_section.",
      inputSchema: z.object({
        query: z.string().describe("Keywords or phrase to search for"),
        chapter: z.string().optional().describe("Optional chapter slug filter"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe("Maximum results to return (default 5, max 20)")
      }),
      annotations: { readOnlyHint: true }
    },
    async ({ query, chapter, limit }) => {
      const hits = store.searchRules(query, chapter, limit);
      if (hits.length === 0) {
        return {
          content: [
            {
              type: "text",
              text: `No SRD sections matched '${query}'${chapter ? ` in chapter '${chapter}'` : ""}.`
            }
          ]
        };
      }

      const blocks = hits.map(
        (hit, index) =>
          `${index + 1}. **${hit.title}** (\`${hit.sectionId}\`)\n` +
          `   Path: ${hit.breadcrumb.join(" > ")}\n` +
          `   Snippet: ${hit.snippet}\n` +
          `   Source: ${hit.sourceUrl}`
      );
      return {
        content: [{ type: "text", text: blocks.join("\n\n") }]
      };
    }
  );

  server.registerTool(
    "get_section",
    {
      title: "Get SRD Section",
      description:
        "Retrieve the Markdown text for a specific section ID. Defaults includeSubsections=false so large chapters do not flood context; lists child section IDs for drilling in.",
      inputSchema: z.object({
        sectionId: z.string().describe("Section ID returned by list_sections or search_rules (e.g. 'combat/parry')"),
        includeSubsections: z
          .boolean()
          .optional()
          .describe("Include descendant subsections up to 30,000 chars (default false)")
      }),
      annotations: { readOnlyHint: true }
    },
    async ({ sectionId, includeSubsections }) => {
      const result = store.getSection(sectionId, includeSubsections ?? false);
      if (!result) {
        return errorToolResult(
          `Unknown sectionId '${sectionId}'. Use search_rules or list_sections to discover valid IDs.`
        );
      }

      const parts: string[] = [result.markdown];

      if (!includeSubsections && result.childSections.length > 0) {
        parts.push(
          "---\n**Child sections** (call `get_section` with any ID below):\n" +
            result.childSections
              .map((child) => `- \`${child.id}\` — ${child.title} (${child.charCount.toLocaleString()} chars)`)
              .join("\n")
        );
      }

      if (result.truncated && result.remainingChildIds.length > 0) {
        parts.push(
          `---\n**Truncated at 30,000 characters.** Remaining section IDs not included:\n` +
            result.remainingChildIds.map((id) => `- \`${id}\``).join("\n")
        );
      }

      parts.push(`---\nSource: ${result.sourceUrl}\nAttribution: ${result.attribution}`);

      return {
        content: [{ type: "text", text: parts.join("\n\n") }]
      };
    }
  );

  // ---------------------------------------------------------------------------
  // Resources (static + URI template)
  // ---------------------------------------------------------------------------

  server.registerResource(
    "toc",
    `srd://${SYSTEM_ID}/toc`,
    {
      title: "Mythras Imperative SRD Table of Contents",
      description: "Full hierarchy of all 8 English chapters and section IDs.",
      mimeType: "text/markdown"
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "text/markdown",
          text: store.getTableOfContents()
        }
      ]
    })
  );

  server.registerResource(
    "license",
    `srd://${SYSTEM_ID}/license`,
    {
      title: "ORC License, Attribution & Reserved Material",
      description: "Upstream ORC License notice and attribution for Mythras Imperative.",
      mimeType: "text/markdown"
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "text/markdown",
          text: store.getLicense()
        }
      ]
    })
  );

  for (const chapter of store.listChapters()) {
    server.registerResource(
      `chapter-${chapter.slug}`,
      `srd://${SYSTEM_ID}/chapters/${chapter.slug}`,
      {
        title: `${chapter.title} (Chapter)`,
        description: `Full English Markdown for the ${chapter.title} chapter (${chapter.charCount.toLocaleString()} chars).`,
        mimeType: "text/markdown"
      },
      async (uri) => {
        const entry = store.getChapterMarkdown(chapter.slug);
        if (!entry) {
          throw new ResourceNotFoundError(uri.href);
        }
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: "text/markdown",
              text: entry.markdown
            }
          ]
        };
      }
    );
  }

  server.registerResource(
    "section",
    new ResourceTemplate(`srd://${SYSTEM_ID}/sections/{chapterSlug}/{sectionSlug}`, {
      list: undefined
    }),
    {
      title: "SRD Section",
      description: "Read any individual Mythras Imperative SRD section by chapter and section slug.",
      mimeType: "text/markdown"
    },
    async (uri, variables) => {
      const chapterSlug = Array.isArray(variables.chapterSlug)
        ? variables.chapterSlug[0]
        : variables.chapterSlug;
      const sectionSlug = Array.isArray(variables.sectionSlug)
        ? variables.sectionSlug[0]
        : variables.sectionSlug;
      const sectionId = `${chapterSlug}/${sectionSlug}`;
      const result = store.getSection(sectionId, false);
      if (!result) {
        throw new ResourceNotFoundError(uri.href);
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/markdown",
            text: `${result.markdown}\n\n---\nSource: ${result.sourceUrl}\nAttribution: ${result.attribution}`
          }
        ]
      };
    }
  );

  // ---------------------------------------------------------------------------
  // Prompts
  // ---------------------------------------------------------------------------

  server.registerPrompt(
    "explain_rule",
    {
      title: "Explain a Rule",
      description: "Search the Mythras Imperative SRD and explain a rule clearly with citations.",
      argsSchema: z.object({
        topic: z.string().describe("Rule or mechanic to explain, e.g. 'Action Points'")
      })
    },
    async ({ topic }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Using the Mythras Imperative SRD MCP tools (\`search_rules\` and \`get_section\`), ` +
              `find the relevant rules for **${topic}**. Explain how it works clearly for a player ` +
              `or GM, note any key edge cases, and cite each section ID and source URL you used. ` +
              `Stick strictly to what the SRD text states.`
          }
        }
      ]
    })
  );

  server.registerPrompt(
    "gm_ruling",
    {
      title: "Table-Ready GM Ruling",
      description: "Consult the SRD and suggest a concise ruling for an in-play situation.",
      argsSchema: z.object({
        situation: z.string().describe("In-play situation needing a ruling")
      })
    },
    async ({ situation }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `A GM needs a quick, table-ready ruling in Mythras Imperative for: **${situation}**. ` +
              `Use \`search_rules\` and \`get_section\` to check the closest matching SRD mechanics. ` +
              `Give a concise ruling (what to roll, difficulty/modifiers, and outcome), cite the exact ` +
              `section IDs and source URLs, and explicitly label anything that is GM judgment beyond the SRD text.`
          }
        }
      ]
    })
  );

  server.registerPrompt(
    "lookup_stat_block",
    {
      title: "Lookup Stat Block",
      description: "Locate a creature, vehicle, weapon, or spell in the SRD and present its details verbatim.",
      argsSchema: z.object({
        name: z.string().describe("Creature, vehicle, weapon, or spell name to look up")
      })
    },
    async ({ name }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Use \`search_rules\` and \`get_section\` to locate **${name}** in the Mythras Imperative SRD. ` +
              `Present its stats, tables, and rules text verbatim without inventing or altering numbers. ` +
              `Include the section ID and source URL.`
          }
        }
      ]
    })
  );

  return server;
}
