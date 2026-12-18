import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Api, Model } from "@earendil-works/pi-ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QoderCredentials } from "../auth/oauth.js";
import * as OAuth from "../auth/oauth.js";
import { parseQoderCatalog } from "../catalog.js";
import * as CosyVersion from "../cosy-version.js";
import { clearQoderEndpointsCache, getCachedChatBaseUrl } from "../endpoints.js";
import { QoderCNPlugin, QoderPlugin } from "../magpie/index.js";
import { messagesResponse } from "../magpie/messages.js";
import { streamQoder } from "../protocol/stream.js";

const auth = {
  type: "oauth" as const,
  access: "access-SENSITIVE",
  refresh: "refresh-SENSITIVE|account-A|machine",
  expires: Date.now() + 3600_000,
  userID: "account-A",
  email: "a@example.com",
  name: "A",
  machineID: "machine",
};
const second = {
  ...auth,
  access: "second-access",
  refresh: "second-refresh|account-B|machine",
  userID: "account-B",
  email: "b@example.com",
};
const client = { auth: { set: vi.fn().mockResolvedValue(undefined) } };
const tools = [{ name: "read", input_schema: { type: "object" as const } }];
const auto = {
  key: "auto-key",
  display_name: "Auto",
  enable: true,
  is_reasoning: true,
  thinking_config: { disabled: {}, enabled: { efforts: { low: {}, high: {} } } },
};
const catalog = { chat: [auto] };
const messageBody = { model: "Auto", messages: [{ role: "user" as const, content: "hello" }] };
function request(body: object = {}, signal?: AbortSignal) {
  return new Request("https://qoder.invalid/v1/messages", {
    method: "POST",
    body: JSON.stringify({ ...messageBody, ...body }),
    signal,
  });
}
function envelope(body: unknown, status = 200) {
  return `data: ${JSON.stringify({ statusCodeValue: status, body: typeof body === "string" ? body : JSON.stringify(body) })}\n\n`;
}
function chunk(delta: object, finish?: string) {
  return envelope({ choices: [{ delta, finish_reason: finish }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
}
const done = "data: [DONE]\n\n";
function decode(init: RequestInit) {
  const custom = "_doRTgHZBKcGVjlvpC,@aFSx#DPuNJme&i*MzLOEn)sUrthbf%Y^w.(kIQyXqWA!";
  const standard = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const translated = [...Buffer.from(init.body as Uint8Array).toString()]
    .map((c) => (c === "$" ? "=" : standard[custom.indexOf(c)] || c))
    .join("");
  const third = Math.floor(translated.length / 3);
  return JSON.parse(
    Buffer.from(
      translated.slice(-third) + translated.slice(third, -third) + translated.slice(0, third),
      "base64",
    ).toString(),
  );
}
function mockChat(reply: () => Response, catalogs: (uid: string) => Response = () => Response.json(catalog)) {
  const payloads: ReturnType<typeof decode>[] = [];
  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).includes("/model/list")) return catalogs(new Headers(init?.headers).get("Cosy-User") ?? "");
    if (String(url).includes("agent_chat_generation")) {
      payloads.push(decode(init as RequestInit));
      return reply();
    }
    throw new Error("Unexpected offline URL");
  });
  vi.stubGlobal("fetch", fetchMock);
  return { payloads, fetchMock };
}
function sse(text: string) {
  return text
    .split("\n\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line.split("\ndata: ")[1]));
}
function reconstructed(events: ReturnType<typeof sse>) {
  const blocks = new Map<number, { type: string; text: string }>();
  for (const event of events) {
    if (event.type === "content_block_start") blocks.set(event.index, { type: event.content_block.type, text: "" });
    if (event.type === "content_block_delta") {
      const block = blocks.get(event.index);
      expect(block).toBeDefined();
      expect(event.delta.type).toBe(
        block?.type === "thinking" ? "thinking_delta" : block?.type === "text" ? "text_delta" : "input_json_delta",
      );
      if (block) block.text += event.delta.text ?? event.delta.thinking ?? event.delta.partial_json;
    }
  }
  return [...blocks.values()];
}

beforeEach(() => {
  OAuth.clearQoderAuthMemCache();
  vi.spyOn(CosyVersion, "refreshGatewayCosyVersion").mockResolvedValue(undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  client.auth.set.mockClear();
});

describe("magpie enterprise catalog", () => {
  const personal = { ...auto, display_name: "DeepSeek-Flash", source: "system" };
  const enterprise = { ...personal, key: "mode-example", source: "organization", server_scene: "byok_enterprise" };
  it("selects the organization key only on the enterprise-only account, including a cold start", async () => {
    const { payloads, fetchMock } = mockChat(
      () => new Response(chunk({ content: "ok" }, "stop") + done),
      (uid) => Response.json({ chat: uid === auth.userID ? [] : [personal], byok_enterprise: [enterprise] }),
    );
    const plugin = await QoderPlugin({ client });
    for (const account of [auth, second, auth]) {
      const loader = await plugin.auth.loader(async () => account);
      const response = await loader.fetch(request({ model: personal.display_name, stream: true }));
      expect(response.status).toBe(200);
      expect(await response.text()).toContain("message_stop");
    }
    expect(payloads.map((p) => p.model_config.key)).toEqual([enterprise.key, personal.key, enterprise.key]);
    expect(payloads[0].model_config.source).toBe("organization");
    const posts = fetchMock.mock.calls.filter(([url]) => String(url).includes("agent_chat_generation"));
    expect(posts.map(([, init]) => new Headers(init?.headers).get("X-Model-Source"))).toEqual([
      "organization",
      "system",
      "organization",
    ]);
    expect(Object.keys(await plugin.provider.models({ models: {} }, { auth }))).toEqual([personal.display_name]);
  });
  it("returns an actionable 400 without a chat attempt when neither section has models", async () => {
    const { fetchMock } = mockChat(
      () => new Response(),
      () => Response.json({ chat: [], byok_enterprise: [], byok_teams: [enterprise] }),
    );
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => auth);
    const response = await loader.fetch(request());
    expect(response.status).toBe(400);
    expect(await response.text()).toContain("No usable Qoder models");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});

describe("magpie account identity regressions", () => {
  it("keeps concurrent refreshes scoped to their own account", async () => {
    const plugin = await QoderPlugin({ client });
    const renew = vi.fn(async (_url, init) => {
      const id = JSON.parse(init.body).refresh_token;
      return Response.json({ token: `access-${id}`, refresh_token: `new-${id}`, expires_in: 3600 });
    });
    vi.stubGlobal("fetch", renew);
    const [a, b] = await Promise.all([
      plugin.auth.refresh({ ...auth, refresh: "a" }),
      plugin.auth.refresh({ ...second, refresh: "b" }),
    ]);
    expect([a.access, b.access]).toEqual(["access-a", "access-b"]);
    expect(renew).toHaveBeenCalledTimes(2);
  });
  it.each([QoderPlugin, QoderCNPlugin])(
    "keeps two PAT accounts distinct when profiles have no email",
    async (factory) => {
      let current = "";
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url, init) => {
          if (String(url).includes("exchange")) {
            current = JSON.parse(init.body).personal_token;
            return Response.json({
              token: `job-${current}`,
              refresh_token: `job-refresh-${current}`,
              expires_in: 3600_000,
            });
          }
          return Response.json({ id: current === "pt-first" ? "uid-first" : "uid-second" });
        }),
      );
      const plugin = await factory({ client });
      const method = plugin.auth.methods.at(-1);
      if (!method) throw new Error("Missing PAT method");
      const a = await method.authorize({ pat: "pt-first" });
      const b = await method.authorize({ pat: "pt-second" });
      expect(a).toMatchObject({
        type: "success",
        uid: "uid-first",
        accountId: "uid-first",
        email: "",
        access: "job-pt-first",
      });
      expect(b).toMatchObject({
        type: "success",
        uid: "uid-second",
        accountId: "uid-second",
        email: "",
        access: "job-pt-second",
      });
      expect(a).not.toMatchObject({ refresh: (b as { refresh: string }).refresh });
    },
  );
  it("does not invent an identity when both profile ID and email are unavailable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) =>
        String(url).includes("exchange")
          ? Response.json({ token: "job", expires_in: 3600_000 })
          : new Response("unavailable", { status: 503 }),
      ),
    );
    const method = (await QoderPlugin({ client })).auth.methods.at(-1);
    expect(await method?.authorize({ pat: "pt-unknown" })).toMatchObject({ type: "success", email: "", accountId: "" });
  });
  it("normalizes refreshed identity and does not update the Pi model cache", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ token: "new-access", expires_in: 3600 }));
    vi.stubGlobal("fetch", fetchMock);
    const plugin = await QoderPlugin({ client });
    expect(await plugin.auth.refresh({ ...auth, email: "user@qoder.com" })).toMatchObject({
      uid: auth.userID,
      accountId: auth.userID,
      email: "",
      access: "new-access",
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(existsSync(join(process.env.HOME as string, ".pi/agent/qoder-models-cache.json"))).toBe(false);
  });
});

