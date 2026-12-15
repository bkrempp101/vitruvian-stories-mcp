// Vitruvian Stories & Remedies — read-only public MCP worker (free Cloudflare Worker).
// Zero auth, no secrets. Searches are not stored. The only thing stored is an optional waitlist email (POST /waitlist, D1; KV fallback). Catalog is open-web-reference only.
// Public stories: 94 labeled "Seed 2022 · Demo" examples plus 149 "public-web-story" summaries of stories already published publicly by their authors/publishers (own-words summaries with publisher + source link; not Seed 2022, not consented donations, no copied full text).
import catalog from "./data/catalog.json";
import storiesPack from "./data/stories.json";

const INFO = {
  name: "vitruvian-stories-mcp",
  title: "Vitruvian Stories & Remedies (read-only)",
  version: "0.2.0"
};
const SITE = "https://healthstories-59u.pages.dev";
const DISCLAIMER = "Neutral open-web reference and labeled stories only. Personal experiences are not clinical evidence. Not medical advice, diagnosis, or treatment. Review primary sources and consult a qualified clinician. Emergencies: 911 or 988.";
const REFUSAL = "This reference tool only answers general lookups from public sources and cannot accept personal identifiers, patient records, or individualized medical questions.";
const MAX_BODY = 64 * 1024;
const MAX_STR = 200;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 60;
const buckets = new Map();

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id",
  "Access-Control-Max-Age": "86400",
  "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "X-Frame-Options": "DENY"
};

const BLOCK_RE = [
  /\b\d{3}-\d{2}-\d{4}\b/,
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
  /\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/,
  /\b(?:dob|date of birth|born on|ssn|insurance id|member id|mrn)\b/i,
  /\b(?:my patient|patient named|diagnose me|should i take|what dose should i|prescribe me)\b/i
];

function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), { status, headers: { ...CORS, ...extra } });
}
function text(s, status = 200, type = "text/plain; charset=utf-8") {
  return new Response(s, { status, headers: { ...CORS, "Content-Type": type } });
}
function clientIp(request) {
  return request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() || "unknown";
}
function rateLimit(request) {
  const ip = clientIp(request);
  const now = Date.now();
  let b = buckets.get(ip);
  if (!b || now - b.start > RATE_WINDOW_MS) { b = { start: now, n: 0 }; buckets.set(ip, b); }
  b.n += 1;
  if (buckets.size > 4000) {
    for (const [k, v] of buckets) { if (now - v.start > RATE_WINDOW_MS) buckets.delete(k); }
  }
  if (b.n > RATE_MAX) {
    const retry = Math.ceil((RATE_WINDOW_MS - (now - b.start)) / 1000);
    return json({ error: "rate_limited", message: "Too many requests. Please slow down." }, 429, { "Retry-After": String(retry) });
  }
  return null;
}
function blocked(obj) {
  const txt = typeof obj === "string" ? obj : JSON.stringify(obj || {});
  if (txt.length > 20_000) return true;
  return BLOCK_RE.some((r) => r.test(txt));
}
function clip(s, n = MAX_STR) {
  return String(s ?? "").trim().slice(0, n);
}
function shapeMod(m) {
  return {
    id: m.id,
    name: m.name,
    aliases: m.aliases || [],
    category: m.category,
    summary: m.summary,
    commonly_tried_for: m.commonly_tried_for || [],
    safety_caveats: m.caveats || [],
    provenance: "open-web-reference",
    verified_sources: m.sources || [],
    evidence_tier: m.strength_tier || null,
    evidence_score: Number.isFinite(m.strength_score) ? m.strength_score : null,
    safety_flag: !!m.safety_flag,
    page_url: SITE + "/remedies/" + encodeURIComponent(m.id) + "/",
    markdown_url: SITE + "/remedies/" + encodeURIComponent(m.id) + ".md"
  };
}
function mods() {
  return (catalog.modalities || []).filter((m) => m && m.provenance === "open-web-reference");
}
const STORY_NOTE = "Labeled example (Seed 2022 · Demo): an archived personal experience scrubbed of personal identifiers. Not clinical evidence, not a live patient record, not medical advice.";
const PUBLIC_STORY_NOTE = "Publicly published story (public-web-story), summarized in our own words with a link back to the publisher; copyright stays with the author/publisher. Not Seed 2022, not a consented donation. Personal experience is not clinical evidence, not a live patient record, not medical advice.";
let STORY_CACHE = null;
function publicStories() {
  if (STORY_CACHE) return STORY_CACHE;
  const list = Array.isArray(storiesPack) ? storiesPack : (storiesPack.stories || []);
  STORY_CACHE = list.map((s) => ({
    id: String(s.id),
    title: s.title,
    badge: s.provenance === "public-web-story" ? "Public story · summary" : "Seed 2022 · Demo",
    provenance: s.provenance || "seed-2022-demo",
    publisher: s.publisher || null,
    source_url: s.source_url || null,
    condition: s.cond || s.condition || "",
    tags: s.tagl ? s.tagl.map((t) => String(t).replace(/&amp;/g, "&")) : (s.tags || []),
    timeline: s.timel || s.duration_band || "",
    age_band: s.agel || s.age_band || "",
    key_points: Array.isArray(s.short) ? s.short : (s.points || []),
    takeaway: s.takeaway || "",
    page_url: SITE + "/#/story/" + encodeURIComponent(String(s.id)),
    note: s.provenance === "public-web-story" ? PUBLIC_STORY_NOTE : STORY_NOTE
  }));
  return STORY_CACHE;
}

