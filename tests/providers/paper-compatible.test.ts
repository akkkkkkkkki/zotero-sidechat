import { describe, it, expect, vi } from "vitest";
import {
  createPaperCompatible,
  type PDFDocumentRequest
} from "../../src/providers/paper-compatible.js";
import { defaultPaperSettings } from "../../src/preferences/paper-settings.js";
import { probePaperAPI, listAPIModels } from "../../src/providers/paper-api-client.js";
import type { ChatRequest } from "../../src/providers/provider-types.js";
const request: ChatRequest = {
  selection: {
    quote: "",
    anchor: null,
    source: { itemKey: null, itemTitle: null, attachmentKey: null, pageLabel: null }
  },
  profile: {
    id: "api",
    displayName: "API",
    kind: "openai-compatible",
    baseUrl: "https://example.test/v1",
    model: "test",
    secret: { kind: "none" },
    sendMode: "remote",
    enabled: true
  },
  messages: [{ role: "user", content: "Explain", images: ["data:image/png;base64,AA=="] }],
  paperOptions: { effort: "default", pdfPath: "/test.pdf" }
};
const reply = (delta: unknown, finish = "stop") =>
  new Response(
    `data: ${JSON.stringify({ choices: [{ delta, finish_reason: finish }] })}\n\ndata: [DONE]\n\n`,
    { headers: { "content-type": "text/event-stream" } }
  );
