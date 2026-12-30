import { createMcpHandler } from "agents/mcp/server";
import { createDefaultSrdStore } from "./data/srd-store";
import { createMythrasMcpServer } from "./mcp/server";
import { renderLandingPage } from "./web/landing-page";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID, Mcp-Method, Mcp-Name",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400"
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

// This server is intentionally public, unauthenticated, and read-only so browser
// MCP clients (MCP Inspector, Cloudflare AI Playground, web VTTs) can connect
// from any origin.
//
// SECURITY WARNING: If authentication, user data, or write tools are ever added,
// replace `allowedOriginHostnames: "*"` with an explicit allowlist of trusted
// origin hostnames and tighten CORS headers accordingly.
const mcpHandler = createMcpHandler(() => createMythrasMcpServer(), {
  route: "/mcp",
  allowedHostnames: ["mcp.mythras.net", "localhost", "127.0.0.1"],
  allowedOriginHostnames: "*",
  corsOptions: {
    origin: "*",
    methods: "GET, POST, DELETE, OPTIONS",
    headers: CORS_HEADERS["Access-Control-Allow-Headers"],
    exposeHeaders: CORS_HEADERS["Access-Control-Expose-Headers"],
    maxAge: 86400
  }
});

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/mcp") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
      const response = await mcpHandler(request, env, ctx);
      return withCors(response);
    }

    if (url.pathname === "/health") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
      const health = createDefaultSrdStore().getHealthInfo();
      return new Response(JSON.stringify(health), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          ...CORS_HEADERS
        }
      });
    }

    if (url.pathname === "/") {
      const health = createDefaultSrdStore().getHealthInfo();
      return new Response(renderLandingPage(health), {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=300"
        }
      });
    }

    return new Response("Not Found", { status: 404 });
  }
} satisfies ExportedHandler<Env>;
