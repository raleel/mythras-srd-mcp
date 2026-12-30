import { describe, expect, it } from "vitest";
import worker from "../src/index";

describe("Worker HTTP endpoints", () => {
  it("GET / returns HTML landing page with connection snippets and ORC attribution", async () => {
    const req = new Request("http://localhost/");
    const res = await worker.fetch(req, {} as Env, {} as ExecutionContext);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain("https://mcp.mythras.net/mcp");
    expect(html).toContain("mcp-remote");
    expect(html.toLowerCase()).toContain("unofficial");
    expect(html).toContain("Pete Nash and Lawrence Whitaker");
    expect(html).toContain("ORC License");
  });

  it("GET /health returns JSON health payload with CORS headers", async () => {
    const req = new Request("http://localhost/health");
    const res = await worker.fetch(req, {} as Env, {} as ExecutionContext);

    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.status).toBe("ok");
    expect(body.system).toBe("mythras-imperative");
    expect(body.chapters).toBe(8);
    expect(typeof body.sections).toBe("number");
    expect(typeof body.sourceCommit).toBe("string");
    expect(typeof body.builtAt).toBe("string");
  });

  it("OPTIONS /mcp returns permissive CORS preflight for arbitrary VTT origin", async () => {
    const req = new Request("http://localhost/mcp", {
      method: "OPTIONS",
      headers: {
        host: "localhost",
        origin: "https://vtt.example.com",
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type, accept, mcp-session-id"
      }
    });
    const res = await worker.fetch(req, {} as Env, {} as ExecutionContext);

    expect([200, 204]).toContain(res.status);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const allowHeaders = (res.headers.get("access-control-allow-headers") ?? "").toLowerCase();
    expect(allowHeaders).toContain("mcp-method");
    expect(allowHeaders).toContain("mcp-name");
    expect(res.headers.get("access-control-max-age")).toBe("86400");
  });

  it("POST /mcp initialize and tools/list succeed from cross-origin VTT request", async () => {
    const initReq = new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        host: "localhost",
        origin: "https://vtt.example.com",
        "content-type": "application/json",
        accept: "application/json, text/event-stream"
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test-vtt", version: "1.0.0" }
        }
      })
    });
    const initRes = await worker.fetch(initReq, {} as Env, {} as ExecutionContext);
    expect(initRes.status).toBe(200);
    expect(initRes.headers.get("access-control-allow-origin")).toBe("*");
    const initText = await initRes.text();
    expect(initText).toContain("mythras-srd-mcp");

    const listReq = new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        host: "localhost",
        origin: "https://vtt.example.com",
        "content-type": "application/json",
        accept: "application/json, text/event-stream"
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list"
      })
    });
    const listRes = await worker.fetch(listReq, {} as Env, {} as ExecutionContext);
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get("access-control-allow-origin")).toBe("*");
    const listText = await listRes.text();
    expect(listText).toContain("search_rules");
  });

  it("unknown route returns 404", async () => {
    const req = new Request("http://localhost/does-not-exist");
    const res = await worker.fetch(req, {} as Env, {} as ExecutionContext);
    expect(res.status).toBe(404);
  });
});