function lookup(a) {
  if (blocked(a)) return { refused: true, message: REFUSAL };
  const q = clip(a.query || a.name || a.id).toLowerCase();
  if (!q) return { error: "query_required", message: "query is required (e.g. berberine, LDN, acupuncture)." };
  const all = mods();
  for (const m of all) {
    if (String(m.id || "").toLowerCase() === q || String(m.name || "").toLowerCase() === q || (m.aliases || []).some((al) => String(al).toLowerCase() === q)) {
      return { match_type: "exact", modality: shapeMod(m), catalog_updated_at: catalog.updated_at, note: DISCLAIMER };
    }
  }
  const part = all.filter((m) => [m.id, m.name, ...(m.aliases || [])].join(" ").toLowerCase().includes(q)).slice(0, 5).map(shapeMod);
  return { match_type: part.length ? "partial" : "none", count: part.length, matches: part, catalog_updated_at: catalog.updated_at, note: DISCLAIMER };
}
// ---- Smart condition/symptom ranking (reused by /api/health_modality_search when "query" is given) ----
const STOP = new Set(("a an the i my me we you is are am be have has had having with for of and or in on to at from about what how can do does should any some very really bad issue issues problem problems trouble troubles symptom symptoms condition conditions disease disorder help helps helping remedy remedies treatment treatments natural something related thing things feel feeling feels like get getting got been being it its that this there so just more less too much lot often always sometimes " +
  "ich habe hab mein meine meinen meiner mit und oder der die das den dem des ein eine einen einer einem bei fur fuer von zu zum zur im auf an ist sind was wie kann soll hilft hilfe probleme problem beschwerde beschwerden symptom symptome erkrankung krankheit mittel naturlich gegen wegen").split(" "));