describe("magpie stable SSE blocks and stop reasons", () => {
  it("preserves mixed text/thinking from one upstream chunk", async () => {
    mockChat(() => new Response(chunk({ content: "pre<thinking>think</thinking>post" }, "stop") + done));
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => auth);
    const response = await loader.fetch(request({ stream: true, thinking: { type: "enabled", budget_tokens: 2048 } }));
    expect(reconstructed(sse(await response.text()))).toEqual([
      { type: "text", text: "pre" },
      { type: "thinking", text: "think" },
      { type: "text", text: "post" },
    ]);
  });
  it("preserves block identity even when all pi-ai events are queued before consumption", async () => {
    mockChat(() => new Response(chunk({ content: "pre<thinking>think</thinking>post" }, "stop") + done));
    const parsed = parseQoderCatalog(catalog, "global");
    const model = parsed.models[0] as unknown as Model<Api>;
    const events = streamQoder(
      model,
      { messages: [{ role: "user", content: "hello", timestamp: 0 }] },
      { apiKey: auth.access, reasoning: "low" },
      auth as QoderCredentials,
      { modelConfig: parsed.configs.Auto, stableEvents: true, structuredErrors: true },
    );
    await events.result();
    const response = await messagesResponse(events, { ...messageBody, stream: true }, new AbortController());
    expect(reconstructed(sse(await response.text()))).toEqual([
      { type: "text", text: "pre" },
      { type: "thinking", text: "think" },
      { type: "text", text: "post" },
    ]);
  });
  it.each([false, true])("keeps max_tokens when a complete tool call ends at length (stream=%s)", async (stream) => {
    mockChat(
      () =>
        new Response(
          chunk({ tool_calls: [{ id: "c", function: { name: "read", arguments: "{}" } }] }, "length") + done,
        ),
    );
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => auth);
    const response = await loader.fetch(request({ stream }));
    if (!stream)
      expect(await response.json()).toMatchObject({
        stop_reason: "max_tokens",
        content: [{ type: "tool_use", id: "c" }],
      });
    else
      expect(sse(await response.text()).find((e) => e.type === "message_delta")).toMatchObject({
        delta: { stop_reason: "max_tokens" },
      });
  });
});

