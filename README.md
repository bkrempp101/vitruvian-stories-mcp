# Vitruvian Stories MCP

Free, read-only [Model Context Protocol](https://modelcontextprotocol.io/) server for [Health Stories](https://healthstories-59u.pages.dev/). AI agents can look up, search, and compare 2,237 remedies, integrative approaches and pressure points with evidence tiers (5,140 primary-source citations) and search 831 labeled stories: 94 example stories (Seed 2022 · Demo) plus 737 publicly published stories summarized in our own words with links back to their publishers (public-web-story). Every result links to its page on the site.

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
| `health_modality_lookup` | Look up one of 2,237 remedies/points by name or alias, with evidence tier, safety caveats, primary sources and a page link. |
| `health_modality_search` | Search by symptom or goal in English or German (ranked), or by category or keyword. |
| `health_modality_compare` | Compare 2 to 4 remedies on summaries, evidence tiers, caveats and primary sources. |
| `vitruvian_story_search` | Search the 831 labeled stories — 94 Seed 2022 · Demo examples plus 737 public-web-story summaries with publisher and source link (title, condition, tags, short points, takeaway, page link). Not live patient records. |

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

## Update 2026-12-17 (interim)

708 pressure-point records added under the new **Pressure Points & Body Maps** category (all 361 classical + 48 WHO extra points, Thai sen, auricular, scalp, Korean hand, shiatsu, marma, reflexology, trigger points, Chapman) and 588 new public-web stories, taking the data to 2,237 remedies/points and 831 stories. Descriptive locations only, no needling instructions. The live endpoint serves these counts after the next Cloudflare deploy (`npx wrangler deploy`); until then it serves the previously deployed version. The full Health Stories website data has 247 stories and 731 remedies with 1,223 verified sources: [stories](https://healthstories-59u.pages.dev/stories/), [remedies](https://healthstories-59u.pages.dev/remedies/), [for agents](https://healthstories-59u.pages.dev/for-ai/). The site catalog's remedies and stories that are not in this repository, merged with this data, would bring the combined unique totals higher still. Collection continues every 15 minutes; final compile 2026-12-23.

## Update 2026-12-14

954 new modalities and 125 new public-web stories added from a 72-hour open-web sweep (2026-12-11 to 2026-12-14), deduplicated against the previous catalog (575 remedies / 118 stories) and against the live site data (731 remedies / 247 stories).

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