function fixture() {
  const settings = {
    ...defaultPaperSettings("test"),
    provider: "compatible" as const,
    effort: "default",
    baseUrl: "https://example.test/v1",
    capabilities: {
      text: "yes" as const,
      images: "yes" as const,
      pdf: "yes" as const,
      tools: "yes" as const
    }
  };
  const fetch = vi
    .fn<(url: string, init: RequestInit) => Promise<Response>>()
    .mockImplementation(() => Promise.resolve(reply({ content: "Answer" })));
  const document = vi.fn<PDFDocumentRequest>().mockResolvedValue({
    pages: 2,
    dataUrl: "data:application/pdf;base64,AA==",
    content: [
      { type: "inputText", text: "Page 2" },
      { type: "inputImage", imageUrl: "data:image/jpeg;base64,AA==" }
    ]
  });
  const api = createPaperCompatible({
    fetch,
    settings: () => settings,
    key: () => "test-key",
    document
  });
  const run = async (next = request) => {
    const events = [];
    for await (const event of api.streamChat(next, new AbortController().signal))
      events.push(event);
    return events;
  };
  const body = (index = 0) =>
    JSON.parse(fetch.mock.calls[index]?.[1].body as string) as Record<string, unknown>;
  return { settings, fetch, document, api, run, body };
}
describe("paper API reading modes", () => {
  it("enables automatic pages for the official DeepSeek adapter without a tool probe", async () => {
    const f = fixture();
    f.settings.baseUrl = "https://api.deepseek.com";
    f.settings.model = "deepseek-flash";
    f.settings.capabilities.tools = "unknown" as "yes";
    await f.run();
    expect(f.body().tools).toBeDefined();
    expect(f.body().tool_choice).toBeUndefined();
    f.settings.capabilities.images = "no" as "yes";
    await f.run({ ...request, messages: [{ role: "user", content: "Text question" }] });
    expect(f.body(1).tools).toBeUndefined();
  });
  it("accepts screenshot and initial page images without automatic-page tool support", async () => {
    const f = fixture();
    f.settings.capabilities.tools = "unknown" as "yes";
    await f.run({
      ...request,
      paperOptions: { ...request.paperOptions, effort: "default", initialPages: 1, pageBudget: 4 }
    });
    expect(JSON.stringify(f.body())).toContain("image_url");
    expect(f.body().tools).toBeUndefined();
    expect(f.document).toHaveBeenCalledWith("/test.pdf", "pages", [1], expect.any(AbortSignal));
  });
  it("reports actual reasoning activity once and keeps reasoning out of the answer", async () => {
    const f = fixture();
    f.settings.reading = "text";
    const frames = [
      { delta: { reasoning_content: "private" } },
      { delta: { reasoning_content: "private" } },
      { delta: { content: "Final" }, finish_reason: "stop" }
    ].map((choice) => "data: " + JSON.stringify({ choices: [choice] }) + "\n\n");
    f.fetch.mockResolvedValueOnce(
      new Response(frames.join("") + "data: [DONE]\n\n", {
        headers: { "content-type": "text/event-stream" }
      })
    );
    const events = await f.run();
    expect(events.filter((e) => e.type === "progress" && e.text === "模型正在思考…")).toHaveLength(
      1
    );
    expect(events).toContainEqual({ type: "delta", text: "Final" });
    expect(events).toContainEqual({
      type: "reasoning",
      reasoning: { baseUrl: f.settings.baseUrl, model: "test", content: "privateprivate" }
    });
    expect(JSON.stringify(events.filter((e) => e.type !== "reasoning"))).not.toContain("private");
    expect(await f.run()).not.toContainEqual({ type: "progress", text: "模型正在思考…" });
  });
  it("replays each reasoning field through multiple page-reading rounds", async () => {
    const f = fixture();
    for (const index of [1, 2])
      f.fetch.mockResolvedValueOnce(
        reply(
          {
            reasoning_content: `Thinking ${String(index)}`,
            tool_calls: [
              {
                id: `call-${String(index)}`,
                function: { name: "read_pdf_pages", arguments: '{"pages":[1]}' }
              }
            ]
          },
          "tool_calls"
        )
      );
    f.fetch.mockResolvedValueOnce(reply({ reasoning_content: "Final reasoning", content: "Done" }));
    const events = await f.run();
    const assistants = (f.body(2).messages as Record<string, unknown>[]).filter(
      (m) => m.role === "assistant"
    );
    expect(assistants.map((m) => m.reasoning_content)).toEqual(["Thinking 1", "Thinking 2"]);
    expect(events.filter((e) => e.type === "reasoning").map((e) => e.reasoning.content)).toEqual([
      "Thinking 1",
      "Thinking 2",
      "Final reasoning"
    ]);
  });
  it("retains reasoning from a non-streaming JSON tool response", async () => {
    const f = fixture();
    f.fetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: null,
                reasoning_content: "Read a figure",
                tool_calls: [
                  {
                    id: "json-call",
                    function: { name: "read_pdf_pages", arguments: '{"pages":[2]}' }
                  }
                ]
              },
              finish_reason: "tool_calls"
            }
          ]
        }),
        { headers: { "content-type": "application/json" } }
      )
    );
    await f.run();
    expect(
      (f.body(1).messages as Record<string, unknown>[]).find((m) => m.role === "assistant")
        ?.reasoning_content
    ).toBe("Read a figure");
  });
  it("replays saved reasoning for the same API and model only when tools are enabled", async () => {
    const f = fixture();
    const next: ChatRequest = {
      ...request,
      messages: [
        { role: "user", content: "Previous question" },
        {
          role: "assistant",
          content: "Previous answer",
          reasoning: { baseUrl: f.settings.baseUrl, model: "test", content: "Saved reasoning" }
        },
        { role: "user", content: "Follow up" }
      ]
    };
    await f.run(next);
    expect(JSON.stringify(f.body())).toContain('"reasoning_content":"Saved reasoning"');
    f.settings.reading = "text";
    await f.run(next);
    expect(JSON.stringify(f.body(1))).not.toContain("Saved reasoning");
    f.settings.reading = "auto";
    f.settings.model = "other-model";
    await f.run(next);
    expect(JSON.stringify(f.body(2))).not.toContain("Saved reasoning");
    f.settings.model = "test";
    f.settings.baseUrl = "https://other.test/v1";
    await f.run(next);
    expect(JSON.stringify(f.body(3))).not.toContain("Saved reasoning");
  });
  it("uses an empty legacy reasoning field on DeepSeek without inventing old reasoning", async () => {
    const f = fixture();
    f.settings.baseUrl = "https://api.deepseek.com";
    await f.run({
      ...request,
      messages: [
        { role: "assistant", content: "Answer saved by the old plugin" },
        { role: "user", content: "Follow up" }
      ]
    });
    const prior = (f.body().messages as Record<string, unknown>[]).find(
      (m) => m.role === "assistant"
    );
    expect(prior?.reasoning_content).toBe("");
    expect(prior?.content).toBe("Answer saved by the old plugin");
  });
  it("streams text and ordered images, does not attach PDF in text mode or send default reasoning", async () => {
    const f = fixture();
    f.settings.reading = "text";
    expect(await f.run()).toContainEqual({ type: "delta", text: "Answer" });
    expect(f.document).not.toHaveBeenCalled();
    expect(f.body().tools).toBeUndefined();
    expect(f.body().reasoning_effort).toBeUndefined();
    expect(JSON.stringify(f.body())).toContain("Fig. 1");
    expect(f.fetch.mock.calls[0]?.[0]).toBe("https://example.test/v1/chat/completions");
    expect(f.fetch.mock.calls[0]?.[1].redirect).toBe("error");
  });
  it("uploads a complete PDF only in full mode", async () => {
    const f = fixture();
    f.settings.reading = "full";
    await f.run();
    expect(f.document).toHaveBeenCalledWith("/test.pdf", "file", [], expect.any(AbortSignal));
    expect(JSON.stringify(f.body())).toContain("file_data");
  });
  it("uses model-selected pages, returns tool results before image messages", async () => {
    const f = fixture();
    f.fetch.mockResolvedValueOnce(
      reply(
        {
          tool_calls: [
            {
              index: 0,
              id: "call-a",
              type: "function",
              function: { name: "read_pdf_pages", arguments: '{"pages":[2]}' }
            }
          ]
        },
        "tool_calls"
      )
    );
    await f.run();
    expect(f.document).toHaveBeenCalledWith("/test.pdf", "pages", [2], expect.any(AbortSignal));
    const messages = f.body(1).messages as { role: string }[];
    expect(messages.slice(-3).map((m) => m.role)).toEqual(["assistant", "tool", "user"]);
  });
  it("fails closed on unknown tools and invalid pages", async () => {
    const f = fixture();
    f.fetch.mockResolvedValueOnce(
      reply(
        {
          tool_calls: [
            { id: "x", function: { name: "read_file", arguments: '{"path":"/secret"}' } }
          ]
        },
        "tool_calls"
      )
    );
    await expect(f.run()).rejects.toThrow("不支持的工具");
    expect(f.document).not.toHaveBeenCalled();
  });
  it("uses text fallback without pretending unknown image support and rejects unverified screenshots", async () => {
    const f = fixture();
    f.settings.capabilities.images = "unknown" as "yes";
    await expect(f.run()).rejects.toThrow("尚未确认图片");
    expect(f.fetch).not.toHaveBeenCalled();
    const events = [];
    for await (const e of f.api.streamChat(
      { ...request, messages: [{ role: "user", content: "Why" }] },
      new AbortController().signal
    ))
      events.push(e);
    expect(events.some((e) => e.type === "progress" && e.text.includes("正文"))).toBe(true);
    expect(f.body().tools).toBeUndefined();
  });
  it("blocks rather than silently removing historical screenshots after a model switch", async () => {
    const f = fixture();
    f.settings.capabilities.images = "unknown" as "yes";
    await expect(
      f.run({
        ...request,
        messages: [
          ...request.messages,
          { role: "assistant", content: "Earlier answer" },
          { role: "user", content: "Continue" }
        ]
      })
    ).rejects.toThrow("图片能力");
    expect(f.fetch).not.toHaveBeenCalled();
    expect(request.messages[0]?.images).toHaveLength(1);
  });
  it("reports a provider context limit without exposing provider error text", async () => {
    const f = fixture();
    f.fetch.mockResolvedValueOnce(
      Response.json(
        { error: { code: "context_length_exceeded", message: "PRIVATE" } },
        { status: 400 }
      )
    );
    await expect(f.run()).rejects.toThrow("不会自动删减");
  });
  it("rejects truncated output", async () => {
    const f = fixture();
    f.fetch.mockResolvedValueOnce(
      new Response('data: {"choices":[{"delta":{"content":"Partial"}}]}\n\n')
    );
    await expect(f.run()).rejects.toThrow("提前结束");
  });
});
it("probes actual contents, keeps ambiguous failures unknown, and does not echo provider secrets", async () => {
  const settings = { ...defaultPaperSettings("test"), provider: "compatible" as const };
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
  const json = (message: unknown) => new Response(JSON.stringify({ choices: [{ message }] }));
  fetch
    .mockResolvedValueOnce(json({ content: "123456" }))
    .mockResolvedValueOnce(json({ content: "I ignored the image" }))
    .mockResolvedValueOnce(new Response("secret-key", { status: 429 }));
  expect(
    await probePaperAPI(fetch, settings, "", "image", "pdf", "123456", new AbortController().signal)
  ).toEqual({
    text: "yes",
    images: "unknown",
    pdf: "unknown",
    tools: "unknown",
    inputChecks: {
      text: { outcome: "passed" },
      images: { outcome: "mismatch" },
      pdf: { outcome: "request-failed", status: 429 }
    }
  });
  expect(fetch).toHaveBeenCalledTimes(3);
  for (const [, init] of fetch.mock.calls) {
    const body = typeof init.body === "string" ? init.body : "";
    expect(body).not.toContain("tool_choice");
    expect(body).not.toContain("capability_test");
  }
  fetch.mockResolvedValueOnce(new Response("secret-key", { status: 401 }));
  await expect(listAPIModels(fetch, settings, "key")).rejects.toThrow("HTTP 401");
});