describe("magpie HTTP and SSE error classification", () => {
  it.each([false, true].flatMap((stream) => [400, 401, 403, 429, 503].map((status) => ({ stream, status }))))(
    "preserves initial HTTP $status (stream=$stream) without server body",
    async ({ stream, status }) => {
      const sensitive = `arbitrary-server-body ${auth.access} ${auth.refresh} pt-SENSITIVE`;
      mockChat(() => new Response(sensitive, { status }));
      const loader = await (await QoderPlugin({ client })).auth.loader(async () => auth);
      const response = await loader.fetch(request({ stream }));
      expect(response.status).toBe(status);
      expect(response.headers.get("content-type")).toContain("application/json");
      const body = await response.json();
      expect(body.error.type).toBe(
        (
          {
            400: "invalid_request_error",
            401: "authentication_error",
            403: "permission_error",
            429: "rate_limit_error",
            503: "api_error",
          } as Record<number, string>
        )[status],
      );
      expect(JSON.stringify(body)).not.toMatch(/arbitrary-server-body|SENSITIVE|message_start/);
    },
  );
  it.each(["access-SENSITIVE", "jrt-CURRENT", "pt-CURRENT"])(
    "redacts the current credential fragment %s even in a local validation error",
    async (secret) => {
      mockChat(() => new Response(chunk({ content: "unused" }, "stop") + done));
      const loader = await (await QoderPlugin({ client })).auth.loader(async () => ({
        ...auth,
        refresh: "pat|pt-CURRENT|jrt-CURRENT|account-A|machine",
      }));
      const response = await loader.fetch(request({ messages: [{ role: "user", content: [{ type: secret }] }] }));
      expect(response.status).toBe(400);
      const text = await response.text();
      expect(text).not.toContain(secret);
      expect(text).toContain("[redacted]");
    },
  );
  it("preserves a pre-content envelope failure as HTTP 401", async () => {
    mockChat(() => new Response(envelope(`server body ${auth.access}`, 401)));
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => auth);
    const response = await loader.fetch(request({ stream: true }));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { type: "authentication_error" } });
  });
  it.each([401, 429, 400, 503])("classifies a midstream %s as SSE error without a success terminal", async (status) => {
    mockChat(
      () =>
        new Response(
          chunk({ content: "first" }) + envelope(`arbitrary-server-body ${auth.access} ${auth.refresh}`, status),
        ),
    );
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => auth);
    const response = await loader.fetch(request({ stream: true }));
    expect(response.status).toBe(200);
    const text = await response.text();
    const events = sse(text);
    expect(events.find((e) => e.type === "error")?.error.type).toBe(
      (
        {
          400: "invalid_request_error",
          401: "authentication_error",
          429: "rate_limit_error",
          503: "api_error",
        } as Record<number, string>
      )[status],
    );
    expect(events.some((e) => e.type === "message_stop")).toBe(false);
    expect(text).not.toMatch(/arbitrary-server-body|SENSITIVE/);
  });
  it("classifies malformed upstream JSON as 502, while malformed client JSON is 400", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{not-json")));
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => auth);
    expect((await loader.fetch(request())).status).toBe(502);
    const invalid = new Request("https://qoder.invalid/v1/messages", { method: "POST", body: "{not-json" });
    const response = await loader.fetch(invalid);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { type: "invalid_request_error" } });
  });
  it("preserves an identity endpoint 401 without exposing its body", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(`server-body ${auth.access}`, { status: 401 })));
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => ({ ...auth, userID: undefined }));
    const response = await loader.fetch(request());
    expect(response.status).toBe(401);
    expect(await response.text()).not.toMatch(/server-body|SENSITIVE/);
  });
  it("returns an authentication error for expired credentials, rather than HTTP 400", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(`server-body ${auth.access} ${auth.refresh}`, { status: 401 })),
    );
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => ({ ...auth, expires: 0 }));
    const response = await loader.fetch(request());
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { type: "authentication_error" } });
  });
  it("classifies an unknown credential preparation failure as 502 and hides its message", async () => {
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => {
      throw new Error(`server-body ${auth.access}`);
    });
    const response = await loader.fetch(request());
    expect(response.status).toBe(502);
    expect(await response.text()).not.toMatch(/server-body|SENSITIVE/);
  });
  it("reports request cancellation after content as an SSE cancellation error", async () => {
    const abort = new AbortController();
    mockChat(
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(chunk({ content: "first" })));
              abort.signal.addEventListener(
                "abort",
                () => controller.error(new DOMException("Aborted", "AbortError")),
                { once: true },
              );
            },
          }),
        ),
    );
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => auth);
    const response = await loader.fetch(request({ stream: true }, abort.signal));
    abort.abort();
    const events = sse(await response.text());
    expect(events.find((e) => e.type === "error")?.error).toMatchObject({
      type: "api_error",
      message: "Qoder request cancelled",
    });
    expect(events.some((e) => e.type === "message_stop")).toBe(false);
  });
});

