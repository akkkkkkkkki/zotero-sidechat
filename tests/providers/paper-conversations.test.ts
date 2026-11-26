import { createHash } from "node:crypto";
import { it, expect, vi } from "vitest";
import { createPaperConversations } from "../../src/providers/paper-conversations.js";
import {
  probeConversations,
  probePaperConnection
} from "../../src/providers/paper-conversation-probe.js";
import { defaultPaperSettings, type PaperSettings } from "../../src/preferences/paper-settings.js";
import type { PaperAPISession } from "../../src/conversation/paper-api-session.js";
import type { ChatRequest, ChatEvent } from "../../src/providers/provider-types.js";
import type { PDFDocumentRequest } from "../../src/providers/paper-material.js";
import type { ResponseItem } from "../../src/providers/paper-responses-wire.js";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const output = (text: string): ResponseItem[] => [
  {
    id: "msg_a",
    type: "message",
    role: "assistant",
    status: "completed",
    content: [{ type: "output_text", text }]
  }
];
const complete = (text = "Answer", items = output(text)) => ({
  id: "resp_a",
  status: "completed",
  output: items
});
const stream = (text = "Answer", items = output(text)) =>
  new Response(
    `data: ${JSON.stringify({ type: "response.output_text.delta", delta: text })}\n\ndata: ${JSON.stringify({ type: "response.completed", response: complete(text, items) })}\n\n`,
    { headers: { "content-type": "text/event-stream" } }
  );
