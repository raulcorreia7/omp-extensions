/**
 * local-inference: registers the llama-swap front door as an OpenCode provider, with the model
 * catalog read from the server itself.
 *
 * llama-swap publishes every model and alias at GET /v1/models. Where an entry carries
 * `meta.llamaswap` (context window, output limit, reasoning levels, thinking format, modalities),
 * it becomes an OpenCode model with matching limits and reasoning variants, so adding or retuning
 * a model is a server-side edit and never an OpenCode edit.
 *
 * Which server: `~/.config/opencode/local-inference.yml` (or the omp file
 * `~/.omp/agent/local-inference.yml` when the former is absent) lists candidate servers in order.
 * At startup all are probed at once and the first, in list order, that answers is registered. The
 * catalog is fetched on every start; the last successful catalog is kept in plugin storage and
 * reused when no server answers. Environment overrides: LLAMA_SWAP_BASE_URL (one server, no
 * probing), LLAMA_SWAP_API_KEY, LLAMA_SWAP_DEFAULT_CONTEXT, LLAMA_SWAP_CONFIG (file path).
 *
 * @author raulcorreia7 <19838093+raulcorreia7@users.noreply.github.com>
 * @version 0.1.0
 * Part of the omp-extensions repo; installed into ~/.config/opencode/local-inference/index.js by
 * ./install.sh and loaded from `plugins` in ~/.config/opencode/opencode.json.
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Model, Plugin, Provider } from "@opencode/plugin";

/** The OpenCode server runs on Bun; this is the one Bun API used here. */
declare const Bun: { YAML: { parse(text: string): unknown } };

const PROVIDER = "local-inference";
const LOOPBACK_URL = "http://127.0.0.1:9000";
const OPENCODE_CONFIG = join(homedir(), ".config", "opencode", "local-inference.yml");
const OMP_CONFIG = join(homedir(), ".omp", "agent", "local-inference.yml");
const CACHE_KEY = "catalog";
const FETCH_TIMEOUT_MS = 15_000;
/** All candidates are probed at once, so this bounds how long a start can wait. */
const PROBE_TIMEOUT_MS = 3_000;
const LOG_TAG = "[local-inference]";

/** One entry of llama-swap's GET /v1/models. */
interface PublishedModel {
   id?: unknown;
   name?: unknown;
   created?: unknown;
   meta?: { llamaswap?: RegistryMetadata } | undefined;
   metadata?: RegistryMetadata | undefined;
}

/** metadata of a registry entry, echoed by llama-swap for aliases too. */
interface RegistryMetadata {
   context?: unknown;
   output?: unknown;
   efforts?: unknown;
   effort?: unknown;
   input?: unknown;
   reasoningEffortMap?: unknown;
}

/** One candidate: its API URL and the environment variable that holds its Bearer key. */
interface Server {
   baseUrl: string;
   apiKeyEnv: string;
}

/** A server root or an explicit path; a root is completed to `/v1`. */
function apiUrl(value: string, source: string): string {
   try {
      const url = new URL(value.trim());
      url.pathname = url.pathname.replace(/\/+$/, "") || "/v1";
      return url.origin + url.pathname;
   } catch {
      throw new Error(`${LOG_TAG}: ${source} is not a URL: ${value}`);
   }
}

/** A `servers` entry: a URL, or `{ url, apiKeyEnv }`. The key defaults to LLAMA_SWAP_API_KEY, then AI_API_KEY. */
function toServer(entry: unknown, source: string): Server {
   const fallbackKey = process.env["LLAMA_SWAP_API_KEY"] ? "LLAMA_SWAP_API_KEY" : "AI_API_KEY";
   if (typeof entry === "string") return { baseUrl: apiUrl(entry, source), apiKeyEnv: fallbackKey };
   if (
      typeof entry === "object" &&
      entry !== null &&
      "url" in entry &&
      typeof entry.url === "string"
   ) {
      const keyEnv =
         "apiKeyEnv" in entry && typeof entry.apiKeyEnv === "string" ? entry.apiKeyEnv : undefined;
      return { baseUrl: apiUrl(entry.url, source), apiKeyEnv: keyEnv ?? fallbackKey };
   }
   throw new Error(`${LOG_TAG}: ${source} must be a URL or { url, apiKeyEnv }`);
}

