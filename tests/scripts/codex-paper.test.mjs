import { Buffer } from "node:buffer";
import { describe, it, expect, vi, afterEach } from "vitest";
import { mkdtemp, rm, mkdir, writeFile, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createPaperCodexBackend } from "../../scripts/llm-proxy/backends/codex-paper.mjs";

const roots = [];
const followHistory = (messages, content = "Follow up") => [
  ...messages,
  { role: "assistant", content: "Visual answer" },
  { role: "user", content }
];
it("loads saved screenshots only when rebuilding, including more than one HTTP request could hold", async () => {
  const f = await fixture();
  f.args.conversationId += ":connection:test-epoch";
  const root = await mkdtemp(join(tmpdir(), "paper-history-"));
  roots.push(root);
  const directory = join(root, "ai-explain", "chats");
  await mkdir(directory, { recursive: true });
  const historyPath = join(directory, "1-PAPER001.json");
  const bytes = Buffer.alloc(1_048_576);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(bytes);
  const image = `data:image/png;base64,${bytes.toString("base64")}`;
  const record = {
    schemaVersion: 1,
    paper: { libraryID: 1, itemKey: "PAPER001" },
    chats: [
      {
        id: "chat-a",
        messages: [
          ...Array.from({ length: 9 }, (_, i) => ({
            id: `old-${i}`,
            role: "user",
            images: [{ dataUrl: image }]
          })),
          { id: "user-1", role: "user", images: [{ dataUrl: image }] }
        ]
      }
    ]
  };
  await writeFile(historyPath, JSON.stringify(record));
  await f.backend.runTurn({ ...f.args, historyPath, images: [image] });
  expect(
    f.requests
      .filter((r) => r.method === "turn/start")
      .at(-1)
      .params.input.filter((i) => i.type === "image")
  ).toHaveLength(10);
  await rm(historyPath);
  await f.backend.runTurn({
    ...f.args,
    historyPath,
    requestId: "user-2",
    messages: followHistory(f.args.messages)
  });
  expect(
    f.requests
      .filter((r) => r.method === "turn/start")
      .at(-1)
      .params.input.filter((i) => i.type === "image")
  ).toHaveLength(0);
  await writeFile(historyPath, JSON.stringify(record));
  f.pdf.fingerprint = "updated-pdf";
  await f.backend.runTurn({ ...f.args, historyPath });
  expect(
    f.requests
      .filter((r) => r.method === "turn/start")
      .at(-1)
      .params.input.filter((i) => i.type === "image")
  ).toHaveLength(9);
});
it("does not generate a replacement answer if saved screenshot history cannot be recovered", async () => {
  const f = await fixture();
  await expect(f.backend.runTurn({ ...f.args, historyPath: "/etc/passwd" })).rejects.toThrow(
    "只能读取"
  );
  expect(f.requests.some((r) => r.method === "turn/start")).toBe(false);
});
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
async function fixture(pages = 3) {
  const sessionsRoot = await mkdtemp(join(tmpdir(), "paper-session-test-"));
  roots.push(sessionsRoot);
  const requests = [],
    events = [],
    toolResults = [],
    threads = new Map();
  let notify,
    handler,
    failure = false,
    toolRequest = null;
  const pdf = {
    pages,
    fingerprint: "test-pdf-v1",
    image: vi.fn(async (page) => join(tmpdir(), `page-${page}.jpg`)),
    toolPages: vi.fn(async () => [{ type: "inputImage", imageUrl: "data:image/jpeg;base64,AA==" }]),
    dispose: vi.fn(async () => {})
  };
  const client = {
    directory: join(tmpdir(), "test"),
    instructions: "中文回答",
    dispose: vi.fn(async () => {}),
    request: vi.fn(async (method, params) => {
      requests.push({ method, params });
      if (method === "model/list")
        return {
          data: ["gpt-5.5", "another-model"].map((model) => ({
            model,
            displayName: model,
            hidden: model === "gpt-5.5",
            inputModalities: ["text", "image"],
            defaultReasoningEffort: "medium",
            supportedReasoningEfforts: [{ reasoningEffort: "medium" }, { reasoningEffort: "high" }]
          })),
          nextCursor: null
        };
      if (method === "thread/start") {
        const id = `thread-${threads.size}`;
        threads.set(id, []);
        return { thread: { id } };
      }
      if (method === "thread/resume") {
        if (!threads.has(params.threadId)) throw new Error("missing thread");
        return { thread: { id: params.threadId, turns: [...threads.get(params.threadId)] } };
      }
      if (method === "thread/rollback") {
        threads.get(params.threadId).splice(-params.numTurns);
        return {};
      }
      if (method === "turn/start") {
        threads.get(params.threadId).push({ id: `t-${requests.length}` });
        if (failure) throw new Error("interrupted");
        if (toolRequest) {
          for (const toolArgs of Array.isArray(toolRequest) ? toolRequest : [toolRequest]) {
            const result = await handler({
              method: "item/tool/call",
              params: { tool: "read_pdf_pages", arguments: toolArgs }
            });
            toolResults.push(result);
          }
        }
        notify({
          method: "item/started",
          params: { item: { id: "a", type: "agentMessage", phase: "final_answer" } }
        });
        notify({
          method: "item/agentMessage/delta",
          params: { itemId: "a", delta: "Visual answer" }
        });
        notify({ method: "turn/completed", params: { turn: { status: "completed" } } });
        return { turn: { id: "t" } };
      }
    })
  };
  const connect = async (_command, _signal, n, r, options) => {
    notify = n;
    handler = r;
    expect(options.directory.startsWith(sessionsRoot)).toBe(true);
    return client;
  };
  const create = () => createPaperCodexBackend({ connect, openPdf: async () => pdf, sessionsRoot });
  const backend = create();
  const args = {
    model: "gpt-5.5",
    effort: "high",
    paperPdf: join(tmpdir(), "paper.pdf"),
    conversationId: "paper-chat:1-PAPER001:chat-a",
    requestId: "user-1",
    messages: [
      { role: "system", content: "UNIQUE_PAPER_TEXT" },
      { role: "user", content: "Explain Figure 2" }
    ],
    onEvent: (e) => events.push(e)
  };
  return {
    backend,
    sessionsRoot,
    create,
    pdf,
    client,
    requests,
    events,
    toolResults,
    args,
    threads,
    fail: () => {
      failure = true;
    },
    recover: () => {
      failure = false;
    },
    useTool: (args) => {
      toolRequest = args;
    }
  };
}
const turns = (f) => f.requests.filter((r) => r.method === "turn/start").map((r) => r.params);
describe("persistent paper conversations", () => {
  it("loads paper text once; resumes with only the new question and quotes, including after restart", async () => {
    const f = await fixture();
    await f.backend.runTurn(f.args);
    const follow = {
      ...f.args,
      requestId: "user-2",
      model: "another-model",
      effort: "medium",
      messages: [
        ...f.args.messages,
        { role: "assistant", content: "Visual answer" },
        { role: "user", content: "[p.2] QUOTED_PASSAGE Follow-up?" }
      ]
    };
    await f.create().runTurn(follow);
    const [first, second] = turns(f);
    expect(first.input.some((i) => i.type !== "text")).toBe(false);
    expect(first.input.at(-1).text).toContain("UNIQUE_PAPER_TEXT");
    expect(second.threadId).toBe(first.threadId);
    expect(second.input).toEqual([{ type: "text", text: "[p.2] QUOTED_PASSAGE Follow-up?" }]);
    expect(second.model).toBe("another-model");
    expect(second.effort).toBe("medium");
    expect(f.requests.filter((r) => r.method === "thread/start")).toHaveLength(1);
    expect(f.requests.find((r) => r.method === "thread/start").params.ephemeral).toBe(false);
    expect(f.pdf.image).not.toHaveBeenCalled();
    expect(f.client.dispose).toHaveBeenCalledTimes(2);
  });
  it("recovers the omitted quote and partial answer before a new question after stopping", async () => {
    const f = await fixture();
    await f.backend.runTurn(f.args);
    const quoted = {
      ...f.args,
      requestId: "quote",
      messages: followHistory(
        f.args.messages,
        "[p.4] <<<QUOTED PASSAGE>>> rrelative, <<<END QUOTE>>> What is this?"
      )
    };
    f.fail();
    await expect(f.backend.runTurn(quoted)).rejects.toThrow("interrupted");
    f.recover();
    const next = {
      ...quoted,
      requestId: "format",
      messages: [
        ...quoted.messages,
        { role: "assistant", content: "Partial explanation" },
        { role: "user", content: "What format?" }
      ]
    };
    await f.create().runTurn(next);
    const replay = turns(f)
      .at(-1)
      .input.map((i) => i.text ?? "")
      .join("\n");
    expect(replay).toContain("rrelative");
    expect(replay).toContain("Partial explanation");
    expect(replay).toContain("What format?");
    expect(replay).not.toContain("UNIQUE_PAPER_TEXT");
    expect(turns(f).at(-1).threadId).toBe(turns(f)[0].threadId);
    // A second interrupted correction, followed by a one-word typo correction.
    const correction = {
      ...next,
      requestId: "correction",
      messages: followHistory(next.messages, "I mean r relative. Is context lost?")
    };
    f.fail();
    await expect(f.backend.runTurn(correction)).rejects.toThrow("interrupted");
    f.recover();
    const typo = {
      ...correction,
      requestId: "typo",
      messages: [...correction.messages, { role: "user", content: "lost" }]
    };
    await f.create().runTurn(typo);
    expect(turns(f).at(-1).input[0].text).toContain("I mean r relative");
    expect(turns(f).at(-1).input[0].text).toContain("lost");
    await f.create().runTurn({
      ...typo,
      requestId: "continue",
      messages: followHistory(typo.messages, "Thanks")
    });
    expect(turns(f).at(-1).input).toEqual([{ type: "text", text: "Thanks" }]);
  });
  it("restores an interrupted screenshot without resending already acknowledged screenshots", async () => {
    const f = await fixture();
    const original = {
      ...f.args,
      messages: f.args.messages.map((m) =>
        m.role === "user" ? { ...m, images: [screenshot] } : m
      ),
      images: [screenshot]
    };
    await f.backend.runTurn(original);
    const stopped = {
      ...f.args,
      requestId: "stopped",
      messages: followHistory(original.messages, "This image?"),
      images: [screenshot]
    };
    stopped.messages.at(-1).images = [screenshot];
    f.fail();
    await expect(f.backend.runTurn(stopped)).rejects.toThrow();
    f.recover();
    await f.create().runTurn({
      ...stopped,
      requestId: "next",
      images: [],
      messages: [...stopped.messages, { role: "user", content: "Explain it" }]
    });
    expect(
      turns(f)
        .at(-1)
        .input.filter((i) => i.type === "image")
    ).toHaveLength(1);
    expect(turns(f).at(-1).input[0].text).toContain("This image?");
  });
  it("recovers interrupted screenshots from the local file when HTTP history omits images", async () => {
    const f = await fixture();
    await f.backend.runTurn({ ...f.args, images: [screenshot] });
    const root = await mkdtemp(join(tmpdir(), "stopped-paper-history-"));
    roots.push(root);
    const directory = join(root, "ai-explain", "chats");
    await mkdir(directory, { recursive: true });
    const path = join(directory, "1-PAPER001.json");
    const stopped = {
      ...f.args,
      requestId: "stopped",
      historyPath: path,
      images: [screenshot],
      messages: followHistory(f.args.messages, "Read this figure")
    };
    f.fail();
    await expect(f.backend.runTurn(stopped)).rejects.toThrow("interrupted");
    f.recover();
    await writeFile(
      path,
      JSON.stringify({
        schemaVersion: 1,
        paper: { libraryID: 1, itemKey: "PAPER001" },
        chats: [
          {
            id: "chat-a",
            messages: [
              { id: "user-1", role: "user", images: [{ dataUrl: screenshot }] },
              { role: "assistant", content: "Visual answer" },
              { id: "stopped", role: "user", images: [{ dataUrl: screenshot }] },
              { id: "next", role: "user", images: [] }
            ]
          }
        ]
      })
    );
    await f.create().runTurn({
      ...stopped,
      requestId: "next",
      images: [],
      messages: [...stopped.messages, { role: "user", content: "What is the format?" }]
    });
    expect(
      turns(f)
        .at(-1)
        .input.filter((i) => i.type === "image")
    ).toEqual([{ type: "image", url: screenshot }]);
    expect(
      turns(f)
        .at(-1)
        .input.some((i) => i.text?.includes("Earlier user message 2"))
    ).toBe(true);
    expect(turns(f).at(-1).input[0].text).not.toContain("UNIQUE_PAPER_TEXT");
  });
  it("rebuilds legacy sessions once so omissions from before the fix are repaired", async () => {
    const f = await fixture();
    await f.backend.runTurn(f.args);
    const [directory] = await readdir(f.sessionsRoot);
    const path = join(f.sessionsRoot, directory, "session.json");
    const old = JSON.parse(await readFile(path, "utf8"));
    delete old.historyCursor;
    delete old.previousHistoryCursor;
    await writeFile(path, JSON.stringify(old));
    const next = {
      ...f.args,
      requestId: "new",
      messages: followHistory(f.args.messages, "Continue")
    };
    await f.create().runTurn(next);
    expect(turns(f).at(-1).threadId).not.toBe(turns(f)[0].threadId);
    expect(turns(f).at(-1).input.at(-1).text).toContain("UNIQUE_PAPER_TEXT");
    await f
      .create()
      .runTurn({ ...next, requestId: "third", messages: followHistory(next.messages, "Next") });
    expect(f.requests.filter((r) => r.method === "thread/start")).toHaveLength(2);
    expect(turns(f).at(-1).input).toEqual([{ type: "text", text: "Next" }]);
  });
  it("only renders requested pages, even in a long PDF", async () => {
    const f = await fixture(120);
    f.useTool({ pages: [119, 120], highResolution: true });
    await f.backend.runTurn(f.args);
    expect(f.requests.find((r) => r.method === "thread/start").params.dynamicTools[0].name).toBe(
      "read_pdf_pages"
    );
    expect(f.pdf.toolPages).toHaveBeenCalledWith({ pages: [119, 120], highResolution: true });
    expect(f.pdf.image).not.toHaveBeenCalled();
    expect(f.pdf.dispose).toHaveBeenCalledOnce();
  });
  it("keeps different chats isolated", async () => {
    const f = await fixture();
    await f.backend.runTurn(f.args);
    await f.backend.runTurn({ ...f.args, conversationId: "paper-chat:1-PAPER001:chat-b" });
    expect(turns(f)[0].threadId).not.toBe(turns(f)[1].threadId);
    expect(turns(f)[1].input.at(-1).text).toContain("UNIQUE_PAPER_TEXT");
  });
  it("rolls back an interrupted turn before retrying, retaining earlier successful context", async () => {
    const f = await fixture();
    await f.backend.runTurn(f.args);
    f.fail();
    const next = {
      ...f.args,
      requestId: "user-2",
      messages: followHistory(f.args.messages, "retry question")
    };
    await expect(f.backend.runTurn(next)).rejects.toThrow("interrupted");
    f.recover();
    await f.create().runTurn(next);
    expect(f.requests.find((r) => r.method === "thread/rollback").params).toEqual({
      threadId: turns(f)[0].threadId,
      numTurns: 1
    });
    expect(turns(f).at(-1).input).toEqual([{ type: "text", text: "retry question" }]);
    expect(f.threads.get(turns(f)[0].threadId)).toHaveLength(2);
  });
  it("re-includes the paper when retrying an interrupted first turn", async () => {
    const f = await fixture();
    f.fail();
    await expect(f.backend.runTurn(f.args)).rejects.toThrow();
    f.recover();
    await f.create().runTurn(f.args);
    expect(turns(f).at(-1).input.at(-1).text).toContain("UNIQUE_PAPER_TEXT");
    expect(f.threads.get(turns(f)[0].threadId)).toHaveLength(1);
  });
  it("reuses a completed answer on a delivery retry without consuming another model turn", async () => {
    const f = await fixture();
    await f.backend.runTurn(f.args);
    const result = await f.create().runTurn(f.args);
    expect(result.fullText).toBe("Visual answer");
    expect(turns(f)).toHaveLength(1);
  });
  it("regenerates the latest turn once, keeps prior context, and deduplicates delivery retries", async () => {
    const f = await fixture();
    await f.backend.runTurn(f.args);
    const follow = {
      ...f.args,
      requestId: "q2",
      messages: followHistory(f.args.messages)
    };
    await f.backend.runTurn(follow);
    const again = { ...follow, requestId: "q2-v2", replacesRequestId: "q2" };
    await f.create().runTurn(again);
    expect(
      f.requests.filter((r) => r.method === "thread/rollback").map((r) => r.params.numTurns)
    ).toEqual([1]);
    expect(turns(f).at(-1).input).toEqual([{ type: "text", text: "Follow up" }]);
    expect(f.threads.get(turns(f)[0].threadId)).toHaveLength(2);
    await f.create().runTurn(again);
    expect(turns(f)).toHaveLength(3);
    await expect(
      f.create().runTurn({ ...again, requestId: "stale", replacesRequestId: "user-1" })
    ).rejects.toThrow("最新");
    expect(turns(f)).toHaveLength(3);
  });
  it("retries an interrupted regeneration without deleting earlier turns again", async () => {
    const f = await fixture();
    await f.backend.runTurn(f.args);
    const follow = { ...f.args, requestId: "q2", messages: followHistory(f.args.messages) };
    await f.backend.runTurn(follow);
    const again = { ...follow, requestId: "q2-v2", replacesRequestId: "q2" };
    f.fail();
    await expect(f.backend.runTurn(again)).rejects.toThrow("interrupted");
    f.recover();
    await f.create().runTurn(again);
    expect(f.threads.get(turns(f)[0].threadId)).toHaveLength(2);
    expect(f.requests.filter((r) => r.method === "thread/start")).toHaveLength(1);
    expect(f.requests.filter((r) => r.method === "thread/rollback")).toHaveLength(2);
  });
  it("recovers a crash after rollback without removing another successful turn", async () => {
    const f = await fixture();
    await f.backend.runTurn(f.args);
    const follow = { ...f.args, requestId: "q2", messages: followHistory(f.args.messages) };
    await f.backend.runTurn(follow);
    const original = f.client.request.getMockImplementation();
    f.client.request.mockImplementation(async (method, params) => {
      const result = await original(method, params);
      if (method === "thread/rollback") throw new Error("crash after rollback");
      return result;
    });
    const again = { ...follow, requestId: "q2-v2", replacesRequestId: "q2" };
    await expect(f.backend.runTurn(again)).rejects.toThrow("crash after rollback");
    f.client.request.mockImplementation(original);
    await f.create().runTurn(again);
    expect(f.threads.get(turns(f)[0].threadId)).toHaveLength(2);
    expect(f.requests.filter((r) => r.method === "thread/rollback")).toHaveLength(1);
  });
  it("reloads the paper when regenerating the first answer", async () => {
    const f = await fixture();
    await f.backend.runTurn(f.args);
    await f.backend.runTurn({
      ...f.args,
      requestId: "first-v2",
      replacesRequestId: f.args.requestId
    });
    expect(turns(f).at(-1).input.at(-1).text).toContain("UNIQUE_PAPER_TEXT");
    expect(f.threads.get(turns(f)[0].threadId)).toHaveLength(1);
  });
  it("rebuilds context when the attached PDF changes", async () => {
    const f = await fixture();
    await f.backend.runTurn(f.args);
    f.pdf.fingerprint = "new-pdf";
    await f.create().runTurn({ ...f.args, requestId: "user-2" });
    expect(turns(f)[1].threadId).not.toBe(turns(f)[0].threadId);
    expect(turns(f)[1].input.at(-1).text).toContain("UNIQUE_PAPER_TEXT");
  });
  it("fails visibly for missing history without silently re-sending the paper", async () => {
    const f = await fixture();
    await f.backend.runTurn(f.args);
    f.threads.clear();
    await expect(f.create().runTurn({ ...f.args, requestId: "user-2" })).rejects.toThrow(
      "无法恢复"
    );
    expect(turns(f)).toHaveLength(1);
  });
  it("fails visibly for unsupported effort instead of silently changing model", async () => {
    const f = await fixture();
    await expect(f.backend.runTurn({ ...f.args, effort: "ultra" })).rejects.toThrow("不支持");
    expect(turns(f)).toHaveLength(0);
    expect(f.client.dispose).toHaveBeenCalledOnce();
  });
  it("uses the model default only when explicitly selected", async () => {
    const f = await fixture();
    await f.backend.runTurn({ ...f.args, effort: "default" });
    expect(turns(f)[0].effort).toBe("medium");
  });
});

