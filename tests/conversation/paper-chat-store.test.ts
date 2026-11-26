import { describe, expect, it } from "vitest";
import {
  createPaperChatStore,
  paperKey,
  type PaperIdentity,
  type PaperRecord
} from "../../src/conversation/paper-chat-store.js";

const paper: PaperIdentity = { libraryID: 1, itemKey: "PAPER001", title: "First paper" };
const other: PaperIdentity = { libraryID: 1, itemKey: "PAPER002", title: "Second paper" };

function storage(files = new Map<string, string>()) {
  let counter = 0;
  return {
    files,
    make: () =>
      createPaperChatStore({
        read: (key) => Promise.resolve(files.get(key) ?? null),
        write: (key, value) => {
          files.set(key, value);
          return Promise.resolve();
        },
        id: () => `chat-${String(++counter)}`
      })
  };
}

describe("persistent paper chats", () => {
  it("restores multiple chats, selection, drafts, messages and page references after restart", async () => {
    const io = storage();
    const first = io.make();
    const record = await first.load(paper);
    const a = await first.create(record, "Methods");
    a.apiSession = {
      version: 1,
      id: "conv_restored",
      fingerprint: "fingerprint",
      pending: false,
      lastRequestId: "request-1",
      lastAnswer: "Saved explanation"
    };
    a.messages.push({
      id: "m1",
      role: "assistant",
      content: "Saved explanation",
      reasoning: {
        baseUrl: "https://api.example/v1",
        model: "model-a",
        content: "Saved reasoning"
      },
      quotes: [],
      createdAt: first.now()
    });
    const b = await first.create(record, "Results");
    b.draft = "How do these results compare?";
    await first.addQuote(record, b.id, {
      text: "New passage",
      attachmentKey: "PDF00001",
      pageLabel: "7",
      pageIndex: 6
    });
    await first.rename(record, b.id, "A renamed chat");
    await first.select(record, a.id);
    const restored = await io.make().load(paper);
    expect(restored.activeChatId).toBe(a.id);
    expect(restored.chats[0]?.apiSession).toEqual(a.apiSession);
    expect(restored.chats[0]?.messages[0]?.content).toBe("Saved explanation");
    expect(restored.chats[0]?.messages[0]?.reasoning).toEqual(a.messages[0]?.reasoning);
    expect(restored.chats[1]?.title).toBe("A renamed chat");
    expect(restored.chats[1]?.draft).toBe("How do these results compare?");
    expect(restored.chats[1]?.pendingQuotes[0]?.pageIndex).toBe(6);
  });

  it("persists quote positions and distinguishes repeated excerpts in one reply", async () => {
    const io = storage();
    const store = io.make();
    const record = await store.load(paper);
    const chat = await store.create(record);
    const quote = {
      sourceMessageId: "answer",
      text: "same",
      attachmentKey: "",
      pageLabel: "",
      pageIndex: null
    };
    await store.addQuote(record, chat.id, {
      ...quote,
      sourceRange: { start: 0, end: 4, text: "same" }
    });
    await store.addQuote(record, chat.id, {
      ...quote,
      sourceRange: { start: 8, end: 12, text: "same" }
    });
    const reopened = await io.make().load(paper);
    expect(reopened.chats[0]?.pendingQuotes.map((q) => q.sourceRange?.start)).toEqual([0, 8]);
  });

  it("isolates papers and libraries even when item keys match", async () => {
    const io = storage();
    const store = io.make();
    const a = await store.load(paper);
    await store.create(a, "Only in paper A");
    const b = await store.load(other);
    await store.create(b, "Only in paper B");
    const library = await store.load({ ...paper, libraryID: 2 });
    expect(library.chats).toHaveLength(0);
    await expect(store.select(b, a.chats[0]?.id ?? "")).rejects.toThrow("不属于");
    expect((await io.make().load(paper)).chats.map((c) => c.title)).toEqual(["Only in paper A"]);
  });

  it("keeps new quotes in the active chat without replacing the conversation", async () => {
    const io = storage();
    const store = io.make();
    const record = await store.load(paper);
    const chat = await store.create(record);
    chat.messages.push({
      id: "m",
      role: "user",
      content: "Earlier question",
      quotes: [],
      createdAt: store.now()
    });
    const quote = {
      text: "A second passage",
      attachmentKey: "PDF00001",
      pageLabel: "2",
      pageIndex: 1
    };
    await store.addQuote(record, chat.id, quote);
    await store.addQuote(record, chat.id, quote);
    expect(record.chats).toHaveLength(1);
    expect(chat.messages[0]?.content).toBe("Earlier question");
    expect(chat.pendingQuotes).toHaveLength(1);
  });

  it("serializes concurrent snapshots so an older write cannot overwrite a later edit", async () => {
    const files = new Map<string, string>();
    let release: (() => void) | undefined;
    let writes = 0;
    const store = createPaperChatStore({
      read: () => Promise.resolve(null),
      write: async (key, text) => {
        if (++writes === 2)
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        files.set(key, text);
      }
    });
    const record = await store.load(paper);
    const chat = await store.create(record);
    chat.draft = "Older draft";
    const a = store.save(record);
    await Promise.resolve();
    await Promise.resolve();
    chat.draft = "Newest draft";
    const b = store.save(record);
    release?.();
    await Promise.all([a, b]);
    const persisted = JSON.parse(files.get(paperKey(paper)) ?? "{}") as PaperRecord;
    expect(persisted.chats[0]?.draft).toBe("Newest draft");
  });

  it("preserves a streamed partial reply and marks it interrupted on recovery", async () => {
    const io = storage();
    const store = io.make();
    const record = await store.load(paper);
    const chat = await store.create(record);
    chat.status = "streaming";
    chat.messages.push({
      id: "partial",
      role: "assistant",
      content: "Partial answer",
      quotes: [],
      createdAt: store.now()
    });
    await store.save(record);
    const restored = await io.make().load(paper);
    expect(restored.chats[0]?.status).toBe("interrupted");
    expect(restored.chats[0]?.messages[0]?.content).toBe("Partial answer");
  });

  it("rejects corrupted and mismatched histories without overwriting the original file", async () => {
    const files = new Map([[paperKey(paper), "damaged json"]]);
    const io = storage(files);
    await expect(io.make().load(paper)).rejects.toThrow();
    expect(files.get(paperKey(paper))).toBe("damaged json");
    files.set(
      paperKey(paper),
      JSON.stringify({ schemaVersion: 1, paper: other, activeChatId: null, chats: [] })
    );
    await expect(io.make().load(paper)).rejects.toThrow("原文件已保留");
    expect(() => paperKey({ ...paper, itemKey: "../../etc" })).toThrow();
  });
});