/** The config file as a mapping; an absent file is empty, a malformed one throws. */
function readConfig(path: string): Record<string, unknown> {
   let text: string;
   try {
      text = readFileSync(path, "utf8");
   } catch {
      return {};
   }
   const parsed: unknown = Bun.YAML.parse(text);
   if (parsed === null || parsed === undefined) return {};
   if (typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`${LOG_TAG}: ${path} must be a mapping`);
   }
   return parsed as Record<string, unknown>;
}

/** LLAMA_SWAP_CONFIG, else the OpenCode file, else the shared omp file when it exists. */
function configPath(): string {
   const explicit = process.env["LLAMA_SWAP_CONFIG"]?.trim();
   if (explicit) return explicit;
   if (existsSync(OPENCODE_CONFIG)) return OPENCODE_CONFIG;
   if (existsSync(OMP_CONFIG)) return OMP_CONFIG;
   return OPENCODE_CONFIG;
}

/** Candidates, strongest first: LLAMA_SWAP_BASE_URL, else the file's `servers`, else loopback. */
function settings(): { servers: Server[]; defaultContext: number | undefined } {
   const path = configPath();
   const config = readConfig(path);
   const defaultContext =
      positiveInt(Number(process.env["LLAMA_SWAP_DEFAULT_CONTEXT"])) ??
      positiveInt(config["defaultContext"]);

   const pinned = process.env["LLAMA_SWAP_BASE_URL"]?.trim();
   if (pinned) return { servers: [toServer(pinned, "LLAMA_SWAP_BASE_URL")], defaultContext };

   const listed = config["servers"] ?? [];
   if (!Array.isArray(listed)) throw new Error(`${LOG_TAG}: ${path}: servers must be a list`);
   const servers = listed.map((entry, index) => toServer(entry, `${path}: servers[${index}]`));
   return {
      servers: servers.length > 0 ? servers : [toServer(LOOPBACK_URL, "loopback")],
      defaultContext,
   };
}

