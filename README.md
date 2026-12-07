# Vitruvian Stories MCP

Free, read-only [Model Context Protocol](https://modelcontextprotocol.io/) server for [Health Stories](https://healthstories-59u.pages.dev/). AI agents can look up, search, and compare 366 open-web health modalities (572 verified primary sources) and search three paraphrased demo stories.

**Not medical advice.** This is a neutral open-web reference plus paraphrased demo stories only. It is not a diagnosis or a treatment. Review primary sources and consult a qualified clinician. Emergencies: 911 or 988.

This repository is the public Cloudflare Worker source for the Health Stories tools. It is not the local Vitruvian app, and it does not include personal health records.

## Endpoint

[https://vitruvian-stories-mcp.ksystemnotifications.workers.dev/mcp](https://vitruvian-stories-mcp.ksystemnotifications.workers.dev/mcp)

- Transport: Streamable HTTP
- Authentication: none
- Cost: free

## Tools

| Tool | What it does |
| --- | --- |
| `health_modality_lookup` | Look up one of 366 open-web health modalities by name or alias, with safety caveats and primary sources. |
| `health_modality_search` | Search the catalog by category or topic keyword. |
| `health_modality_compare` | Compare 2 to 4 modalities on summaries, caveats, and verified primary sources. |
| `vitruvian_story_search` | Search the three paraphrased Seed 2022 · Demo stories (format examples only, not live patient records). |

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
- Glama listing: [Vitruvian Stories on Glama](https://glama.ai/mcp/connectors/dev.workers.ksystemnotifications.vitruvian-stories-mcp/vitruvian-stories)

## Run your own copy (optional)

The live endpoint above is the supported server. To deploy your own copy on Cloudflare's free plan, clone this repository and run `npx wrangler deploy`.

The four tools work with no extra setup. Optionally bind a KV namespace as `WAITLIST` (for the email waitlist and bot-hit counters) and set the secrets `BOT_LOG_KEY` and `BOTHITS_TOKEN` if you want the operator-only `/_log` and `/_bothits` routes.

## License

MIT