describe("magpie account model catalogs and upstream payload", () => {
  it("keeps account A's Lite config after listing account B's Second; failures do not borrow A's catalog", async () => {
    let failSecond = false;
    const { payloads } = mockChat(
      () => new Response(chunk({ content: "ok" }, "stop") + done),
      (uid) =>
        uid === auth.userID
          ? Response.json({
              chat: [
                {
                  ...auto,
                  key: "A-key",
                  display_name: "Lite",
                  context_config: {
                    small: { token_count: 200000, is_default: true },
                    large: { token_count: 1000000, is_default: false },
                  },
                },
              ],
            })
          : failSecond
            ? new Response("refused", { status: 503 })
            : Response.json({ chat: [{ ...auto, key: "B-key", display_name: "Second" }] }),
    );
    const plugin = await QoderPlugin({ client });
    expect(Object.keys(await plugin.provider.models({ models: {} }, { auth }))).toEqual(["Lite"]);
    expect(Object.keys(await plugin.provider.models({ models: {} }, { auth: second }))).toEqual(["Second"]);
    const loaderA = await plugin.auth.loader(async () => auth);
    const responseA = await loaderA.fetch(request({ model: "Lite", stream: false }));
    expect(responseA.status).toBe(200);
    expect(payloads[0].model_config.key).toBe("A-key");
    expect(payloads[0].model_config.context_config).toMatchObject({
      small: { is_default: false },
      large: { is_default: true },
    });
    expect(payloads[0].chat_context.extra.modelConfig.key).toBe("A-key");
    failSecond = true;
    const unknownAccount = { ...second, userID: "account-C", refresh: "third-refresh" };
    await expect(plugin.provider.models({ models: {} }, { auth: unknownAccount })).rejects.toMatchObject({
      status: 503,
    });
    const failed = await (await plugin.auth.loader(async () => unknownAccount)).fetch(
      request({ model: "Lite", stream: false }),
    );
    expect(failed.status).toBe(503);
    expect(payloads).toHaveLength(1);
    expect(existsSync(join(process.env.HOME as string, ".pi/agent/qoder-models-cache.json"))).toBe(false);
  });
  it("uses matching configs for equal model names, exposes supported variants, and maps budget to effort", async () => {
    const { payloads } = mockChat(
      () => new Response(chunk({ content: "ok" }, "stop") + done),
      (uid) =>
        Response.json({
          chat: [
            {
              ...auto,
              key: uid === auth.userID ? "low-key" : "high-key",
              thinking_config: { disabled: {}, enabled: { efforts: uid === auth.userID ? { low: {} } : { high: {} } } },
            },
          ],
        }),
    );
    const plugin = await QoderPlugin({ client });
    const aModels = await plugin.provider.models({ models: {} }, { auth });
    const bModels = await plugin.provider.models({ models: {} }, { auth: second });
    expect(Object.keys(aModels.Auto.variants)).toEqual(["none", "low"]);
    expect(Object.keys(bModels.Auto.variants)).toEqual(["none", "high"]);
    const loaderA = await plugin.auth.loader(async () => auth);
    const loaderB = await plugin.auth.loader(async () => second);
    expect(
      (await loaderA.fetch(request({ stream: false, thinking: { type: "enabled", budget_tokens: 2048 } }))).status,
    ).toBe(200);
    expect(
      (await loaderB.fetch(request({ stream: false, thinking: { type: "enabled", budget_tokens: 16000 } }))).status,
    ).toBe(200);
    expect(payloads.map((p) => [p.model_config.key, p.parameters.reasoning_effort])).toEqual([
      ["low-key", "low"],
      ["high-key", "high"],
    ]);
  });
  it("sends no tools for tool_choice none and retains tool error markers in the Qoder payload", async () => {
    const { payloads } = mockChat(() => new Response(chunk({ content: "ok" }, "stop") + done));
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => auth);
    const response = await loader.fetch(
      request({
        stream: false,
        tools,
        tool_choice: { type: "none" },
        messages: [
          { role: "assistant", content: [{ type: "tool_use", id: "call", name: "read", input: {} }] },
          {
            role: "user",
            content: [{ type: "tool_result", tool_use_id: "call", content: "Permission denied", is_error: true }],
          },
        ],
      }),
    );
    expect(response.status).toBe(200);
    expect(payloads[0].tools).toEqual([]);
    expect(payloads[0].messages.find((m: { role: string }) => m.role === "tool")).toMatchObject({
      tool_call_id: "call",
      content: "[Tool error]\nPermission denied",
    });
  });
});

