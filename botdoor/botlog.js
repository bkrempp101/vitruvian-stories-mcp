// Bot hit logging for the MCP worker. Wraps the existing worker; never touches its logic.
// Stores only: UTC-day aggregate counters + the last 60 hits (time, bot class, user-agent, host, path, status, country, MCP method/tool name).
// Never stores IPs, request bodies, tool arguments or queries. Free KV: at most CAP writes a day.
import { classify } from "./botclass.js";
const CAP = 700;
const SKIP_PATHS = new Set(["/favicon.ico"]);
function ptDay(d = new Date()) { return d.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }); }
const j = (o, s = 200) => new Response(JSON.stringify(o, null, 1), { status: s, headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*" } });

function ptParts(d = new Date()) {
  const day = ptDay(d);
  const hh = d.toLocaleTimeString("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", hour12: false }).slice(0, 2);
  return { day, hh };
}
function normPath(p) {
  return p.replace(/^\/remedies\/[^/]+\.md$/, "/remedies/*.md").replace(/^\/stories\/[^/]+\.md$/, "/stories/*.md").replace(/^\/api\/[^/]+$/, "/api/*").slice(0, 120);
}
// One KV key per (PT day, hour, bot class, host, path, MCP label). Value = hit count (read-modify-write, may undercount a little). Metadata keeps the first user-agent seen.
export async function record(env, hit) {
  if (!env || !env.WAITLIST || !hit || !hit.cls) return;
  try {
    const { day, hh } = ptParts();
    const path = normPath(hit.path || "/");
    const key = ("b:" + day + ":" + hh + ":" + hit.cls + ":" + hit.host + path + ":" + (hit.mcp || "")).slice(0, 480);
    const cur = await env.WAITLIST.getWithMetadata(key);
    // Free KV allows 1000 writes a day (shared with the waitlist). Tool calls are counted every time; everything else is written once per hour per bot class and path.
    const important = !!hit.mcp; // only MCP/REST tool calls are counted every time
    if (cur.value && !important) return;
    const n = (Number(cur.value) || 0) + 1;
    const meta = cur.metadata || { cls: hit.cls, host: hit.host, path, mcp: hit.mcp || "", ua: (hit.ua || "").slice(0, 110), country: hit.country || "", status: hit.status || 0, first: new Date().toISOString(), day, hh };
    meta.last = new Date().toISOString(); meta.n = n;
    await env.WAITLIST.put(key, String(n), { metadata: meta, expirationTtl: 14 * 86400 });
  } catch {}
}
async function readDays(env, days) {
  const out = []; let lists = 0;
  for (let i = 0; i < days; i++) {
    const day = ptDay(new Date(Date.now() - i * 86400000));
    let cursor; const rows = [];
    do {
      const r = await env.WAITLIST.list({ prefix: "b:" + day + ":", cursor, limit: 1000 });
      lists++;
      for (const k of r.keys) rows.push({ n: 0, ...(k.metadata || {}), key: k.name });
      cursor = r.list_complete ? undefined : r.cursor;
    } while (cursor && lists < 12);
    out.push({ day, rows });
  }
  return out;
}
async function summary(env, days) {
  const data = await readDays(env, days); const res = [];
  for (const { day, rows } of data) {
    const d = { day, keys: rows.length, cls: {}, hosts: {}, paths: {}, mcp: {}, uas: {}, hours: {}, recent: [] };
    for (const r of rows) {
      const n = Number(r.n) || 1;
      d.cls[r.cls] = (d.cls[r.cls] || 0) + n;
      d.hosts[r.host] = (d.hosts[r.host] || 0) + n;
      const pk = r.host + r.path; d.paths[pk] = (d.paths[pk] || 0) + n;
      if (r.mcp) d.mcp[r.mcp] = (d.mcp[r.mcp] || 0) + n;
      const uk = r.cls + " | " + r.ua; d.uas[uk] = (d.uas[uk] || 0) + n;
      d.hours[r.hh] = (d.hours[r.hh] || 0) + n;
      d.recent.push({ t: r.last || r.first, cls: r.cls, ua: r.ua, host: r.host, path: r.path, mcp: r.mcp || "", status: r.status, country: r.country, n });
    }
    d.recent.sort((a, b) => (a.t < b.t ? 1 : -1)); d.recent = d.recent.slice(0, 80);
    d.total = Object.values(d.cls).reduce((a, b) => a + b, 0);
    res.push(d);
  }
  return res;
}

async function mcpLabel(request) {
  try {
    const t = await request.clone().text();
    if (t.length > 70000) return "mcp:large";
    const x = JSON.parse(t); const one = Array.isArray(x) ? x[0] : x;
    if (!one || !one.method) return "mcp";
    if (one.method === "tools/call" && one.params && typeof one.params.name === "string") return "tools/call:" + one.params.name.slice(0, 60);
    return String(one.method).slice(0, 40);
  } catch { return "mcp"; }
}

export function wrap(inner, card) {
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const p = url.pathname;
      const ua = request.headers.get("user-agent") || "";
      const cls = classify(ua);
      const country = request.headers.get("cf-ipcountry") || "";
      // --- bot door pointers (GET)
      if (request.method === "GET" && (p === "/.well-known/mcp.json" || p === "/.well-known/mcp" || p === "/.well-known/mcp/server-card.json")) {
        if (cls) ctx.waitUntil(record(env, { cls, ua, host: "worker", path: p, status: 200, country }));
        return j(card(url.origin));
      }
      // --- hits from the Pages sites (middleware); shared key, no health data
      if (p === "/_log" && request.method === "POST") {
        if (!env.BOT_LOG_KEY || request.headers.get("x-botdoor-key") !== env.BOT_LOG_KEY) return j({ error: "forbidden" }, 403);
        try {
          const b = await request.json();
          if (b && b.cls && typeof b.host === "string" && typeof b.path === "string" && (!b.ua || classify(String(b.ua)))) await record(env, { cls: String(b.cls).slice(0, 40), ua: String(b.ua || ""), host: b.host.slice(0, 80), path: b.path.slice(0, 120), status: b.status, country: String(b.country || "").slice(0, 4) });
        } catch {}
        return j({ ok: true });
      }
      // --- read the log (Helm)
      if (p === "/_bothits" && request.method === "GET") {
        if (!env.BOTHITS_TOKEN || request.headers.get("authorization") !== "Bearer " + env.BOTHITS_TOKEN) return j({ error: "forbidden" }, 403);
        const days = Math.min(7, Math.max(1, Number(url.searchParams.get("days")) || 3));
        const out = await summary(env, days);
        return j({ ok: true, tz: "America/Los_Angeles", note: "Counts are per (day, hour, bot class, host, path). Selftest class is our own checks.", days: out });
      }
      let mcp = "";
      if (cls && p === "/mcp" && request.method === "POST") mcp = await mcpLabel(request);
      else if (cls && p.startsWith("/api/")) mcp = "rest:" + p.slice(5, 60);
      const resp = await inner.fetch(request, env, ctx);
      if (cls && !SKIP_PATHS.has(p)) {
        ctx.waitUntil(record(env, { cls, ua, host: "worker", path: p, status: resp.status, country, mcp }));
      }
      return resp;
    }
  };
}