const screenshot =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j1ioAAAAASUVORK5CYII=";
describe("pasted screenshots", () => {
  it("sends image content on its turn only, then resumes without resending it", async () => {
    const f = await fixture();
    await f.backend.runTurn({ ...f.args, images: [screenshot] });
    await f.create().runTurn({
      ...f.args,
      requestId: "follow",
      messages: followHistory(f.args.messages, "Why?")
    });
    expect(turns(f)[0].input.at(-1)).toEqual({ type: "image", url: screenshot });
    expect(turns(f)[0].input.at(-2).text).toContain("Fig. 1");
    expect(turns(f)[1].input).toEqual([{ type: "text", text: "Why?" }]);
    expect(turns(f)[1].threadId).toBe(turns(f)[0].threadId);
  });
  it("restores historical screenshots when building a fresh thread but not when resuming", async () => {
    const f = await fixture();
    const messages = [
      { role: "user", content: "Earlier question", images: [screenshot] },
      { role: "assistant", content: "Earlier answer" },
      { role: "user", content: "Continue" }
    ];
    await f.backend.runTurn({ ...f.args, messages, readingMode: "text", initialPages: 0 });
    expect(turns(f)[0].input).toContainEqual({ type: "image", url: screenshot });
    expect(turns(f)[0].input.some((i) => i.text?.includes("Earlier user message 1"))).toBe(true);
    await f.backend.runTurn({
      ...f.args,
      messages: followHistory(messages),
      readingMode: "text",
      initialPages: 0,
      requestId: "next"
    });
    expect(turns(f)[1].input.some((i) => i.type === "image")).toBe(false);
  });
  it("labels each screenshot immediately before its image in the submitted order", async () => {
    const f = await fixture();
    await f.backend.runTurn({ ...f.args, images: [screenshot, screenshot] });
    expect(turns(f)[0].input.slice(-4)).toEqual([
      { type: "text", text: expect.stringContaining("Fig. 1") },
      { type: "image", url: screenshot },
      { type: "text", text: expect.stringContaining("Fig. 2") },
      { type: "image", url: screenshot }
    ]);
  });
  it("rejects URLs, forged content, and too many images before connecting", async () => {
    const f = await fixture();
    for (const images of [
      ["https://example.com/image.png"],
      ["data:image/png;base64,AAAA"],
      Array(4).fill(screenshot)
    ]) {
      await expect(f.backend.runTurn({ ...f.args, images })).rejects.toThrow();
    }
    expect(f.client.request).not.toHaveBeenCalled();
  });
  it("rejects a text-only model before starting an image turn", async () => {
    const f = await fixture();
    const request = f.client.request.getMockImplementation();
    f.client.request.mockImplementation(async (method, params) => {
      const result = await request(method, params);
      if (method === "model/list") result.data.forEach((m) => (m.inputModalities = ["text"]));
      return result;
    });
    await expect(
      f.backend.runTurn({ ...f.args, paperPdf: undefined, images: [screenshot] })
    ).rejects.toThrow("不支持");
    expect(turns(f)).toHaveLength(0);
  });
});