it("enforces a cumulative page budget and finishes with existing material", async () => {
  const f = fixture();
  const call = (id: string, pages: number[]) =>
    reply(
      {
        tool_calls: [
          { id, function: { name: "read_pdf_pages", arguments: JSON.stringify({ pages }) } }
        ]
      },
      "tool_calls"
    );
  f.fetch
    .mockResolvedValueOnce(call("first", [1, 2, 3]))
    .mockResolvedValueOnce(call("second", [4, 5]));
  await f.run({
    ...request,
    paperOptions: { ...request.paperOptions, effort: "default", initialPages: 0, pageBudget: 4 }
  });
  expect(f.document).toHaveBeenCalledTimes(1);
  expect(f.document).toHaveBeenCalledWith("/test.pdf", "pages", [1, 2, 3], expect.any(AbortSignal));
  expect(f.body(2).tools).toBeUndefined();
  expect(JSON.stringify(f.body(2))).toContain("allowance exhausted");
});
it("provides only the requested initial pages even with PDF support and no follow-up allowance", async () => {
  const f = fixture();
  f.document.mockResolvedValue({
    pages: 9,
    content: [{ type: "inputImage", imageUrl: "data:image/png;base64,AA==" }]
  });
  await f.run({
    ...request,
    paperOptions: { ...request.paperOptions, effort: "default", initialPages: 2, pageBudget: 0 }
  });
  expect(f.document.mock.calls.map((c) => [c[1], c[2]])).toEqual([
    ["info", []],
    ["pages", [1, 2]]
  ]);
  expect(f.body().tools).toBeUndefined();
});