const CONCEPTS = [
  ["gallbladder gallenblase gallenblasen galle gallen gallenstein gallensteine cholecyst biliary gallstone gallstones", "gallbladder gallstones gallstone bile biliary cholecystitis ~liver"],
  ["bile gallensaft", "bile biliary gallbladder ~liver"],
  ["liver leber hepatic hepatitis", "liver hepatic ~bile"],
  ["kidney niere nieren renal", "kidney renal"],
  ["stomach magen gastric gastritis", "stomach gastric digestion nausea reflux"],
  ["heartburn sodbrennen reflux gerd", "reflux gerd heartburn"],
  ["digestion digestive verdauung bloating bloated blahungen bauch belly gut darm ibs bowel", "digestive digestion bloating ibs bowel gut"],
  ["constipation verstopfung", "constipation bowel digestion"],
  ["diarrhea diarrhoea durchfall", "diarrhea ibs digestion"],
  ["nausea ubelkeit ubel vomiting erbrechen", "nausea vomiting"],
  ["sleep sleeping sleepless insomnia schlaf schlaflos schlafprobleme einschlafen", "insomnia sleep"],
  ["anxiety anxious angst nervous nervos stress stressed", "anxiety stress calm"],
  ["depression depressed mood stimmung traurig", "depression mood"],
  ["headache headaches migraine kopfschmerz kopfschmerzen migrane", "headache migraine"],
  ["pain schmerz schmerzen ache aches", "pain"],
  ["back rucken ruckenschmerzen", "back pain"],
  ["joint joints gelenk gelenke gelenkschmerzen arthritis arthrose osteoarthritis", "joint arthritis osteoarthritis pain"],
  ["muscle muskel muskeln cramps krampfe", "muscle cramps"],
  ["fatigue tired tiredness exhausted mude mudigkeit erschopfung energy", "fatigue energy"],
  ["cold flu erkaltung grippe cough husten throat hals", "cold flu cough respiratory sore_throat"],
  ["allergy allergies allergie heuschnupfen hayfever", "allergies allergy hay_fever"],
  ["skin haut eczema ekzem acne akne psoriasis", "skin eczema acne psoriasis"],
  ["hypertension bluthochdruck", "blood_pressure hypertension cardiovascular"],
  ["cholesterol cholesterin", "cholesterol lipid"],
  ["diabetes blutzucker glucose", "diabetes blood_sugar glucose"],
  ["weight abnehmen gewicht obesity ubergewicht", "weight obesity metabolic"],
  ["immune immun immunity abwehr", "immune immunity"],
  ["menopause wechseljahre", "menopause hot_flashes"],
  ["hair haar", "hair"],
  ["cancer krebs", "cancer"],
  ["inflammation entzundung", "inflammation"],
  ["infection infektion", "infection antimicrobial"],
  ["thyroid schilddruse", "thyroid"],
  ["heart herz", "cardiovascular heart"],
  ["bone knochen osteoporosis osteoporose", "bone osteoporosis"],
  ["memory gedachtnis concentration konzentration focus", "cognitive memory brain"]
];
// Simple German remedy names -> English catalog names
const DE_NAMES = {
  mariendistel: "milk thistle", ingwer: "ginger", kurkuma: "curcumin turmeric", curcuma: "curcumin turmeric", johanniskraut: "st john wort hypericum",
  baldrian: "valerian", kamille: "chamomile", knoblauch: "garlic allicin", pfefferminz: "peppermint", pfefferminzol: "peppermint",
  artischocke: "artichoke", lowenzahn: "dandelion", weihrauch: "boswellia frankincense", schwarzkummel: "black seed nigella",
  akupunktur: "acupuncture", weissdorn: "hawthorn", ashwagandha: "ashwagandha", magnesium: "magnesium", heilpilz: "mushroom reishi",
  tee: "tea", honig: "honey", massage: "massage", yoga: "yoga", meditation: "meditation", kraut: "herb", krauter: "herb"
};
const SUGGEST_Q = { en: ["sleep", "pain", "digestion", "anxiety", "fatigue", "headache", "gallbladder"], de: ["Schlaf", "Schmerzen", "Verdauung", "Angst", "Müdigkeit", "Kopfschmerzen", "Galle"] };
function fold(s) {
  return String(s || "").toLowerCase().replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss").replace(/[\u0300-\u036f]/g, "");
}
function toks(q) {
  return fold(q).replace(/gall bladder/g, "gallbladder").replace(/hay fever/g, "hayfever").replace(/acid reflux/g, "reflux").replace(/[^a-z0-9\s'-]/g, " ").split(/\s+/).map((t) => t.replace(/^['-]+|['-]+$/g, "")).filter((t) => t && !STOP.has(t) && (t.length > 1));
}
let SMART_INDEX = null;
function smartIndex() {
  if (SMART_INDEX) return SMART_INDEX;
  const rows = mods().map((m) => ({
    m,
    f: [
      [fold(m.name), 10],
      [fold((m.aliases || []).join(" | ")), 8],
      [fold((m.commonly_tried_for || []).join(" | ")), 7],
      [fold(m.summary), 3],
      [fold(m.category), 2],
      [fold((m.caveats || []).join(" | ")), 1]
    ]
  }));
  const vocab = new Set();
  for (const r of rows) for (const [txt, w] of r.f) if (w >= 7) for (const t of txt.split(/[^a-z]+/)) if (t.length >= 4) vocab.add(t);
  SMART_INDEX = { rows, vocab: [...vocab], re: new Map() };
  return SMART_INDEX;
}
function termRe(t) {
  const ix = smartIndex();
  let r = ix.re.get(t);
  if (!r) {
    const base = t.length > 4 && t.endsWith("s") ? t.slice(0, -1) : t;
    r = new RegExp("(^|[^a-z0-9])" + base.replace(/[^a-z0-9 ]/g, "\\$&"));
    ix.re.set(t, r);
  }
  return r;
}
function groupFor(tok) {
  const direct = [tok];
  const exp = new Set();
  for (const [keys, ex] of CONCEPTS) if (keys.split(" ").includes(tok)) for (const e of ex.split(" ")) exp.add(e.replace(/_/g, " "));
  if (DE_NAMES[tok]) exp.add(DE_NAMES[tok]);
  exp.delete(tok);
  return { tok, direct, exp: [...exp] };
}
function scoreRows(groups) {
  const ix = smartIndex();
  const out = [];
  for (const r of ix.rows) {
    let total = 0, hit = 0;
    for (const g of groups) {
      let best = 0;
      for (const t of g.direct) { const re = termRe(t); for (const [txt, w] of r.f) if (re.test(txt) && w > best) best = w; }
      for (const t0 of g.exp) { const weak = t0[0] === "~"; const t = weak ? t0.slice(1) : t0; const k = weak ? 0.35 : 0.75; const re = termRe(t); for (const [txt, w] of r.f) if (re.test(txt) && w * k > best) best = w * k; }
      if (best > 0) { hit++; total += best; }
    }
    if (hit) out.push({ m: r.m, score: total + (hit === groups.length ? 5 : 0) });
  }
  out.sort((a, b) => b.score - a.score);
  if (out.length) { const cut = out[0].score * 0.25; return out.filter((x) => x.score >= cut); }
  return out;
}
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let cur = [i], mn = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); mn = Math.min(mn, cur[j]); }
    if (mn > max) return max + 1;
    for (let j = 0; j <= b.length; j++) prev[j] = cur[j];
  }
  return prev[b.length];
}
function smartSearch(a) {
  const q = clip(a.query).toLowerCase();
  let lim = Number(a.limit);
  if (!Number.isFinite(lim)) lim = 8;
  lim = Math.min(25, Math.max(1, Math.floor(lim)));
  const lang = a.lang === "de" ? "de" : "en";
  const all = mods();
  const base = { total_catalog_modalities: all.length, catalog_updated_at: catalog.updated_at, note: DISCLAIMER, query: q };
  let tokens = toks(q);
  if (!tokens.length) tokens = fold(q).split(/[^a-z0-9]+/).filter((t) => t.length > 2);
  let groups = tokens.map(groupFor);
  let rows = groups.length ? scoreRows(groups) : [];
  let type = "ranked", didYouMean = null;
  if (!rows.length && tokens.length) {
    const ix = smartIndex();
    let changed = false;
    const fixed = tokens.map((t) => {
      if (t.length < 4 || ix.vocab.includes(t) || CONCEPTS.some(([k]) => k.split(" ").includes(t)) || DE_NAMES[t]) return t;
      const max = t.length >= 8 ? 2 : 1;
      let bestW = null, bestD = max + 1;
      for (const w of ix.vocab) { const d = lev(t, w, max); if (d < bestD) { bestD = d; bestW = w; if (d === 1) break; } }
      if (bestW && bestD <= max) { changed = true; return bestW; }
      return t;
    });
    if (changed) { groups = fixed.map(groupFor); rows = scoreRows(groups); type = "fuzzy"; didYouMean = fixed.join(" "); }
  }
  const interpreted = [...new Set(groups.flatMap((g) => [...g.direct, ...g.exp.map((e) => e.replace(/^~/, ""))]))].slice(0, 12);
  if (!rows.length) {
    // Never a dead end: broad suggestions from each category
    const seen = new Set(), picks = [];
    for (const m of all) { if (!seen.has(m.category)) { seen.add(m.category); picks.push(m); } }
    return { ...base, match_type: "suggestions", matched_count: 0, returned_count: picks.length, results: picks.slice(0, lim).map(shapeMod), suggested_queries: SUGGEST_Q[lang] };
  }
  return { ...base, match_type: type, did_you_mean: didYouMean, interpreted, matched_count: rows.length, returned_count: Math.min(rows.length, lim), results: rows.slice(0, lim).map((r) => shapeMod(r.m)), suggested_queries: SUGGEST_Q[lang] };
}