const settings = (): PaperSettings => ({
  ...defaultPaperSettings("model"),
  provider: "compatible",
  effort: "default",
  baseUrl: "https://example.test/v1",
  apiProtocol: "conversations",
  capabilities: { text: "yes", images: "yes", tools: "yes", pdf: "yes" }
});
const request: ChatRequest = {
  profile: {
    id: "api",
    displayName: "API",
    kind: "openai-compatible",
    baseUrl: "https://example.test/v1",
    model: "model",
    secret: { kind: "none" },
    sendMode: "remote",
    enabled: true
  },
  selection: {
    quote: "",
    anchor: null,
    source: { itemKey: null, itemTitle: null, attachmentKey: null, pageLabel: null }
  },
  messages: [
    { role: "system", content: "UNIQUE_PAPER_TEXT" },
    { role: "user", content: "Question A" }
  ],
  paperOptions: { effort: "default", requestId: "q1", pdfPath: "/paper.pdf" },
  correlationId: "paper-chat:1:PAPER001"
};
function fixture() {
  const config = settings();
  let saved: PaperAPISession | undefined;
  let serial = 0,
    epoch = "a";
  const fetch = vi
    .fn<(url: string, init: RequestInit) => Promise<Response>>()
    .mockImplementation((url) =>
      Promise.resolve(
        url.endsWith("/conversations") ? json({ id: `conv_${String(++serial)}` }) : stream()
      )
    );
  const document = vi.fn<PDFDocumentRequest>().mockResolvedValue({
    pages: 2,
    dataUrl: "data:application/pdf;base64,AA==",
    content: [
      { type: "inputText", text: "Page 2" },
      { type: "inputImage", imageUrl: "data:image/png;base64,AA==" }
    ]
  });
  const store = {
    load: () => saved,
    save: vi.fn((state: PaperAPISession) => {
      saved = JSON.parse(JSON.stringify(state)) as PaperAPISession;
      return Promise.resolve();
    })
  };
  const make = () =>
    createPaperConversations({
      fetch,
      settings: () => config,
      key: () => "fixture-key",
      document,
      hash: (text) => createHash("sha256").update(text).digest("hex"),
      epoch: () => epoch
    });
  const run = async (next = request, signal = new AbortController().signal) => {
    const events: ChatEvent[] = [];
    for await (const event of make().streamChat({ ...next, remoteConversation: store }, signal))
      events.push(event);
    return events;
  };
  const bodies = () =>
    fetch.mock.calls
      .filter(([url]) => url.endsWith("/responses"))
      .map(([, init]) => JSON.parse(init.body as string) as Record<string, unknown>);
  return {
    config,
    fetch,
    document,
    store,
    run,
    bodies,
    getSaved: () => saved,
    setEpoch: (value: string) => {
      epoch = value;
    }
  };
}
const follow: ChatRequest = {
  ...request,
  messages: [
    ...request.messages,
    { role: "assistant", content: "Answer" },
    { role: "user", content: "Question B" }
  ],
  paperOptions: { ...request.paperOptions, effort: "default", requestId: "q2" }
};
it("loads text once and persists the conversation across adapter restarts; retries do not duplicate completed turns", async () => {
  const f = fixture();
  expect(await f.run()).toContainEqual({ type: "delta", text: "Answer" });
  const first = f.getSaved()?.id;
  await f.run(follow);
  expect(f.bodies()[0]?.conversation).toBe(first);
  expect(f.bodies()[1]?.conversation).toBe(first);
  expect(JSON.stringify(f.bodies()[0]?.input)).toContain("UNIQUE_PAPER_TEXT");
  expect(JSON.stringify(f.bodies()[1]?.input)).not.toContain("UNIQUE_PAPER_TEXT");
  expect(JSON.stringify(f.bodies()[1]?.input)).not.toContain("Question A");
  expect(JSON.stringify(f.bodies()[1]?.input)).toContain("Question B");
  expect(f.bodies()[0]?.reasoning).toBeUndefined();
  expect(f.getSaved()?.pending).toBe(false);
  const count = f.fetch.mock.calls.length;
  await f.run(follow);
  expect(f.fetch).toHaveBeenCalledTimes(count);
});
it("sends full PDF and ordered images only on the first turn, using Responses part names", async () => {
  const f = fixture();
  f.config.reading = "full";
  const first = {
    ...request,
    messages: [
      ...request.messages.slice(0, 1),
      {
        role: "user" as const,
        content: "Question A",
        images: ["data:image/png;base64,AA==", "data:image/png;base64,BB=="]
      }
    ]
  };
  await f.run(first);
  await f.run({
    ...follow,
    messages: [
      ...first.messages,
      { role: "assistant", content: "Answer" },
      { role: "user", content: "Question B" }
    ]
  });
  const wire = JSON.stringify(f.bodies()[0]?.input);
  expect(wire).toContain('"type":"input_file"');
  expect(wire).toContain('"type":"input_image"');
  expect(wire).toContain("Fig. 2");
  expect(f.document).toHaveBeenCalledOnce();
  expect(JSON.stringify(f.bodies()[1]?.input)).not.toContain("base64");
});
it("adds tool results to the same conversation without replaying output and reasoning items", async () => {
  const f = fixture();
  f.fetch.mockResolvedValueOnce(json({ id: "conv_tool" })).mockResolvedValueOnce(
    stream("", [
      { type: "reasoning", id: "rs_1" },
      {
        type: "function_call",
        call_id: "call_1",
        name: "read_pdf_pages",
        arguments: '{"pages":[2]}'
      }
    ])
  );
  await f.run();
  const second = f.bodies()[1];
  expect(second?.conversation).toBe("conv_tool");
  expect(JSON.stringify(second?.input)).toContain("function_call_output");
  expect(JSON.stringify(second?.input)).toContain("input_image");
  expect(JSON.stringify(second?.input)).not.toContain("rs_1");
  expect(f.document).toHaveBeenCalledWith("/paper.pdf", "pages", [2], expect.any(AbortSignal));
});
it("rebuilds after uncertain delivery, regeneration, changed mode or changed connection", async () => {
  const f = fixture();
  f.fetch
    .mockResolvedValueOnce(json({ id: "conv_failed" }))
    .mockResolvedValueOnce(
      new Response('data: {"type":"response.output_text.delta","delta":"Partial"}\n\n')
    );
  await expect(f.run()).rejects.toThrow("提前结束");
  expect(f.getSaved()?.pending).toBe(true);
  await f.run();
  const retryID = f.getSaved()?.id;
  expect(retryID).not.toBe("conv_failed");
  expect(JSON.stringify(f.bodies()[1]?.input)).toContain("UNIQUE_PAPER_TEXT");
  await f.run({
    ...request,
    paperOptions: { effort: "default", requestId: "regen", replacesRequestId: "q1" }
  });
  expect(f.getSaved()?.id).not.toBe(retryID);
  const regenID = f.getSaved()?.id;
  f.config.reading = "text";
  await f.run(follow);
  expect(f.getSaved()?.id).not.toBe(regenID);
  const modeID = f.getSaved()?.id;
  f.setEpoch("b");
  await f.run(follow);
  expect(f.getSaved()?.id).not.toBe(modeID);
});
it("never sends a question if persisting the pending binding fails", async () => {
  const f = fixture();
  f.store.save.mockRejectedValueOnce(new Error("disk full"));
  await expect(f.run()).rejects.toThrow("disk full");
  expect(f.bodies()).toHaveLength(0);
});
it("rejects invented tools without reading any file and leaves uncertain state for a clean retry", async () => {
  const f = fixture();
  f.fetch.mockResolvedValueOnce(json({ id: "conv_tool" })).mockResolvedValueOnce(
    stream("", [
      {
        type: "function_call",
        call_id: "call_1",
        name: "read_file",
        arguments: '{"path":"/private"}'
      }
    ])
  );
  await expect(f.run()).rejects.toThrow("无效的读页工具");
  expect(f.document).not.toHaveBeenCalled();
  expect(f.getSaved()?.pending).toBe(true);
});
it("updates prompt instructions on a resumed conversation and streams JSON responses too", async () => {
  const f = fixture();
  await f.run();
  f.config.prompt = "New instruction";
  f.fetch.mockResolvedValueOnce(json(complete("Next")));
  expect(await f.run(follow)).toContainEqual({ type: "delta", text: "Next" });
  expect(f.bodies()[1]?.instructions).toContain("New instruction");
  expect(f.bodies()[1]?.conversation).toBe(f.bodies()[0]?.conversation);
});
it("proves recall on two requests and cleans up the synthetic conversation", async () => {
  let token = "";
  const fetch = vi
    .fn<(url: string, init: RequestInit) => Promise<Response>>()
    .mockImplementation((url, init) => {
      if (init.method === "DELETE") return Promise.resolve(json({ deleted: true }));
      if (url.endsWith("/conversations")) return Promise.resolve(json({ id: "conv_probe" }));
      const body = JSON.parse(init.body as string) as {
        input: { content: string }[];
        conversation: string;
      };
      expect(body.conversation).toBe("conv_probe");
      const text = body.input[0]?.content ?? "";
      if (text.includes("Remember")) {
        token = /paper-[a-z0-9]+/u.exec(text)?.[0] ?? "";
        return Promise.resolve(json(complete("OK")));
      }
      expect(text).not.toContain(token);
      return Promise.resolve(json(complete(token)));
    });
  expect(await probeConversations(fetch, settings(), "", new AbortController().signal)).toBe("yes");
  expect(fetch.mock.calls.at(-1)?.[1].method).toBe("DELETE");
});
it("does not mistake authorization, model failure or ignored conversation IDs for unsupported endpoints", async () => {
  for (const status of [401, 429, 500]) {
    const fetch = vi.fn().mockResolvedValue(json({}, status));
    await expect(
      probeConversations(fetch, settings(), "", new AbortController().signal)
    ).rejects.toThrow(`HTTP ${String(status)}`);
  }
  const missing = vi.fn().mockResolvedValue(json({}, 404));
  expect(await probeConversations(missing, settings(), "", new AbortController().signal)).toBe(
    "no"
  );
  const ignored = vi
    .fn()
    .mockResolvedValueOnce(json({ id: "conv_ignored" }))
    .mockResolvedValueOnce(json(complete("OK")))
    .mockResolvedValueOnce(json(complete("No memory")))
    .mockResolvedValue(json({ deleted: true }));
  expect(await probeConversations(ignored, settings(), "", new AbortController().signal)).toBe(
    "unknown"
  );
});
it("uses legacy capability probes only for the explicitly selected compatibility protocol", async () => {
  const fetch = vi
    .fn<(url: string, init: RequestInit) => Promise<Response>>()
    .mockImplementation(() =>
      Promise.resolve(json({ choices: [{ message: { content: "123456" } }] }))
    );
  const result = await probePaperConnection(
    fetch,
    { ...settings(), apiProtocol: "chat-completions" },
    "",
    "image",
    "pdf",
    "123456",
    new AbortController().signal
  );
  expect(result.text).toBe("yes");
  expect(fetch.mock.calls.every(([url]) => url.endsWith("/chat/completions"))).toBe(true);
});