describe("global paper reading preferences", () => {
  it("text-only mode does not render pages and applies the global prompt", async () => {
    const f = await fixture();
    await f.backend.runTurn({
      ...f.args,
      readingMode: "text",
      globalPrompt: "Use concise Chinese."
    });
    expect(f.pdf.toolPages).not.toHaveBeenCalled();
    const start = f.requests.find((r) => r.method === "thread/start").params;
    expect(start.dynamicTools).toBeUndefined();
    expect(start.developerInstructions).toContain("Use concise Chinese.");
  });
  it("full mode includes every page only on the first turn and preserves the conversation", async () => {
    const f = await fixture();
    await f.backend.runTurn({ ...f.args, readingMode: "full" });
    expect(f.pdf.toolPages.mock.calls.map((c) => c[0].pages)).toEqual([[1], [2], [3]]);
    expect(turns(f)[0].input.filter((i) => i.type === "image")).toHaveLength(3);
    await f.create().runTurn({
      ...f.args,
      readingMode: "full",
      requestId: "follow",
      messages: followHistory(f.args.messages, "Why?")
    });
    expect(turns(f)[1].input.filter((i) => i.type === "image")).toHaveLength(0);
    expect(turns(f)[1].threadId).toBe(turns(f)[0].threadId);
  });
  it("rejects oversized full-document rendering without sending a partial document", async () => {
    const f = await fixture(41);
    await expect(f.backend.runTurn({ ...f.args, readingMode: "full" })).rejects.toThrow("40 页");
    expect(turns(f)).toHaveLength(0);
    expect(f.pdf.toolPages).not.toHaveBeenCalled();
  });
});

