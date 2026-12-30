import { createMcpHandler } from "agents/mcp/server";
import { describe, expect, it } from "vitest";
import { createMythrasMcpServer } from "../src/mcp/server";

const MCP_HEADERS = {
  host: "localhost",
  "content-type": "application/json",
  accept: "application/json, text/event-stream"
};

async function rpcCall(
  handler: ReturnType<typeof createMcpHandler>,
  method: string,
  params?: Record<string, unknown>,
  id = 1
): Promise<Record<string, unknown>> {
  const req = new Request("http://localhost/mcp", {
    method: "POST",
    headers: MCP_HEADERS,
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method,
      params
    })
  });
  const res = await handler(req, {} as Env, {} as ExecutionContext);
  expect(res.status).toBe(200);
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return (await res.json()) as Record<string, unknown>;
  }
  const text = await res.text();
  const dataLine = text.split(/\r?\n/).find((line) => line.startsWith("data: "));
  if (!dataLine) {
    throw new Error(`No SSE data line in response: ${text}`);
  }
  return JSON.parse(dataLine.slice(6)) as Record<string, unknown>;
}

describe("Mythras MCP Server", () => {
  const handler = createMcpHandler(() => createMythrasMcpServer(), {
    allowedHostnames: ["localhost"],
    allowedOriginHostnames: "*"
  });

  it("tools/list returns the four read-only SRD tools", async () => {
    const res = await rpcCall(handler, "tools/list");
    const tools = ((res.result as { tools: Array<{ name: string }> }).tools).map((t) => t.name);
    expect(tools).toEqual(["list_chapters", "list_sections", "search_rules", "get_section"]);
  });

  it("tools/call executes all four tools and returns isError on unknown IDs", async () => {
    const chaptersRes = await rpcCall(handler, "tools/call", {
      name: "list_chapters",
      arguments: {}
    });
    const chaptersText = (chaptersRes.result as { content: Array<{ text: string }> }).content[0].text;
    expect(chaptersText).toContain("combat");
    expect(chaptersText).toContain("magic-and-powers");

    const sectionsRes = await rpcCall(handler, "tools/call", {
      name: "list_sections",
      arguments: { chapter: "combat" }
    });
    expect((sectionsRes.result as { isError?: boolean }).isError).not.toBe(true);

    const badChapterRes = await rpcCall(handler, "tools/call", {
      name: "list_sections",
      arguments: { chapter: "does-not-exist" }
    });
    expect((badChapterRes.result as { isError?: boolean }).isError).toBe(true);

    const searchRes = await rpcCall(handler, "tools/call", {
      name: "search_rules",
      arguments: { query: "parry", limit: 3 }
    });
    const searchText = (searchRes.result as { content: Array<{ text: string }> }).content[0].text;
    expect(searchText.toLowerCase()).toContain("parry");

    const getRes = await rpcCall(handler, "tools/call", {
      name: "get_section",
      arguments: { sectionId: "combat", includeSubsections: false }
    });
    const getText = (getRes.result as { content: Array<{ text: string }> }).content[0].text;
    expect(getText).toContain("https://srd.mythras.net/");
    expect(getText).toContain("Pete Nash and Lawrence Whitaker");

    const badSectionRes = await rpcCall(handler, "tools/call", {
      name: "get_section",
      arguments: { sectionId: "combat/does-not-exist" }
    });
    expect((badSectionRes.result as { isError?: boolean }).isError).toBe(true);
  });

  it("resources/list exposes toc, license, and all 8 chapters (10 static resources)", async () => {
    const res = await rpcCall(handler, "resources/list");
    const resources = (res.result as { resources: Array<{ uri: string }> }).resources;
    const uris = resources.map((r) => r.uri);
    expect(uris).toHaveLength(10);
    expect(uris).toContain("srd://mythras-imperative/toc");
    expect(uris).toContain("srd://mythras-imperative/license");
    expect(uris).toContain("srd://mythras-imperative/chapters/combat");
  });

  it("resources/read serves static and section template URIs and errors on missing section", async () => {
    const toc = await rpcCall(handler, "resources/read", {
      uri: "srd://mythras-imperative/toc"
    });
    const tocText = (toc.result as { contents: Array<{ text: string }> }).contents[0].text;
    expect(tocText).toContain("Mythras Imperative SRD");

    const license = await rpcCall(handler, "resources/read", {
      uri: "srd://mythras-imperative/license"
    });
    const licenseText = (license.result as { contents: Array<{ text: string }> }).contents[0].text;
    expect(licenseText).toContain("ORC Notice");

    const chapter = await rpcCall(handler, "resources/read", {
      uri: "srd://mythras-imperative/chapters/combat"
    });
    const chapterText = (chapter.result as { contents: Array<{ text: string }> }).contents[0].text;
    expect(chapterText).toContain("# Combat");

    const section = await rpcCall(handler, "resources/read", {
      uri: "srd://mythras-imperative/sections/combat/parry"
    });
    const sectionText = (section.result as { contents: Array<{ text: string }> }).contents[0].text;
    expect(sectionText).toContain("Parry");

    const missing = await rpcCall(handler, "resources/read", {
      uri: "srd://mythras-imperative/sections/combat/nonexistent-rule"
    });
    expect(missing.error).toBeDefined();
  });

  it("prompts/list and prompts/get expose all three starter prompts", async () => {
    const listRes = await rpcCall(handler, "prompts/list");
    const names = ((listRes.result as { prompts: Array<{ name: string }> }).prompts).map((p) => p.name);
    expect(names).toEqual(["explain_rule", "gm_ruling", "lookup_stat_block"]);

    const explain = await rpcCall(handler, "prompts/get", {
      name: "explain_rule",
      arguments: { topic: "Action Points" }
    });
    const explainMsg = (explain.result as { messages: Array<{ content: { text: string } }> }).messages[0]
      .content.text;
    expect(explainMsg).toContain("Action Points");

    const ruling = await rpcCall(handler, "prompts/get", {
      name: "gm_ruling",
      arguments: { situation: "Fighting underwater" }
    });
    const rulingMsg = (ruling.result as { messages: Array<{ content: { text: string } }> }).messages[0]
      .content.text;
    expect(rulingMsg).toContain("Fighting underwater");

    const statBlock = await rpcCall(handler, "prompts/get", {
      name: "lookup_stat_block",
      arguments: { name: "Brown Bear" }
    });
    const statMsg = (statBlock.result as { messages: Array<{ content: { text: string } }> }).messages[0]
      .content.text;
    expect(statMsg).toContain("Brown Bear");
  });
});