describe("assistant quotation persistence", () => {
  it("preserves source and draft across restart and deduplicates by source as well as text", async () => {
    const io = storage();
    const store = io.make();
    const record = await store.load(paper);
    const chat = await store.create(record);
    chat.draft = "Explain this";
    const quote = {
      sourceMessageId: "a1",
      text: "Same excerpt",
      attachmentKey: "",
      pageLabel: "",
      pageIndex: null
    };
    await store.addQuote(record, chat.id, quote);
    await store.addQuote(record, chat.id, quote);
    await store.addQuote(record, chat.id, { ...quote, sourceMessageId: "a2" });
    const restored = await io.make().load(paper);
    expect(restored.chats[0]?.pendingQuotes).toEqual([quote, { ...quote, sourceMessageId: "a2" }]);
    expect(restored.chats[0]?.draft).toBe("Explain this");
    expect(restored.chats[0]?.messages).toHaveLength(0);
  });
});

it("persists draft and sent images across restart, rejects remote image URLs", async () => {
  const io = storage(),
    store = io.make(),
    record = await store.load(paper);
  const chat = await store.create(record);
  const image = { id: "image-1", dataUrl: "data:image/png;base64,iVBORw0KGgo=" };
  chat.pendingImages = [image];
  chat.messages.push({
    id: "q",
    role: "user",
    content: "Explain",
    images: [image],
    quotes: [],
    createdAt: store.now()
  });
  await store.save(record);
  const restored = await io.make().load(paper);
  expect(restored.chats[0]?.pendingImages).toEqual([image]);
  expect(restored.chats[0]?.messages[0]?.images).toEqual([image]);
  chat.pendingImages = [{ ...image, dataUrl: "https://example.com/tracker.png" }];
  await store.save(record);
  await expect(io.make().load(paper)).rejects.toThrow("格式");
});