describe("magpie credential cancellation and usage deadline", () => {
  it("aborts identity preparation when the client cancels", async () => {
    const abort = new AbortController();
    let identitySignal: AbortSignal | undefined;
    let started!: () => void;
    const reached = new Promise<void>((resolve) => {
      started = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, init) => {
        identitySignal = init.signal;
        started();
        return new Promise<Response>((_resolve, reject) =>
          identitySignal?.addEventListener("abort", () => reject(identitySignal?.reason), { once: true }),
        );
      }),
    );
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => ({ ...auth, userID: undefined }));
    const result = loader.fetch(request({}, abort.signal));
    await reached;
    abort.abort();
    expect((await result).status).toBe(499);
    expect(identitySignal?.aborted).toBe(true);
    expect(client.auth.set).not.toHaveBeenCalled();
  });
  it("cancels one caller while another completes the shared renewal", async () => {
    const abort = new AbortController();
    let refreshSignal: AbortSignal | undefined;
    let finish!: (value: Response) => void;
    let started!: () => void;
    const reached = new Promise<void>((resolve) => {
      started = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, init) => {
        refreshSignal = init.signal;
        started();
        return new Promise<Response>((resolve) => {
          finish = resolve;
        });
      }),
    );
    const plugin = await QoderPlugin({ client });
    const loader = await plugin.auth.loader(async () => ({ ...auth, expires: 0 }));
    const result = loader.fetch(request({}, abort.signal));
    await reached;
    const shared = plugin.auth.refresh(auth);
    abort.abort();
    expect((await result).status).toBe(499);
    expect(refreshSignal?.aborted).toBe(false);
    finish(Response.json({ token: "renewed", refresh_token: "next", expires_in: 3600 }));
    expect((await shared).access).toBe("renewed");
    expect(client.auth.set).not.toHaveBeenCalled();
  });
  it("applies the usage deadline before credential preparation starts", async () => {
    vi.useFakeTimers();
    const deadline = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      setTimeout(() => deadline.abort(new DOMException("Timed out", "TimeoutError")), ms);
      return deadline.signal;
    });
    let identitySignal: AbortSignal | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, init) => {
        identitySignal = init.signal;
        return new Promise<Response>((_resolve, reject) =>
          identitySignal?.addEventListener("abort", () => reject(identitySignal?.reason), { once: true }),
        );
      }),
    );
    const plugin = await QoderPlugin({ client });
    const result = expect(plugin.auth.usage(async () => ({ ...auth, userID: undefined }))).rejects.toMatchObject({
      status: 504,
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await result;
    expect(identitySignal?.aborted).toBe(true);
  });
});