function search(a) {
  if (blocked(a)) return { refused: true, message: REFUSAL };
  if (a.query && !a.keyword && !a.topic && !a.category) return smartSearch(a);
  const q = clip(a.keyword || a.topic || a.query).toLowerCase();
  const cat = clip(a.category, 80).toLowerCase();
  let lim = Number(a.limit);
  if (!Number.isFinite(lim)) lim = 10;
  lim = Math.min(25, Math.max(1, Math.floor(lim)));
  const all = mods();
  const rows = all.filter((m) => {
    const okCat = !cat || String(m.category || "").toLowerCase() === cat;
    const hay = [m.id, m.name, m.category, m.summary, ...(m.aliases || []), ...(m.commonly_tried_for || []), ...(m.caveats || [])].join(" ").toLowerCase();
    const okQ = !q || hay.includes(q);
    return okCat && okQ;
  });
  return {
    total_catalog_modalities: all.length,
    categories_available: Object.keys(catalog.categories || {}),
    matched_count: rows.length,
    returned_count: Math.min(rows.length, lim),
    results: rows.slice(0, lim).map(shapeMod),
    catalog_updated_at: catalog.updated_at,
    note: DISCLAIMER
  };
}
function compare(a) {
  if (blocked(a)) return { refused: true, message: REFUSAL };
  const qs = Array.isArray(a.modalities) ? a.modalities.slice(0, 4).map((x) => clip(x)) : [];
  if (qs.length < 2) return { error: "modalities_required", message: "Provide 2 to 4 modality names." };
  const found = [];
  const not_found = [];
  for (const q of qs) {
    const r = lookup({ query: q });
    if (r.refused) return r;
    if (r.match_type === "exact") found.push(r.modality);
    else if (r.match_type === "partial" && (r.matches || []).length === 1) found.push(r.matches[0]);
    else not_found.push(q);
  }
  return { compared_count: found.length, not_found, comparison: found, catalog_updated_at: catalog.updated_at, note: DISCLAIMER };
}
function storySearch(a) {
  if (blocked(a)) return { refused: true, message: REFUSAL };
  const q = clip(a.query || a.q).toLowerCase();
  const items = publicStories();
  let lim = Number(a.limit);
  if (!Number.isFinite(lim)) lim = 10;
  lim = Math.min(25, Math.max(1, Math.floor(lim)));
  let rows = !q ? items : items.filter((s) => [s.title, s.condition, s.takeaway, ...(s.tags || []), ...(s.key_points || [])].join(" ").toLowerCase().includes(q));
  if (q && !rows.length) {
    const words = q.split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));
    if (words.length) rows = items.filter((s) => { const h = [s.title, s.condition, s.takeaway, ...(s.tags || []), ...(s.key_points || [])].join(" ").toLowerCase(); return words.some((w) => h.includes(w)); });
  }
  return { total_public_stories: items.length, matched_count: rows.length, returned_count: Math.min(rows.length, lim), stories: rows.slice(0, lim), collection: "94 Seed 2022 · Demo labeled examples + 149 public-web-story summaries", browse_url: SITE + "/#/read", note: DISCLAIMER };
}