it("changes the per-question allowance without recreating or re-uploading the initial PDF", async () => {
  const f = fixture();
  await f.run({
    ...request,
    paperOptions: { ...request.paperOptions, effort: "default", initialPages: -1, pageBudget: 0 }
  });
  const id = f.getSaved()?.id;
  await f.run({
    ...follow,
    paperOptions: { ...follow.paperOptions, effort: "default", initialPages: -1, pageBudget: 4 }
  });
  expect(f.getSaved()?.id).toBe(id);
  expect(f.document).toHaveBeenCalledOnce();
  expect(f.bodies()[0]?.tools).toBeUndefined();
  expect(f.bodies()[1]?.tools).toBeDefined();
  expect(JSON.stringify(f.bodies()[1]?.input)).not.toContain("file_data");
});
it("caps cumulative reads across parallel tool calls without dropping the conversation", async () => {
  const f = fixture();
  f.fetch.mockResolvedValueOnce(json({ id: "conv_budget" })).mockResolvedValueOnce(
    stream("", [
      {
        type: "function_call",
        call_id: "call_a",
        name: "read_pdf_pages",
        arguments: '{"pages":[1,2,3]}'
      },
      {
        type: "function_call",
        call_id: "call_b",
        name: "read_pdf_pages",
        arguments: '{"pages":[4,5]}'
      }
    ])
  );
  const result = await f.run({
    ...request,
    paperOptions: { ...request.paperOptions, effort: "default", initialPages: 0, pageBudget: 4 }
  });
  expect(result).toContainEqual({ type: "message_end" });
  expect(f.document).toHaveBeenCalledOnce();
  expect(f.bodies()[1]?.tools).toBeUndefined();
  expect(JSON.stringify(f.bodies()[1]?.input)).toContain("allowance exhausted");
});