it("keeps initial images separate from per-turn limits and resumes when the limit changes", async () => {
  const f = await fixture(5);
  await f.backend.runTurn({ ...f.args, initialPages: 2, pageBudget: 0 });
  expect(f.pdf.toolPages).toHaveBeenCalledTimes(2);
  f.useTool({ pages: [4] });
  const next = {
    ...f.args,
    requestId: "q2",
    initialPages: 2,
    pageBudget: 4,
    messages: followHistory(f.args.messages)
  };
  await f.backend.runTurn(next);
  expect(f.toolResults.at(-1).success).toBe(true);
  expect(f.pdf.toolPages).toHaveBeenCalledTimes(3);
  await f.backend.runTurn({
    ...next,
    requestId: "q3",
    pageBudget: 0,
    messages: followHistory(next.messages, "Again")
  });
  expect(f.toolResults.at(-1).success).toBe(false);
  expect(f.pdf.toolPages).toHaveBeenCalledTimes(3);
  expect(f.requests.filter((r) => r.method === "thread/start")).toHaveLength(1);
  expect(turns(f)[1].input.some((i) => i.type === "image")).toBe(false);
  expect(f.events.some((e) => e.status?.includes("正在查看论文页面 4"))).toBe(true);
});
it("rejects over-budget page requests before reading any images", async () => {
  const f = await fixture(8);
  f.useTool({ pages: [1, 2, 3] });
  await f.backend.runTurn({ ...f.args, initialPages: 0, pageBudget: 2 });
  expect(f.toolResults.at(-1).success).toBe(false);
  expect(f.pdf.toolPages).not.toHaveBeenCalled();
});

