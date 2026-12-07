// Bot / non-browser user-agent classifier. Returns a class string for non-human callers, "" for ordinary browsers.
const KNOWN = [
  ["GPTBot","openai-train"],["OAI-SearchBot","openai-search"],["ChatGPT-User","openai-user"],
  ["Claude-SearchBot","anthropic-search"],["Claude-User","anthropic-user"],["ClaudeBot","anthropic-crawl"],["anthropic-ai","anthropic"],
  ["Perplexity-User","perplexity-user"],["PerplexityBot","perplexity"],["Google-Extended","google-extended"],["Google-InspectionTool","google-inspect"],
  ["Googlebot","googlebot"],["bingbot","bing"],["BingPreview","bing"],["Applebot","apple"],["Amazonbot","amazon"],["DuckAssistBot","duckassist"],
  ["Meta-ExternalAgent","meta"],["meta-externalfetcher","meta"],["MistralAI-User","mistral"],["CCBot","commoncrawl"],["cohere","cohere"],["YouBot","you"],
  ["Bytespider","bytedance"],["Diffbot","diffbot"],["PetalBot","petal"],["YandexBot","yandex"],["Yandex","yandex"],["Baiduspider","baidu"],["DuckDuckBot","duckduckgo"],
  ["facebookexternalhit","social-preview"],["Twitterbot","social-preview"],["Slackbot","social-preview"],["LinkedInBot","social-preview"],["Discordbot","social-preview"],["TelegramBot","social-preview"],["WhatsApp","social-preview"],
  ["SemrushBot","seo"],["AhrefsBot","seo"],["MJ12bot","seo"],["DotBot","seo"],["IndexNow","indexnow"],
  ["Smithery","mcp-directory"],["glama","mcp-directory"],["PulseMCP","mcp-directory"],["mcp.so","mcp-directory"],
  ["modelcontextprotocol","mcp-client"],["claude-code","mcp-client"],["mcp-remote","mcp-client"],["python-mcp","mcp-client"],["node-mcp","mcp-client"]
];
const SCRIPTS = [["python-requests","python-requests"],["python-httpx","python-httpx"],["aiohttp","aiohttp"],["curl/","curl"],["Wget","wget"],["node-fetch","node-fetch"],["undici","undici"],["axios","axios"],["okhttp","okhttp"],["Go-http-client","go-http"],["Java/","java"],["libwww","libwww"],["Deno","deno"],["Bun/","bun"],["got (","got"],["Python-urllib","python-urllib"],["Apache-HttpClient","java-http"],["PostmanRuntime","postman"],["insomnia","insomnia"]];
export function classify(ua) {
  ua = ua || "";
  if (/botdoor-selftest/i.test(ua)) return "selftest";
  if (/Helm-(discovery|links|botdoor)|Beacon machine-lane/i.test(ua)) return ""; // our own checks: never logged
  if (!ua) return "no-ua";
  const l = ua.toLowerCase();
  for (const [k, c] of KNOWN) if (l.includes(k.toLowerCase())) return c;
  if (/HeadlessChrome|Playwright|Puppeteer|PhantomJS|Selenium/i.test(ua)) return ""; // our own test browsers (screenshots, bug tests): not logged, they would burn the free KV write budget
  for (const [k, c] of SCRIPTS) if (ua.includes(k)) return "script:" + c;
  if (/bot|crawler|spider|slurp|fetcher|scraper|agent/i.test(ua)) return "other-bot";
  if (!/^Mozilla\//.test(ua)) return "other-nonbrowser";
  return "";
}
