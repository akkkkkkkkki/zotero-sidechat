/* @vitest-environment jsdom */
import { expect, it, vi } from "vitest";
import { createPaperSettings } from "../../src/platform/paper-settings.js";
import type { PaperSettingsUI } from "../../src/ui/paper-settings.js";
import type { ChatRequest } from "../../src/providers/provider-types.js";
import { defaultPaperSettings } from "../../src/preferences/paper-settings.js";
let actions: PaperSettingsUI;
vi.mock("../../src/ui/paper-settings.js", () => ({
  paperSettingsView: (_doc: Document, api: PaperSettingsUI) => {
    actions = api;
    return { root: document.createElement("div"), dispose: () => undefined };
  }
}));
it("keeps Codex sessions stable until a provider switch, then rebuilds context from local history", async () => {
  const prefs = new Map<string, string>();
  const requests: ChatRequest[] = [];
  const findLogins = vi.fn(() => [{ username: "test", password: "saved-test-key" }]);
  type Deps = Parameters<typeof createPaperSettings>[0];
  const profile: ChatRequest["profile"] = {
    id: "legacy",
    displayName: "Codex",
    kind: "local-agent-bridge",
    baseUrl: "http://localhost:11400/codex",
    model: "test-model",
    secret: { kind: "none" },
    sendMode: "local",
    enabled: true
  };
  const deps: Deps = {
    zotero: {
      Prefs: {
        get: (key: string) => prefs.get(key),
        set: (key: string, value: string) => {
          prefs.set(key, value);
        }
      },
      getMainWindow: () => ({ document, Services: { logins: { findLogins } } })
    } as unknown as Deps["zotero"],
    ui: {
      addMenuItem: () => () => undefined,
      openDialog: () => ({ close: () => undefined })
    } as unknown as Deps["ui"],
    fetch: vi.fn(),
    codex: {
      id: "codex",
      displayName: "Codex",
      async *streamChat(request) {
        requests.push(request);
        await Promise.resolve();
        yield { type: "message_end" };
      }
    },
    legacyProfile: () => profile,
    bridge: () => "http://localhost:11400",
    auth: () => undefined,
    changed: vi.fn()
  };
  const settings = createPaperSettings(deps);
  settings.open();
  const request: ChatRequest = {
    profile,
    correlationId: "paper-chat-1",
    selection: {
      quote: "",
      anchor: null,
      source: { itemKey: null, itemTitle: null, attachmentKey: null, pageLabel: null }
    },
    messages: [{ role: "user", content: "New question after API discussion" }]
  };
  const send = async () => {
    for await (const event of settings.provider.streamChat(request, new AbortController().signal)) {
      expect(event.type).toBe("message_end");
    }
  };
  await send();
  const original = requests.at(-1)?.correlationId;
  await actions.save({ ...settings.load(), reading: "text" }, "");
  await send();
  expect(requests.at(-1)?.correlationId).toBe(original);
  await actions.save({ ...settings.load(), provider: "compatible" }, "");
  await actions.save({ ...settings.load(), provider: "codex" }, "");
  await send();
  const rebuilt = requests.at(-1)?.correlationId;
  expect(rebuilt).not.toBe(original);
  expect(requests.at(-1)?.messages).toEqual(request.messages);
  await send();
  expect(requests.at(-1)?.correlationId).toBe(rebuilt);
  expect(settings.load().reading).toBe("text");
  vi.mocked(deps.fetch).mockImplementation(() =>
    Promise.resolve(new Response(JSON.stringify({ data: [] })))
  );
  await actions.models({ ...settings.load(), provider: "compatible" }, "unsaved-test-key");
  const modelRequest = vi.mocked(deps.fetch).mock.calls.at(-1);
  expect(modelRequest?.[0]).toContain("/models");
  expect(new Headers(modelRequest?.[1].headers).get("Authorization")).toBe(
    "Bearer unsaved-test-key"
  );
  expect(findLogins).not.toHaveBeenCalled();
  await actions.models({ ...settings.load(), provider: "compatible" }, "");
  expect(findLogins).toHaveBeenCalledWith(
    "chrome://zotero-ai-explain",
    null,
    `Paper Chat API: ${settings.load().baseUrl}`
  );
  expect(
    new Headers(vi.mocked(deps.fetch).mock.calls.at(-1)?.[1].headers).get("Authorization")
  ).toBe("Bearer saved-test-key");
  await actions.save(
    {
      ...settings.load(),
      provider: "compatible",
      apiProtocol: "chat-completions",
      capabilities: { text: "yes", images: "yes", pdf: "yes", tools: "yes" }
    },
    ""
  );
  const differentModel = async () => {
    for await (const event of settings.provider.streamChat(
      {
        ...request,
        profile: { ...request.profile, model: "other-model" },
        paperOptions: { effort: "default" },
        messages: [{ role: "user", content: "look", images: ["data:image/png;base64,AA=="] }]
      },
      new AbortController().signal
    )) {
      void event;
    }
  };
  await expect(differentModel()).rejects.toThrow("当前模型尚未确认图片能力");
  await actions.save(
    {
      ...settings.load(),
      model: "other-model",
      capabilities: { text: "yes", images: "no", pdf: "no", tools: "unknown" },
      inputChecks: undefined
    },
    ""
  );
  settings.open("test-model");
  expect(actions.load().capabilities.images).toBe("yes");
  expect(settings.load().model).toBe("other-model");
  expect(settings.resolve("test-model").capabilities.images).toBe("yes");
  expect(settings.resolve("other-model").capabilities.images).toBe("no");
  settings.clearCapabilities();
  expect(settings.load().capabilities).toEqual({
    text: "unknown",
    images: "unknown",
    pdf: "unknown",
    tools: "unknown"
  });
  expect(settings.load().capabilityCheck).toBe("not-run");
  settings.open("other-model");
  expect(actions.load().model).toBe("other-model");
  expect(actions.load().capabilities.images).toBe("unknown");
  expect(settings.resolve("test-model").capabilities.images).toBe("yes");
  settings.shutdown();
});