const N_MODS = mods().length;
const N_SRC = catalog.total_verified_sources || 0;
const N_STORIES = publicStories().length;
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const TOOLS = [
  { name: "health_modality_lookup", title: "Health Stories: remedy lookup", description: "Look up one of " + N_MODS + " remedies and integrative approaches (open-web reference, " + N_SRC + " primary-source citations) by name or alias. Returns summary, what people try it for, safety caveats, evidence tier, sources and a link to its page. Zero patient data. Not medical advice.", inputSchema: { type: "object", required: ["query"], properties: { query: { type: "string", maxLength: 200, description: "Remedy name, alias or id, e.g. berberine, LDN, acupuncture" } }, additionalProperties: false }, annotations: { title: "Remedy lookup", ...RO }, run: lookup },
  { name: "health_modality_search", title: "Health Stories: search remedies", description: "Search " + N_MODS + " remedies by symptom, goal or condition in plain English or German (query, ranked), or by exact keyword and category. Each result includes evidence tier, caveats, sources and a page link. Not medical advice.", inputSchema: { type: "object", properties: { query: { type: "string", maxLength: 200, description: "Symptom or goal in plain language, e.g. trouble sleeping, Gallenblase" }, keyword: { type: "string", maxLength: 200 }, category: { type: "string", maxLength: 80 }, lang: { type: "string", enum: ["en", "de"] }, limit: { type: "integer", minimum: 1, maximum: 25 } }, additionalProperties: false }, annotations: { title: "Search remedies", ...RO }, run: search },
  { name: "health_modality_compare", title: "Health Stories: compare remedies", description: "Compare 2 to 4 of the " + N_MODS + " remedies side by side: summaries, evidence tiers, caveats and primary sources.", inputSchema: { type: "object", required: ["modalities"], properties: { modalities: { type: "array", minItems: 2, maxItems: 4, items: { type: "string", maxLength: 200 } } }, additionalProperties: false }, annotations: { title: "Compare remedies", ...RO }, run: compare },
  { name: "vitruvian_story_search", title: "Health Stories: search labeled stories", description: "Search the " + N_STORIES + " labeled stories (94 Seed 2022 · Demo examples plus 149 public-web-story summaries with publisher and source link) by condition, symptom or treatment. Returns title, condition, tags, short points, takeaway and a page link. Personal experiences, not clinical evidence.", inputSchema: { type: "object", properties: { query: { type: "string", maxLength: 200, description: "e.g. Lyme, brain fog, acid reflux" }, limit: { type: "integer", minimum: 1, maximum: 25 } }, additionalProperties: false }, annotations: { title: "Search stories", ...RO }, run: storySearch }
];

