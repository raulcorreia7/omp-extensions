# local-inference (OpenCode)

Registers the llama-swap front door as the OpenCode provider `local-inference`. The model list is
read from the server on every start: every model and alias it publishes, with its context window,
output limit, reasoning levels, and input modalities taken from `meta.llamaswap`. Adding a model on
the server side is enough; there is nothing to configure per model here.

This mirrors the omp extension of the same name in `extensions/local-inference`, so both harnesses
see the same catalog from the same server list.

## Choosing the server

`~/.config/opencode/local-inference.yml` lists candidate servers in order. When it is absent,
`~/.omp/agent/local-inference.yml` is read instead, so one file can serve both harnesses. At startup
every candidate is probed at once (3 s at most) and the first, in list order, that answers
`GET /v1/models` is used. One file therefore works on every machine and network: the server's own
host answers on loopback, and other machines fall through to the next entry. With no file, loopback
is the only candidate.

```yaml
servers:
  - http://127.0.0.1:9000                 # llama-swap on this machine
  - url: https://models.example.com       # anywhere else
    apiKeyEnv: AI_API_KEY                 # variable holding the Bearer key
defaultContext: 32768                     # optional: keeps entries without metadata.context
```

An entry is a server root (completed to `/v1`) or an explicit `/v1` path. `apiKeyEnv` defaults to
`LLAMA_SWAP_API_KEY` when that is set, else `AI_API_KEY`. When no candidate answers, the first is
kept and the last fetched catalog, kept in plugin storage, stays in use.

## Environment overrides

| Variable | Effect |
| --- | --- |
| `LLAMA_SWAP_BASE_URL` | use this one server; the file's list and probing are skipped |
| `LLAMA_SWAP_API_KEY` | the default key variable for entries without `apiKeyEnv` |
| `LLAMA_SWAP_DEFAULT_CONTEXT` | overrides `defaultContext` |
| `LLAMA_SWAP_CONFIG` | read another file instead of the default path |

## Using it

Remove any hand-written `local-inference` models from `opencode.json` and load the plugin:

```jsonc
{
  "plugins": ["./local-inference"]
}
```

If a `local-inference` provider is already configured, the plugin keeps its settings and replaces
only the model list.

## Metadata keys

Per model in the llama-swap config: `context`, `output`, `efforts`, `effort`, `input`,
`reasoningEffortMap`. Each effort becomes a reasoning variant; an id ending in `-instant` offers no
reasoning level. Entries without a context window are skipped and named in the log unless
`defaultContext` is set.

## Freshness

The catalog is fetched when the plugin loads. After changing the llama-swap registry, reload the
plugin (`/reload` in OpenCode, or save `opencode.json`) to fetch it again. When the server cannot be
reached, the last successful catalog from plugin storage stays in use.