it("distinguishes missing authentication from a rejected supplied key without disclosing credentials", async () => {
  const settings = { ...defaultPaperSettings("test"), provider: "compatible" as const };
  const fetch = vi
    .fn<(url: string, init: RequestInit) => Promise<Response>>()
    .mockImplementation(() =>
      Promise.resolve(new Response("echoed-secret-from-gateway", { status: 401 }))
    );
  for (const key of ["", "unsaved-private-key"]) {
    const failure = await listAPIModels(fetch, settings, key).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    if (!(failure instanceof Error)) throw new Error("Expected request failure");
    expect(failure.message).toContain("获取模型列表");
    expect(failure.message).toContain(key ? "已读取 API Key" : "没有携带 API Key");
    expect(failure.message).not.toContain("unsaved-private-key");
    expect(failure.message).not.toContain("echoed-secret-from-gateway");
    expect(new Headers(fetch.mock.calls.at(-1)?.[1].headers).get("Authorization")).toBe(
      key ? `Bearer ${key}` : null
    );
  }
  fetch.mockResolvedValueOnce(new Response("", { status: 402 }));
  await expect(listAPIModels(fetch, settings, "unsaved-private-key")).rejects.toThrow(
    "账户余额不足"
  );
});

it("reads DeepSeek effort metadata without generating a test response", async () => {
  const fetch = vi.fn(() =>
    Promise.resolve(
      Response.json({
        data: [
          {
            id: "deepseek-flash",
            input_modalities: ["text", "image"],
            effort: { supported_levels: ["low", "high", "max"], default_level: "high" }
          },
          { id: "other-model" }
        ]
      })
    )
  );
  const models = await listAPIModels(fetch, defaultPaperSettings("deepseek-flash"), "test-key");
  expect(models[0]).toMatchObject({
    id: "deepseek-flash",
    inputModalities: ["text", "image"],
    vision: true,
    efforts: ["low", "high", "max"],
    defaultEffort: "high"
  });
  expect(models[1]?.efforts).toEqual([]);
  expect(fetch).toHaveBeenCalledTimes(1);
});