it("only falls back for a missing conversation endpoint, caches detection, and stops on auth errors", async () => {
  type Deps = Parameters<typeof createPaperSettings>[0];
  const pref = "extensions.zotero-ai-explain.paper-settings";
  const config = {
    ...defaultPaperSettings("model"),
    provider: "compatible",
    effort: "default",
    reading: "text"
  };
  const prefs = new Map([[pref, JSON.stringify(config)]]);
  let status = 404;
  const fetch = vi.fn<Deps["fetch"]>((url) =>
    Promise.resolve(
      url.endsWith("/models")
        ? Response.json({
            data: [
              {
                id: "chat-selected-model",
                effort: { supported_levels: ["medium"], default_level: "medium" }
              }
            ]
          })
        : url.endsWith("/conversations")
          ? new Response("{}", { status })
          : new Response(
              JSON.stringify({
                choices: [{ message: { content: "Answer" }, finish_reason: "stop" }]
              }),
              {
                headers: { "content-type": "application/json" }
              }
            )
    )
  );
  const settings = createPaperSettings({
    zotero: {
      Prefs: {
        get: (key: string) => prefs.get(key),
        set: (key: string, value: string) => prefs.set(key, value)
      },
      getMainWindow: () => ({ document, Services: { logins: { findLogins: () => [] } } })
    } as unknown as Deps["zotero"],
    ui: {
      addMenuItem: () => () => undefined,
      openDialog: () => ({ close: () => undefined })
    } as unknown as Deps["ui"],
    fetch,
    codex: { id: "codex", displayName: "Codex", streamChat: vi.fn() },
    legacyProfile: () => ({ model: "model" }) as ChatRequest["profile"],
    bridge: () => "http://localhost:11400",
    auth: () => undefined,
    changed: vi.fn()
  });
  const request: ChatRequest = {
    profile: { ...settings.profile(), model: "chat-selected-model" },
    paperOptions: { effort: "medium" },
    selection: {
      quote: "",
      anchor: null,
      source: { itemKey: null, itemTitle: null, attachmentKey: null, pageLabel: null }
    },
    messages: [{ role: "user", content: "A question" }]
  };
  const send = async () => {
    let answer = "";
    for await (const event of settings.provider.streamChat(request, new AbortController().signal))
      if (event.type === "delta") answer += event.text;
    return answer;
  };
  expect(await send()).toBe("Answer");
  expect(settings.load().conversationSupport).toBe("no");
  const body = JSON.parse(fetch.mock.calls.at(-1)?.[1].body as string) as Record<string, unknown>;
  expect(body.model).toBe("chat-selected-model");
  expect(body.reasoning_effort).toBe("medium");
  expect(settings.load().model).toBe("model");
  expect(settings.load().effort).toBe("default");
  expect(await send()).toBe("Answer");
  expect(fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
    "/v1/models",
    "/v1/conversations",
    "/v1/chat/completions",
    "/v1/chat/completions"
  ]);
  status = 401;
  prefs.set(pref, JSON.stringify(config));
  fetch.mockClear();
  await expect(send()).rejects.toThrow("401");
  expect(settings.load().conversationSupport).toBe("unknown");
  expect(fetch).toHaveBeenCalledTimes(1);
  settings.open();
  expect(actions.compatibilityIssue).toBe(false);
  status = 200;
  await expect(send()).rejects.toThrow("尝试其他兼容方式");
  settings.open();
  expect(actions.compatibilityIssue).toBe(true);
  settings.shutdown();
});