describe("magpie daily limit routing", () => {
  const limit = { code: "110", message: "Billing daily count exceeded" };
  const endpointCredentials = (account: typeof auth) => ({ userID: account.userID, authToken: account.access });
  beforeEach(() => clearQoderEndpointsCache());
  afterEach(() => clearQoderEndpointsCache());

  it.each(["http", "sse"])("rotates %s 110 before structured error handling", async (transport) => {
    const routes: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes("/model/list")) return Response.json(catalog);
        if (url.includes("region/endpoints"))
          return Response.json({ dataNodeMap: { remote_agent: ["https://recovered.example/"] } });
        routes.push(url);
        if (!url.startsWith("https://recovered.example/"))
          return transport === "http" ? Response.json(limit, { status: 403 }) : new Response(envelope(limit, 403));
        return new Response(chunk({ content: "recovered" }, "stop") + done);
      }),
    );
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => auth);
    const response = await loader.fetch(request({ stream: false }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ content: [{ type: "text", text: "recovered" }] });
    expect(routes).toHaveLength(2);
    expect(getCachedChatBaseUrl("global", endpointCredentials(auth))).toBe("https://recovered.example/");
  });

  it.each([false, true].flatMap((stream) => ["http", "sse"].map((transport) => ({ stream, transport }))))(
    "maps exhausted $transport 110 to HTTP 403 (stream=$stream)",
    async ({ stream, transport }) => {
      const routes: string[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string | URL | Request) => {
          const url = String(input);
          if (url.includes("/model/list")) return Response.json(catalog);
          if (url.includes("region/endpoints"))
            return Response.json({ dataNodeMap: { remote_agent: ["https://exhausted.example/"] } });
          routes.push(url);
          return transport === "http" ? Response.json(limit, { status: 403 }) : new Response(envelope(limit, 403));
        }),
      );
      const loader = await (await QoderPlugin({ client })).auth.loader(async () => auth);
      const response = await loader.fetch(request({ stream }));
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        type: "error",
        error: { type: "permission_error", message: "Qoder permission denied" },
      });
      expect(routes).toHaveLength(2);
      expect(getCachedChatBaseUrl("global", endpointCredentials(auth))).toBeUndefined();
    },
  );

  it("keeps concurrent accounts' routes, catalogs and successful nodes separate and bypasses auth.json", async () => {
    // A matching token in Pi's auth file must never override explicit Magpie identity.
    writeFileSync(
      join(process.env.HOME as string, ".pi/agent/auth.json"),
      JSON.stringify({ qoder: { ...auth, userID: "wrong-pi-account" } }),
    );
    OAuth.clearQoderAuthMemCache();
    const resolveIdentity = vi.spyOn(OAuth, "resolveQoderIdentity");
    let reachedA!: () => void;
    let releaseA!: () => void;
    const waitingA = new Promise<void>((resolve) => {
      reachedA = resolve;
    });
    const pausedA = new Promise<void>((resolve) => {
      releaseA = resolve;
    });
    const routes: { uid: string; url: string; key: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        const uid = new Headers(init?.headers).get("Cosy-User") as string;
        expect([auth.userID, second.userID]).toContain(uid);
        if (url.includes("/model/list")) return Response.json({ chat: [{ ...auto, key: uid }] });
        if (url.includes("region/endpoints"))
          return Response.json({ dataNodeMap: { remote_agent: [`https://${uid.toLowerCase()}.example/`] } });
        routes.push({ uid, url, key: decode(init as RequestInit).model_config.key });
        if (url.startsWith("https://api3.qoder.sh/")) return new Response(envelope(limit, 403));
        expect(url).toContain(`${uid.toLowerCase()}.example/`);
        if (uid === auth.userID) {
          reachedA();
          await pausedA;
        }
        return new Response(chunk({ content: uid }, "stop") + done);
      }),
    );
    const plugin = await QoderPlugin({ client });
    const loaderA = await plugin.auth.loader(async () => auth);
    const loaderB = await plugin.auth.loader(async () => second);
    const responseA = loaderA.fetch(request({ stream: false }));
    try {
      await waitingA;
      const responseB = await loaderB.fetch(request({ stream: false }));
      expect(responseB.status).toBe(200);
      expect(await responseB.json()).toMatchObject({ content: [{ text: second.userID }] });
    } finally {
      releaseA();
    }
    const completedA = await responseA;
    expect(completedA.status).toBe(200);
    expect(await completedA.json()).toMatchObject({ content: [{ text: auth.userID }] });
    expect(routes).toHaveLength(4);
    expect(routes.every(({ uid, key }) => uid === key)).toBe(true);
    for (const account of [auth, second])
      expect(getCachedChatBaseUrl("global", endpointCredentials(account))).toBe(
        `https://${account.userID.toLowerCase()}.example/`,
      );
    expect(resolveIdentity).not.toHaveBeenCalled();
  });

  it("passes caller cancellation into discovery and stops rotation", async () => {
    const controller = new AbortController();
    const chats: string[] = [];
    let discoverySignal: AbortSignal | null | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/model/list")) return Response.json(catalog);
        if (url.includes("region/endpoints")) {
          discoverySignal = init?.signal;
          controller.abort();
          return new Promise<Response>(() => {});
        }
        chats.push(url);
        return new Response(envelope(limit, 403));
      }),
    );
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => auth);
    const response = await loader.fetch(request({ stream: false }, controller.signal));
    expect(response.status).toBe(499);
    expect(discoverySignal?.aborted).toBe(true);
    expect(chats).toHaveLength(1);
    expect(getCachedChatBaseUrl("global", endpointCredentials(auth))).toBeUndefined();
  });

  it("does not rotate or retry 110 after output through the Magpie entry", async () => {
    const { fetchMock } = mockChat(() => new Response(chunk({ content: "visible" }) + envelope(limit, 403)));
    const loader = await (await QoderPlugin({ client })).auth.loader(async () => auth);
    const response = await loader.fetch(request({ stream: true }));
    expect(response.status).toBe(200);
    const events = sse(await response.text());
    expect(JSON.stringify(events)).toContain("visible");
    expect(events.at(-1)).toMatchObject({ type: "error", error: { type: "permission_error" } });
    expect(events.some((event) => event.type === "message_stop")).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2); // catalog and one chat; no discovery
  });
});