function handleRpc(m) {
  const { id, method, params } = m || {};
  if (id === undefined && method && String(method).startsWith("notifications/")) return null;
  if (method === "initialize") {
    return { jsonrpc: "2.0", id, result: { protocolVersion: (params && params.protocolVersion) || "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: INFO, instructions: DISCLAIMER } };
  }
  if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
  if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: TOOLS.map(({ run, ...t }) => t) } };
  if (method === "tools/call") {
    const t = TOOLS.find((x) => x.name === (params && params.name));
    if (!t) return { jsonrpc: "2.0", id, error: { code: -32602, message: "Unknown tool" } };
    try {
      const r = t.run((params && params.arguments) || {});
      return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(r) }], structuredContent: r, isError: false } };
    } catch {
      return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "Tool failed." }], isError: true } };
    }
  }
  return { jsonrpc: "2.0", id: id ?? null, error: { code: -32601, message: "Method not found" } };
}

async function readBody(request) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > MAX_BODY) return { error: true, resp: json({ error: "payload_too_large", message: "Request body is too large." }, 413) };
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_BODY) return { error: true, resp: json({ error: "payload_too_large", message: "Request body is too large." }, 413) };
  if (buf.byteLength === 0) return { error: false, data: {} };
  try { return { error: false, data: JSON.parse(new TextDecoder().decode(buf)) }; }
  catch { return { error: true, resp: json({ error: "invalid_json", message: "Invalid JSON body." }, 400) }; }
}