describe("removing paper conversations", () => {
  it("persists removal, selects an adjacent chat, and handles the last chat without affecting another paper", async () => {
    const io = storage(),
      store = io.make(),
      record = await store.load(paper);
    const a = await store.create(record, "A"),
      b = await store.create(record, "B"),
      c = await store.create(record, "C");
    const otherRecord = await store.load(other);
    await store.create(otherRecord, "Keep me");
    await store.remove(record, b.id);
    expect(record.activeChatId).toBe(c.id);
    await store.remove(record, c.id);
    expect(record.activeChatId).toBe(a.id);
    expect((await io.make().load(paper)).chats.map((c) => c.id)).toEqual([a.id]);
    await store.remove(record, a.id);
    expect(await io.make().load(paper)).toMatchObject({ activeChatId: null, chats: [] });
    expect((await io.make().load(other)).chats[0]?.title).toBe("Keep me");
  });
  it("keeps all data after a failed write and rejects streaming or foreign targets", async () => {
    const files = new Map<string, string>();
    let fail = false;
    const store = createPaperChatStore({
      read: () => Promise.resolve(null),
      write: (key, text) => {
        if (fail) return Promise.reject(new Error("Disk full"));
        files.set(key, text);
        return Promise.resolve();
      }
    });
    const record = await store.load(paper),
      chat = await store.create(record);
    chat.draft = "Keep draft";
    await store.save(record);
    const before = JSON.stringify(record);
    fail = true;
    await expect(store.remove(record, chat.id)).rejects.toThrow("Disk full");
    expect(JSON.stringify(record)).toBe(before);
    expect(files.get(paperKey(paper))).toBe(before);
    expect(store.isRemoving(chat)).toBe(false);
    chat.status = "streaming";
    await expect(store.remove(record, chat.id)).rejects.toThrow("先停止");
    await expect(store.remove(record, "unknown")).rejects.toThrow("不属于");
  });
  it("queued draft saves cannot resurrect a deleted chat", async () => {
    const files = new Map<string, string>();
    let release!: () => void;
    let block = false;
    const store = createPaperChatStore({
      read: () => Promise.resolve(null),
      write: async (key, text) => {
        if (block) {
          block = false;
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        files.set(key, text);
      }
    });
    const record = await store.load(paper),
      chat = await store.create(record);
    block = true;
    const deleting = store.remove(record, chat.id);
    await Promise.resolve();
    await Promise.resolve();
    chat.draft = "Late draft";
    const saving = store.save(record);
    release();
    await Promise.all([deleting, saving]);
    expect(JSON.parse(files.get(paperKey(paper)) ?? "{}")).toMatchObject({
      chats: [],
      activeChatId: null
    });
  });
});

it("persists image order without changing images or quotes and rejects stale/streaming moves", async () => {
  const io = storage(),
    store = io.make(),
    record = await store.load(paper),
    chat = await store.create(record);
  const images = ["a", "b", "c"].map((id) => ({
    id,
    dataUrl: "data:image/png;base64,iVBORw0KGgo="
  }));
  chat.pendingImages = images;
  chat.draft = "Compare Fig. 1 and Fig. 2";
  await store.moveImage(record, chat.id, "a", "c");
  expect(chat.pendingImages).toEqual([images[1], images[2], images[0]]);
  expect((await io.make().load(paper)).chats[0]?.pendingImages).toEqual(chat.pendingImages);
  await store.moveImage(record, chat.id, "a", "b");
  expect(chat.pendingImages).toEqual(images);
  await expect(store.moveImage(record, chat.id, "unknown", "a")).rejects.toThrow("移除");
  chat.status = "streaming";
  await expect(store.moveImage(record, chat.id, "a", "b")).rejects.toThrow("不能调整");
  expect(chat.pendingImages).toEqual(images);
  expect(chat.draft).toBe("Compare Fig. 1 and Fig. 2");
});

it("restores image order if persistence fails", async () => {
  let fail = false;
  const store = createPaperChatStore({
    read: () => Promise.resolve(null),
    write: () => (fail ? Promise.reject(new Error("Disk full")) : Promise.resolve())
  });
  const record = await store.load(paper),
    chat = await store.create(record);
  const images = ["a", "b"].map((id) => ({ id, dataUrl: "data:image/png;base64,iVBORw0KGgo=" }));
  chat.pendingImages = images;
  fail = true;
  await expect(store.moveImage(record, chat.id, "a", "b")).rejects.toThrow("Disk full");
  expect(chat.pendingImages).toEqual(images);
});
