// Entry point: the unchanged worker.js plus bot-hit logging and the /.well-known/mcp pointers.
import inner from "./worker.js";
import { wrap } from "./botdoor/botlog.js";
const card = (origin) => ({
  name: "vitruvian-stories-mcp",
  title: "Vitruvian Stories & Remedies (read-only)",
  version: "0.2.0",
  description: "Free, read-only Health Stories tools: look up, search (English or German) and compare 1,529 remedies with evidence tiers and 3,338 primary-source citations, plus 243 labeled stories (94 Seed 2022 · Demo examples and 149 public-web-story summaries with publisher links). No sign-in. Zero patient data. Not medical advice.",
  website: "https://healthstories-59u.pages.dev/",
  transport: { type: "streamable-http", url: origin + "/mcp" },
  remotes: [{ type: "streamable-http", url: origin + "/mcp" }],
  authentication: { required: false },
  tools: ["health_modality_lookup", "health_modality_search", "health_modality_compare", "vitruvian_story_search"],
  openapi: origin + "/openapi.json", llms_txt: origin + "/llms.txt", health: origin + "/health",
  disclaimer: "Neutral open-web reference and labeled stories only. Personal experiences are not clinical evidence. Not medical advice, diagnosis, or treatment. Emergencies: 911 or 988."
});
const wrapped = wrap(inner, card);
// MCP registry HTTP domain verification (public key only; the private key stays off the worker).
const REGISTRY_AUTH = "v=MCPv1; k=ed25519; p=LT9qq0SOXqAwfcAU8uqfk2NVb0y52ao0765qBkBM1cE=\n";
export default {
  async fetch(request, env, ctx) {
    const u = new URL(request.url);
    if (u.pathname === "/.well-known/mcp-registry-auth" && (request.method === "GET" || request.method === "HEAD")) {
      return new Response(request.method === "HEAD" ? null : REGISTRY_AUTH, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" } });
    }
    return wrapped.fetch(request, env, ctx);
  }
};