// ---- Waitlist (free KV). Stores only: email, language, timestamp. No IPs, no trackers. ----
const WL_ORIGIN_RE = /^https:\/\/([a-z0-9-]+\.)?(vitruvian-7sp|healthstories-59u|gesundheitsgeschichten)\.pages\.dev$/;
const WL_EMAIL_RE = /^[^\s@<>()\[\]\\,;:"]+@[^\s@<>()\[\]\\,;:"]+\.[A-Za-z]{2,}$/;
const WL_WINDOW_MS = 10 * 60_000;
const WL_MAX_PER_WINDOW = 5;
const WL_DAILY_CAP = 100; // protects the free KV write quota (1,000 writes/day per account, shared with the bot log budget; each signup = 2 writes)
const wlBuckets = new Map();
function wlRate(request) {
  const ip = clientIp(request), now = Date.now();
  let b = wlBuckets.get(ip);
  if (!b || now - b.start > WL_WINDOW_MS) { b = { start: now, n: 0 }; wlBuckets.set(ip, b); }
  b.n += 1;
  if (wlBuckets.size > 2000) { for (const [k, v] of wlBuckets) { if (now - v.start > WL_WINDOW_MS) wlBuckets.delete(k); } }
  return b.n > WL_MAX_PER_WINDOW;
}
async function waitlist(request, env) {
  const origin = request.headers.get("Origin");
  if (origin && !WL_ORIGIN_RE.test(origin)) return json({ ok: false, error: "forbidden" }, 403);
  if (!env || (!env.DB && !env.WAITLIST)) return json({ ok: false, error: "unavailable" }, 503);
  if (wlRate(request)) return json({ ok: false, error: "rate_limited" }, 429, { "Retry-After": "600" });
  const body = await readBody(request);
  if (body.error) return body.resp;
  const d = body.data && typeof body.data === "object" ? body.data : {};
  // Honeypot: bots fill the hidden field. Pretend success, store nothing.
  if (typeof d.website === "string" && d.website.trim() !== "") return json({ ok: true });
  const email = String(d.email || "").trim().toLowerCase();
  if (email.length < 6 || email.length > 254 || !WL_EMAIL_RE.test(email)) return json({ ok: false, error: "invalid_email" }, 400);
  const lang = d.lang === "de" ? "de" : "en";
  if (env.DB) {
    // Primary store: D1 (own free quota; does not use the shared 1,000 KV writes a day).
    try {
      const site = origin ? new URL(origin).hostname : "unknown";
      const today = new Date().toISOString().slice(0, 10);
      const c = await env.DB.prepare("SELECT COUNT(*) AS n FROM waitlist WHERE site LIKE '%pages.dev' AND substr(created_at,1,10)=?").bind(today).first();
      if (c && c.n >= 1000) return json({ ok: false, error: "try_later" }, 503);
      const prior = await env.DB.prepare("SELECT id FROM waitlist WHERE email=? AND site=? AND product=?").bind(email, site, "vitruvian").first();
      if (prior) return json({ ok: true, already: true });
      await env.DB.prepare("INSERT INTO waitlist (email, lang, site, product, page, meta, kind) VALUES (?,?,?,?,?,?,?)").bind(email, lang, site, "vitruvian", String(request.headers.get("Referer") || "").slice(0, 300), "{}", "waitlist").run();
      return json({ ok: true });
    } catch {
      if (!env.WAITLIST) return json({ ok: false, error: "try_later" }, 503);
    }
  }
  const key = "e:" + email;
  if (await env.WAITLIST.get(key)) return json({ ok: true, already: true });
  const day = "cap:wl:" + new Date().toISOString().slice(0, 10); // UTC day = Cloudflare quota reset
  const used = Number(await env.WAITLIST.get(day)) || 0;
  if (used >= WL_DAILY_CAP) return json({ ok: false, error: "try_later" }, 503);
  await env.WAITLIST.put(key, JSON.stringify({ email, lang, at: new Date().toISOString() }));
  await env.WAITLIST.put(day, String(used + 1), { expirationTtl: 172800 });
  return json({ ok: true });
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
      if (request.method !== "GET" && request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
      const limited = rateLimit(request);
      if (limited) return limited;
      if (url.pathname === "/waitlist" && request.method === "POST") return await waitlist(request, env);
      const all = mods();
      if (url.pathname === "/" || url.pathname === "/health") {
        if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
        return json({ ok: true, server: INFO, endpoints: { mcp: "/mcp", tools: "/tools", openapi: "/openapi.json", rest: "/api/<tool_name>", llms: "/llms.txt" }, tool_count: TOOLS.length, catalog: { total_modalities: all.length, total_verified_sources: catalog.total_verified_sources, updated_at: catalog.updated_at, provenance: "open-web-reference" }, public_demo_stories: publicStories().length, site: SITE, note: DISCLAIMER });
      }
      if (url.pathname === "/tools" && request.method === "GET") return json({ tools: TOOLS.map(({ run, ...t }) => t), note: DISCLAIMER });
      if (url.pathname === "/robots.txt" && request.method === "GET") {
        return text("User-agent: *\nAllow: /\n\nUser-agent: OAI-SearchBot\nAllow: /\nUser-agent: GPTBot\nAllow: /\nUser-agent: PerplexityBot\nAllow: /\nUser-agent: Claude-SearchBot\nAllow: /\n\n# " + url.origin + "/llms.txt\n");
      }
      if (url.pathname === "/llms.txt" && request.method === "GET") {
        return text("# Health Stories by Vitruvian (read-only MCP)\n\n> " + all.length + " remedies and integrative approaches, " + (catalog.total_verified_sources || 0) + " primary-source citations, " + publicStories().length + " labeled stories (94 Seed 2022 · Demo, 149 public-web-story summaries). Provenance: open-web-reference. Zero patient records. " + DISCLAIMER + "\n\nSite: " + SITE + "/ (one page per remedy: " + SITE + "/remedies/<id>/, site llms.txt: " + SITE + "/llms.txt)\n\n- POST " + url.origin + "/mcp\n- GET " + url.origin + "/openapi.json\n- POST " + url.origin + "/api/health_modality_lookup\n- POST " + url.origin + "/api/health_modality_search\n- POST " + url.origin + "/api/health_modality_compare\n- POST " + url.origin + "/api/vitruvian_story_search\n");
      }
      if (url.pathname === "/openapi.json" && request.method === "GET") {
        const paths = { "/health": { get: { summary: "Health", responses: { "200": { description: "OK" } } } }, "/mcp": { post: { summary: "MCP Streamable HTTP", responses: { "200": { description: "JSON-RPC" } } } } };
        for (const t of TOOLS) {
          paths["/api/" + t.name] = { post: { operationId: t.name, summary: t.title, description: t.description, requestBody: { content: { "application/json": { schema: t.inputSchema } } }, responses: { "200": { description: "OK" }, "429": { description: "Rate limited" } } } };
        }
        return json({ openapi: "3.1.0", info: { title: INFO.title, version: INFO.version, description: DISCLAIMER }, servers: [{ url: url.origin }], paths });
      }
      if (url.pathname === "/mcp" && request.method === "POST") {
        const body = await readBody(request);
        if (body.error) return body.resp;
        const data = body.data;
        if (Array.isArray(data)) {
          if (data.length > 20) return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Batch too large" } }, 400);
          return json(data.map(handleRpc).filter(Boolean));
        }
        const res = handleRpc(data);
        return res === null ? new Response(null, { status: 202, headers: CORS }) : json(res);
      }
      if (url.pathname.startsWith("/api/") && request.method === "POST") {
        const name = url.pathname.slice(5);
        const t = TOOLS.find((x) => x.name === name);
        if (!t) return json({ error: "unknown_tool", available: TOOLS.map((x) => x.name) }, 404);
        const body = await readBody(request);
        if (body.error) return body.resp;
        try { return json(t.run(body.data || {})); }
        catch { return json({ error: "tool_failed", message: "The tool could not complete that request." }, 400); }
      }
      return json({ error: "not_found", endpoints: ["/health", "/tools", "/openapi.json", "/llms.txt", "POST /mcp", "POST /api/<tool_name>"] }, 404);
    } catch {
      return json({ error: "server_error", message: "Something went wrong." }, 500);
    }
  }
};