function requestHeaders(apiKey: string | undefined): Record<string, string> {
   return { Accept: "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) };
}

async function answers(server: Server): Promise<boolean> {
   try {
      const response = await fetch(`${server.baseUrl}/models`, {
         headers: requestHeaders(process.env[server.apiKeyEnv]),
         signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      await response.body?.cancel();
      return response.ok;
   } catch {
      return false;
   }
}

/** The first candidate in list order that answers; when none does, the first, so the cache is used. */
async function chooseServer(servers: Server[]): Promise<Server> {
   const first = servers[0];
   if (!first) throw new Error(`${LOG_TAG}: no server configured`);
   if (servers.length === 1) return first;
   const results = await Promise.all(servers.map(answers));
   const chosen = servers[results.indexOf(true)];
   if (chosen) return chosen;
   console.warn(
      `${LOG_TAG} no server answered (${servers.map((s) => s.baseUrl).join(", ")}); using ${first.baseUrl}`,
   );
   return first;
}

function isStringArray(value: unknown): value is string[] {
   return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function positiveInt(value: unknown): number | undefined {
   return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

function modalities(value: unknown): string[] {
   const allowed = isStringArray(value)
      ? value.filter((item) => item === "text" || item === "image")
      : [];
   return allowed.length > 0 ? allowed : ["text"];
}

/** Level name to the effort the engine expects; an absent or malformed map is the identity. */
function effortMap(value: unknown): Record<string, string> {
   if (typeof value !== "object" || value === null) return {};
   const entries: [string, string][] = [];
   for (const [level, target] of Object.entries(value)) {
      if (typeof target === "string") entries.push([level, target]);
   }
   return Object.fromEntries(entries);
}

/** Reasoning variants for the published levels, keyed by the level the picker shows. */
function variants(efforts: string[], map: Record<string, string>): Model.Info["variants"] {
   return efforts.map((level) => ({
      id: Model.VariantID.make(level),
      settings: { reasoningEffort: map[level] ?? level },
   }));
}

/** OpenCode model from one published entry, or undefined when it cannot be described safely. */
function toModel(
   entry: PublishedModel,
   defaultContext: number | undefined,
): Model.Info | undefined {
   const id = typeof entry.id === "string" ? entry.id : undefined;
   const meta = entry.meta?.llamaswap ?? entry.metadata;
   if (!id) return undefined;
   const context = positiveInt(meta?.context) ?? defaultContext;
   if (!context) return undefined;

   const efforts = isStringArray(meta?.efforts) ? meta.efforts : [];
   // -instant is the registry's thinking-off alias: llama-swap turns thinking off for it, so
   // OpenCode must not offer or send a level.
   const reasoning = efforts.length > 0 && !id.endsWith("-instant");
   const map = effortMap(meta?.reasoningEffortMap);
   const preferred = typeof meta?.effort === "string" ? meta.effort : undefined;
   const selected = preferred && efforts.includes(preferred) ? preferred : efforts.at(-1);

   const model = {
      ...Model.Info.default(Provider.ID.make(PROVIDER), Model.ID.make(id)),
      name: typeof entry.name === "string" && entry.name ? entry.name : id,
      capabilities: {
         ...Model.Capabilities.default(),
         input: modalities(meta?.input),
         output: ["text"],
      },
      limit: { context, output: positiveInt(meta?.output) ?? context },
      cost: [],
      time: { released: positiveInt(entry.created) ?? 0 },
   };

   if (!reasoning || !selected) return model;
   return {
      ...model,
      settings: { reasoningEffort: map[selected] ?? selected },
      variants: variants(efforts, map),
      compatibility: { reasoningField: "reasoning_content" },
   };
}

async function fetchModels(
   server: Server,
   defaultContext: number | undefined,
): Promise<Model.Info[]> {
   const response = await fetch(`${server.baseUrl}/models`, {
      headers: requestHeaders(process.env[server.apiKeyEnv]),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
   });
   if (!response.ok) throw new Error(`GET ${server.baseUrl}/models answered ${response.status}`);
   const body = (await response.json()) as { data?: unknown };
   if (!Array.isArray(body.data))
      throw new Error(`GET ${server.baseUrl}/models returned no data array`);

   const models: Model.Info[] = [];
   for (const entry of body.data as PublishedModel[]) {
      const model = toModel(entry, defaultContext);
      if (model) models.push(model);
      else {
         console.warn(
            `${LOG_TAG} skipped ${String(entry.id)}: no metadata.context (set defaultContext to keep such models)`,
         );
      }
   }
   return models;
}

/** Last successful catalog, kept so a startup with the server down still has the models. */
async function cachedModels(storage: {
   get(key: string): Promise<unknown>;
}): Promise<Model.Info[]> {
   const value = await storage.get(CACHE_KEY);
   if (!Array.isArray(value)) return [];
   return value.filter(
      (item): item is Model.Info =>
         typeof item === "object" && item !== null && "id" in item && "providerID" in item,
   );
}

export default Plugin.define({
   id: "local-inference",
   async setup(ctx) {
      const { servers, defaultContext } = settings();
      const server = await chooseServer(servers);
      const providerID = Provider.ID.make(PROVIDER);
      const apiKey = process.env[server.apiKeyEnv];

      let models: Model.Info[];
      try {
         models = await fetchModels(server, defaultContext);
         if (models.length > 0) {
            await ctx.storage.set(CACHE_KEY, JSON.parse(JSON.stringify(models)));
         }
      } catch (error) {
         console.warn(
            `${LOG_TAG} fetching ${server.baseUrl} failed (${String(error)}); using cache`,
         );
         models = await cachedModels(ctx.storage);
      }
      if (models.length === 0) {
         console.warn(
            `${LOG_TAG} ${server.baseUrl} listed no usable models; leaving the catalog as is`,
         );
         return;
      }

      const catalog = models;
      await ctx.provider.transform((editor) => {
         const settings = { baseURL: server.baseUrl, ...(apiKey ? { apiKey } : {}) };
         if (editor.get(providerID)) {
            editor.models.set(providerID, catalog);
            editor.update(providerID, (provider) => {
               provider.settings = { ...provider.settings, ...settings };
            });
            return;
         }
         editor.add({
            info: {
               ...Provider.Info.empty(providerID),
               name: "Local inference",
               activation: "enabled",
               package: "@opencode/ai/providers/openai-compatible",
               settings,
            },
            models: catalog,
         });
      });
   },
});