it("enforces the cumulative allowance across multiple Codex tool calls", async () => {
  const f = await fixture(8);
  f.useTool([{ pages: [1, 2, 3] }, { pages: [4, 5] }]);
  await f.backend.runTurn({ ...f.args, initialPages: 0, pageBudget: 4 });
  expect(f.toolResults.map((r) => r.success)).toEqual([true, false]);
  expect(f.pdf.toolPages).toHaveBeenCalledTimes(1);
});

it("keeps the text-only model session when the follow-up budget changes", async () => {
  const f = await fixture();
  const request = f.client.request.getMockImplementation();
  f.client.request.mockImplementation(async (method, params) => {
    const result = await request(method, params);
    if (method === "model/list") result.data.forEach((m) => (m.inputModalities = ["text"]));
    return result;
  });
  await f.backend.runTurn({ ...f.args, initialPages: 0, pageBudget: 0 });
  await f.create().runTurn({
    ...f.args,
    initialPages: 0,
    pageBudget: 8,
    requestId: "follow",
    messages: followHistory(f.args.messages, "Why?")
  });
  expect(turns(f)[1].threadId).toBe(turns(f)[0].threadId);
  expect(turns(f)[1].input).toEqual([{ type: "text", text: "Why?" }]);
  expect(f.pdf.toolPages).not.toHaveBeenCalled();
});
