# Vitruvian Stories MCP

Free, read-only [Model Context Protocol](https://modelcontextprotocol.io/) server for [Health Stories](https://healthstories-59u.pages.dev/). AI agents can look up, search, and compare 575 remedies and integrative approaches with evidence tiers (1,028 primary-source citations) and search 59 labeled example stories (Seed 2022 · Demo). Every result links to its page on the site. These are the counts the live endpoint serves today (see `GET /health`). The full Health Stories website data has 247 stories and 731 remedies with 1,223 verified sources: [stories](https://healthstories-59u.pages.dev/stories/), [remedies](https://healthstories-59u.pages.dev/remedies/), [for agents](https://healthstories-59u.pages.dev/for-ai/).

**Not medical advice.** This is a neutral open-web reference plus labeled stories only (Seed 2022 · Demo examples and public-web-story summaries; the latter are not Seed 2022 and not consented donations). Personal experiences are not clinical evidence. It is not a diagnosis or a treatment. Review primary sources and consult a qualified clinician. Emergencies: 911 or 988.

This repository is the public Cloudflare Worker source for the Health Stories tools. It is not the local Vitruvian app, and it does not include personal health records.

## Endpoint

[https://vitruvian-stories-mcp.ksystemnotifications.workers.dev/mcp](https://vitruvian-stories-mcp.ksystemnotifications.workers.dev/mcp)

- Transport: Streamable HTTP
- Authentication: none
- Cost: free

## Tools

| Tool | What it does |
| --- | --- |
| `health_modality_lookup` | Look up one of 575 remedies by name or alias, with evidence tier, safety caveats, primary sources and a page link. |
| `health_modality_search` | Search by symptom or goal in English or German (ranked), or by category or keyword. |
| `health_modality_compare` | Compare 2 to 4 remedies on summaries, evidence tiers, caveats and primary sources. |
| `vitruvian_story_search` | Search the 59 labeled example stories, Seed 2022 · Demo (title, condition, tags, short points, takeaway, page link). Not live patient records. |

The worker refuses personal identifiers and individualized clinical questions. Searches are not stored.

REST twins: `POST /api/<tool_name>`. Discovery: `GET /health`, `GET /tools`, `GET /openapi.json`, `GET /llms.txt`.

## Client config

```json
{
  "mcpServers": {
    "vitruvian-stories": {
      "url": "https://vitruvian-stories-mcp.ksystemnotifications.workers.dev/mcp"
    }
  }
}
```

## Links

- Health Stories site: [https://healthstories-59u.pages.dev/](https://healthstories-59u.pages.dev/)
- Official MCP registry entry: [dev.workers.ksystemnotifications.vitruvian-stories-mcp/vitruvian-stories](https://registry.modelcontextprotocol.io/v0.1/servers?search=vitruvian-stories)
- Glama listing: [Vitruvian Stories on Glama](https://glama.ai/mcp/servers/bkrempp101/vitruvian-stories-mcp) · [Glama connector](https://glama.ai/mcp/connectors/dev.workers.ksystemnotifications.vitruvian-stories-mcp/vitruvian-stories)
- For agents page: [https://healthstories-59u.pages.dev/for-ai/](https://healthstories-59u.pages.dev/for-ai/)
- Open remedy catalog (CC BY 4.0): [health-stories-remedy-catalog](https://github.com/bkrempp101/health-stories-remedy-catalog)

## Run your own copy (optional)

The live endpoint above is the supported server. To deploy your own copy on Cloudflare's free plan, clone this repository and run `npx wrangler deploy`.

The four tools work with no extra setup. Optionally bind a KV namespace as `WAITLIST` (for the email waitlist and bot-hit counters) and set the secrets `BOT_LOG_KEY` and `BOTHITS_TOKEN` if you want the operator-only `/_log` and `/_bothits` routes.

## License

MIT
