/* @vitest-environment jsdom */
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPaperChatStore } from "../../src/conversation/paper-chat-store.js";
import {
  createPaperChats,
  type PaperChatHost,
  type PaperItem
} from "../../src/platform/paper-chats.js";
import type {
  ChatRequest,
  PaperReasoning,
  PaperModel,
  ModelProvider,
  ProviderProfile
} from "../../src/providers/provider-types.js";

import { defaultPaperSettings, type PaperSettings } from "../../src/preferences/paper-settings.js";

const profile: ProviderProfile = {
  id: "test",
  displayName: "Test",
  kind: "ollama",
  baseUrl: "http://localhost:11439",
  model: "test-chat",
  secret: { kind: "none" },
  sendMode: "local",
  enabled: true
};
const paperA: PaperItem = {
  id: 1,
  key: "PAPER001",
  libraryID: 1,
  getDisplayTitle: () => "Paper A",
  isRegularItem: () => true,
  getAttachments: () => [2]
};
const pdfA: PaperItem = {
  id: 2,
  key: "PDF00001",
  libraryID: 1,
  parentItemID: 1,
  attachmentContentType: "application/pdf",
  getFilePathAsync: () => Promise.resolve(join(tmpdir(), "paper.pdf"))
};
const paperB: PaperItem = {
  id: 3,
  key: "PAPER002",
  libraryID: 1,
  getDisplayTitle: () => "Paper B",
  isRegularItem: () => true,
  getAttachments: () => [4]
};
const pdfB: PaperItem = {
  id: 4,
  key: "PDF00002",
  libraryID: 1,
  parentItemID: 3,
  attachmentContentType: "application/pdf",
  getFilePathAsync: () => Promise.resolve(join(tmpdir(), "paper.pdf"))
};
type Section = Parameters<NonNullable<PaperChatHost["ItemPaneManager"]>["registerSection"]>[0];

function fixture(
  files = new Map<string, string>(),
  failure = { value: false },
  gates: {
    pdf?: Promise<void>;
    firstDelta?: Promise<void>;
    lastDelta?: Promise<void>;
    reasoning?: PaperReasoning[];
    models?: PaperModel[];
  } = {},
  configuredProfile: ProviderProfile = profile,
  settings?: () => PaperSettings,
  modelChanged?: () => void,
  modelSettings?: (model: string) => PaperSettings
) {
  const requests: ChatRequest[] = [];
  const store = createPaperChatStore({
    read: (key) => Promise.resolve(files.get(key) ?? null),
    write: async (key, text) => {
      await Promise.resolve();
      files.set(key, text);
    }
  });
  const provider: ModelProvider = {
    id: "fake",
    displayName: "Fake",
    ...(gates.models ? { listPaperModels: () => Promise.resolve(gates.models ?? []) } : {}),
    async *streamChat(request) {
      requests.push(request);
      await Promise.resolve();
      await gates.firstDelta;
      if (failure.value) {
        yield { type: "error", message: "Temporary backend failure", retryable: true };
        return;
      }
      yield { type: "delta", text: `Saved answer ${String(requests.length)}.` };
      for (const reasoning of gates.reasoning ?? []) yield { type: "reasoning", reasoning };
      await gates.lastDelta;
      yield { type: "message_end" };
    }
  };
  const items = [paperA, pdfA, paperB, pdfB];
  const openPDF = vi.fn(() => Promise.resolve());
  let section: Section | null = null;
  const host: PaperChatHost = {
    debug: () => undefined,
    Reader: { open: openPDF },
    getMainWindow: () => window,
    Libraries: { userLibraryID: 1 },
    Items: {
      get: (id) => items.find((item) => item.id === id),
      getByLibraryAndKey: (library, key) =>
        items.find((item) => item.libraryID === library && item.key === key)
    },
    PDFWorker: {
      getFullText: (id) =>
        Promise.resolve(gates.pdf).then(() => ({
          text:
            id === 2
              ? "Paper A page one.\fUnique full-paper fact 197 on page two."
              : "Paper B separate facts.",
          totalPages: id === 2 ? 2 : 1
        }))
    },
    ItemPaneManager: {
      registerSection: (options) => {
        section = options;
        return "test-paper-chats";
      },
      unregisterSection: () => true
    }
  };
  const manager = createPaperChats({
    zotero: host,
    pluginId: "test",
    provider,
    profile: () => configuredProfile,
    ...(settings ? { settings } : {}),
    ...(modelChanged ? { modelChanged } : {}),
    ...(modelSettings ? { modelSettings } : {}),
    store
  });
  if (!manager) throw new Error("Missing paper chat manager");
  const body = document.createElement("div");
  document.body.append(body);
  let initialized = false;
  const render = async (item: PaperItem) => {
    if (!section) throw new Error("Section was not registered");
    const props = { body, doc: document, item, setEnabled: () => undefined };
    if (!initialized) {
      section.onInit(props);
      initialized = true;
    }
    section.onItemChange(props);
    section.onRender(props);
    await section.onAsyncRender(props);
  };
  const quote = (text: string, pageIndex: number) =>
    manager.addSelection({
      quote: text,
      anchor: null,
      source: {
        itemKey: paperA.key,
        itemTitle: "Paper A",
        libraryID: 1,
        attachmentKey: pdfA.key,
        pageLabel: String(pageIndex + 1),
        pageIndex
      }
    });
  return { manager, store, render, body, requests, files, quote, failure, openPDF, host };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("native paper-chat behavior", () => {
  it("jumps pending and sent user quotations to their PDF coordinates, including after reopening", async () => {
    const files = new Map<string, string>();
    const position = {
      pageIndex: 1,
      rects: [[50, 120, 230, 140]],
      nextPageRects: [[50, 700, 240, 720]]
    };
    const f = fixture(files);
    await f.manager.startup();
    try {
      await f.render(pdfA);
      await f.manager.addSelection({
        quote: "Exact selected passage",
        anchor: null,
        source: {
          itemKey: paperA.key,
          attachmentKey: pdfA.key,
          itemTitle: "Paper A",
          libraryID: 1,
          pageIndex: 1,
          pageLabel: "2",
          pdfPosition: position
        }
      });
      const record = await f.manager.openItem(pdfA);
      const chat = f.store.findChat(record, record.activeChatId ?? "");
      f.body.querySelector<HTMLButtonElement>('[data-action="jump-paper-quote"]')?.click();
      await vi.waitFor(() => {
        expect(f.openPDF).toHaveBeenLastCalledWith(pdfA.id, { pageIndex: 1, position });
      });
      chat.draft = "Explain this";
      await f.manager.sendCurrent();
      expect(chat.messages[0]?.quotes[0]?.pdfPosition).toEqual(position);
      f.openPDF.mockClear();
      f.body.querySelector<HTMLButtonElement>('[data-action="jump-paper-quote"]')?.click();
      await vi.waitFor(() => {
        expect(f.openPDF).toHaveBeenLastCalledWith(pdfA.id, { pageIndex: 1, position });
      });
    } finally {
      await f.manager.shutdown();
    }
    const reopened = fixture(files);
    await reopened.manager.startup();
    try {
      await reopened.render(pdfA);
      reopened.body.querySelector<HTMLButtonElement>('[data-action="jump-paper-quote"]')?.click();
      await vi.waitFor(() => {
        expect(reopened.openPDF).toHaveBeenLastCalledWith(pdfA.id, { pageIndex: 1, position });
      });
      const record = await reopened.manager.openItem(pdfA);
      const chat = reopened.store.findChat(record, record.activeChatId ?? "");
      const quote = chat.messages[0]?.quotes[0];
      if (!quote) throw new Error("Missing saved quote");
      delete quote.pdfPosition;
      reopened.manager.settingsChanged();
      reopened.body.querySelector<HTMLButtonElement>('[data-action="jump-paper-quote"]')?.click();
      await vi.waitFor(() => {
        expect(reopened.openPDF).toHaveBeenLastCalledWith(pdfA.id, { pageIndex: 1 });
      });
    } finally {
      await reopened.manager.shutdown();
    }
  });
  it("freezes the current turn before preparation and applies streaming model/effort edits to the next turn", async () => {
    let releasePDF: () => void = () => undefined,
      releaseReply: () => void = () => undefined;
    const pdf = new Promise<void>((resolve) => {
      releasePDF = resolve;
    });
    const reply = new Promise<void>((resolve) => {
      releaseReply = resolve;
    });
    const settings = defaultPaperSettings(profile.model);
    const f = fixture(
      undefined,
      undefined,
      {
        pdf,
        lastDelta: reply,
        models: [profile.model, "next-model"].map((id) => ({
          id,
          name: id,
          efforts: ["high", "low"],
          defaultEffort: "high",
          vision: true
        }))
      },
      profile,
      () => settings
    );
    await f.manager.startup();
    let sending: Promise<void> | undefined;
    try {
      await f.render(pdfA);
      const record = await f.manager.openItem(pdfA);
      const chat = await f.store.create(record);
      chat.draft = "First question";
      sending = f.manager.sendCurrent();
      const model = f.body.querySelector<HTMLSelectElement>('select[aria-label="模型"]');
      const effort = f.body.querySelector<HTMLSelectElement>('select[aria-label="思考强度"]');
      if (!model || !effort) throw new Error("Missing selectors");
      await vi.waitFor(() => {
        expect(model.options.length).toBe(2);
        expect(chat.status).toBe("streaming");
      });
      expect(model.disabled).toBe(false);
      model.value = "next-model";
      model.dispatchEvent(new Event("change"));
      await vi.waitFor(() => {
        expect(chat.model).toBe("next-model");
      });
      releasePDF();
      await vi.waitFor(() => {
        expect(f.requests).toHaveLength(1);
      });
      expect(f.requests[0]?.profile.model).toBe(profile.model);
      expect(f.requests[0]?.paperOptions?.effort).toBe("high");
      expect(effort.disabled).toBe(false);
      effort.value = "low";
      effort.dispatchEvent(new Event("change"));
      await vi.waitFor(() => {
        expect(chat.effort).toBe("low");
      });
      expect(f.requests[0]?.paperOptions?.effort).toBe("high");
      releaseReply();
      await sending;
      expect(chat.model).toBe("next-model");
      expect(chat.effort).toBe("low");
      chat.draft = "Next question";
      await f.manager.sendCurrent();
      expect(f.requests[1]?.profile.model).toBe("next-model");
      expect(f.requests[1]?.paperOptions?.effort).toBe("low");
    } finally {
      releasePDF();
      releaseReply();
      await sending;
      await f.manager.shutdown();
    }
  });
  it("offers a text-only model switch and omits images only from that chat's requests, preserving records", async () => {
    const settings = {
      ...defaultPaperSettings("vision"),
      provider: "compatible" as const,
      baseUrl: "https://fixture.test/v1"
    };
    const configured = { ...profile, model: "vision" };
    const f = fixture(
      undefined,
      undefined,
      {},
      configured,
      () => settings,
      undefined,
      (model) => ({
        ...settings,
        model,
        capabilities: { ...settings.capabilities, images: model === "text-model" ? "no" : "yes" }
      })
    );
    await f.manager.startup();
    try {
      const record = await f.manager.openItem(pdfA);
      const chat = await f.store.create(record);
      const image = { id: "retained", dataUrl: "data:image/png;base64,iVBORw0KGgo=" };
      chat.pendingImages = [image];
      chat.draft = "Explain using text";
      await f.render(pdfA);
      const picker = f.body.querySelector<HTMLSelectElement>('select[aria-label="模型"]');
      if (!picker) throw new Error("No model picker");
      const option = document.createElement("option");
      option.value = option.textContent = "text-model";
      picker.append(option);
      picker.value = "text-model";
      picker.dispatchEvent(new Event("change"));
      expect(chat.model).toBeUndefined();
      expect(
        f.body.querySelector<HTMLElement>(".zotero-ai-paper-chat-model-conflict")?.hidden
      ).toBe(false);
      expect(
        f.body.querySelector<HTMLButtonElement>('[data-action="send-paper-question"]')?.disabled
      ).toBe(true);
      f.body.querySelector<HTMLButtonElement>('[data-action="paper-model-text-only"]')?.click();
      await vi.waitFor(() => {
        expect(chat.textOnly).toBe(true);
      });
      await f.manager.sendCurrent();
      expect(f.requests[0]?.profile.model).toBe("text-model");
      expect(f.requests[0]?.paperOptions).toMatchObject({
        readingMode: "text",
        initialPages: 0,
        pageBudget: 0,
        images: []
      });
      expect(f.requests[0]?.messages.some((m) => Boolean(m.images?.length))).toBe(false);
      expect(f.requests[0]?.paperOptions?.historyPath).toBeUndefined();
      expect(f.requests[0]?.paperOptions?.pdfPath).toBeUndefined();
      expect(chat.messages[0]?.images).toEqual([image]);
      expect(settings.initialPages).toBe(-1);
      expect(settings.pageBudget).toBe(8);
      const second = await f.store.create(record);
      second.draft = "Other chat";
      await f.manager.sendCurrent();
      expect(f.requests[1]?.profile.model).toBe("vision");
      expect(f.requests[1]?.paperOptions?.initialPages).toBe(-1);
      expect(f.requests[1]?.paperOptions?.pageBudget).toBe(8);
      const restored = await createPaperChatStore({
        read: (key) => Promise.resolve(f.files.get(key) ?? null),
        write: () => Promise.resolve()
      }).load(record.paper);
      expect(restored.chats.find((c) => c.id === chat.id)?.textOnly).toBe(true);
      expect(restored.chats.find((c) => c.id === chat.id)?.messages[0]?.images).toEqual([image]);
    } finally {
      await f.manager.shutdown();
    }
  });
  it("saves all reasoning rounds and restores them on the next question after restart", async () => {
    const settings = {
      ...defaultPaperSettings("test-chat"),
      provider: "compatible" as const,
      baseUrl: "https://api.example/v1"
    };
    const files = new Map<string, string>();
    const reasoning = ["First reasoning.", "Final reasoning."].map((content) => ({
      baseUrl: settings.baseUrl,
      model: settings.model,
      content
    }));
    const first = fixture(files, undefined, { reasoning }, profile, () => settings);
    const record = await first.manager.openItem(pdfA);
    const chat = await first.store.create(record);
    chat.draft = "Question";
    await first.manager.sendCurrent();
    expect(chat.messages.at(-1)?.content).toBe("Saved answer 1.");
    expect(chat.messages.at(-1)?.reasoning?.content).toBe("First reasoning.Final reasoning.");
    await first.manager.shutdown();
    const second = fixture(files, undefined, {}, profile, () => settings);
    try {
      const restored = await second.manager.openItem(pdfA);
      const active = restored.chats.find((c) => c.id === restored.activeChatId);
      if (!active) throw new Error("Missing restored chat");
      active.draft = "Follow up";
      await second.manager.sendCurrent();
      expect(second.requests[0]?.messages.find((m) => m.role === "assistant")?.reasoning).toEqual({
        ...reasoning[0],
        content: "First reasoning.Final reasoning."
      });
    } finally {
      await second.manager.shutdown();
    }
  });
  it.each(["size", "lastModified", "path"] as const)(
    "refreshes PDF text when %s changes, including in a new chat",
    async (changed) => {
      const file = { size: 100, lastModified: 1 };
      vi.stubGlobal("IOUtils", { stat: vi.fn(() => Promise.resolve({ ...file })) });
      const f = fixture();
      if (!f.host.PDFWorker) throw new Error("Missing PDF worker");
      const extract = vi.spyOn(f.host.PDFWorker, "getFullText");
      extract.mockResolvedValue({ text: "Original PDF text", totalPages: 1 });
      try {
        const record = await f.manager.openItem(pdfA);
        const chat = await f.store.create(record);
        chat.draft = "First question";
        await f.manager.sendCurrent();
        chat.draft = "Unchanged PDF question";
        await f.manager.sendCurrent();
        expect(extract).toHaveBeenCalledTimes(1);

        extract.mockResolvedValue({ text: "Updated OCR text", totalPages: 1 });
        if (changed === "path")
          vi.spyOn(pdfA, "getFilePathAsync").mockResolvedValue(join(tmpdir(), "updated.pdf"));
        else file[changed] += 1;
        chat.draft = "Updated PDF question";
        await f.manager.sendCurrent();
        const newChat = await f.store.create(record);
        newChat.draft = "New chat question";
        await f.manager.sendCurrent();
        expect(extract).toHaveBeenCalledTimes(2);
        for (const request of f.requests.slice(2)) {
          const reference = request.messages.filter((m) => m.role === "system");
          expect(JSON.stringify(reference)).toContain("Updated OCR text");
          expect(JSON.stringify(reference)).not.toContain("Original PDF text");
        }
      } finally {
        await f.manager.shutdown();
      }
    }
  );

  it.each(["empty", "error"] as const)(
    "retries PDF extraction after an %s result even with unchanged metadata",
    async (initial) => {
      vi.stubGlobal("IOUtils", { stat: () => Promise.resolve({ size: 100, lastModified: 1 }) });
      const f = fixture();
      if (!f.host.PDFWorker) throw new Error("Missing PDF worker");
      const extract = vi.spyOn(f.host.PDFWorker, "getFullText");
      if (initial === "empty") extract.mockResolvedValueOnce({ text: "", totalPages: 1 });
      else extract.mockRejectedValueOnce(new Error("PDF temporarily unavailable"));
      extract.mockResolvedValue({ text: "Recovered OCR text", totalPages: 1 });
      try {
        const record = await f.manager.openItem(pdfA);
        const chat = await f.store.create(record);
        chat.draft = "First question";
        await f.manager.sendCurrent();
        chat.draft = "Try again after OCR";
        await f.manager.sendCurrent();
        expect(extract).toHaveBeenCalledTimes(2);
        expect(JSON.stringify(f.requests[1]?.messages)).toContain("Recovered OCR text");
      } finally {
        await f.manager.shutdown();
      }
    }
  );

  it.each(["missing", "failure"] as const)(
    "does not reuse PDF text when file metadata is %s",
    async (metadata) => {
      const stat = vi.fn(() => Promise.resolve({ size: 100, lastModified: 1 }));
      const io = { stat: metadata === "missing" ? undefined : stat };
      vi.stubGlobal("IOUtils", io);
      const f = fixture();
      if (!f.host.PDFWorker) throw new Error("Missing PDF worker");
      const extract = vi.spyOn(f.host.PDFWorker, "getFullText");
      extract.mockResolvedValueOnce({ text: "Original PDF text", totalPages: 1 });
      extract.mockResolvedValue({ text: "Current PDF text", totalPages: 1 });
      try {
        const record = await f.manager.openItem(pdfA);
        const chat = await f.store.create(record);
        chat.draft = "First question";
        await f.manager.sendCurrent();
        stat.mockRejectedValue(new Error("Cannot stat file"));
        chat.draft = "Second question";
        await f.manager.sendCurrent();
        expect(extract).toHaveBeenCalledTimes(2);
        const reference = f.requests[1]?.messages.filter((m) => m.role === "system");
        expect(JSON.stringify(reference)).toContain("Current PDF text");
        expect(JSON.stringify(reference)).not.toContain("Original PDF text");
      } finally {
        await f.manager.shutdown();
      }
    }
  );

  it("ignores old Codex overrides on an API and isolates API overrides by endpoint", async () => {
    const settings = defaultPaperSettings("default-codex");
    const configured = { ...profile, model: settings.model };
    const f = fixture(undefined, undefined, {}, configured, () => settings);
    await f.manager.startup();
    try {
      await f.render(pdfA);
      const record = await f.manager.openItem(pdfA);
      const chat = await f.store.create(record);
      chat.model = "legacy-codex-model";
      chat.effort = "high";
      settings.provider = "compatible";
      settings.baseUrl = "https://api.deepseek.com";
      settings.model = configured.model = "deepseek-flash";
      settings.effort = "default";
      f.manager.settingsChanged();
      const picker = f.body.querySelector<HTMLSelectElement>('select[aria-label="模型"]');
      expect(picker?.value).toBe("deepseek-flash");
      chat.draft = "API question";
      await f.manager.sendCurrent();
      expect(f.requests[0]?.profile.model).toBe("deepseek-flash");
      expect(f.requests[0]?.paperOptions?.effort).toBe("default");
      if (!picker) throw new Error("Missing model picker");
      const option = document.createElement("option");
      option.value = option.textContent = "api-custom-model";
      picker.append(option);
      picker.value = option.value;
      picker.dispatchEvent(new Event("change"));
      await vi.waitFor(() => {
        expect(chat.modelScope).toBe("compatible:https://api.deepseek.com");
      });
      chat.draft = "Use API override";
      await f.manager.sendCurrent();
      expect(f.requests[1]?.profile.model).toBe("api-custom-model");
      settings.baseUrl = "https://another.example/v1";
      settings.model = configured.model = "other-model";
      f.manager.settingsChanged();
      expect(picker.value).toBe("other-model");
      chat.draft = "Other endpoint";
      await f.manager.sendCurrent();
      expect(f.requests[2]?.profile.model).toBe("other-model");
    } finally {
      await f.manager.shutdown();
    }
  });
  it("opens the current paper at the cited physical page, including after switching papers", async () => {
    const f = fixture();
    await f.manager.startup();
    try {
      for (const pdf of [pdfA, pdfB]) {
        await f.render(pdf);
        const record = await f.manager.openItem(pdf);
        const chat = await f.store.create(record);
        chat.messages.push({
          id: "answer",
          role: "assistant",
          content: "见原文 [p.2]",
          quotes: [],
          createdAt: "now"
        });
        f.manager.settingsChanged();
        f.body.querySelector<HTMLButtonElement>(".zotero-ai-paper-page-citation")?.click();
        await vi.waitFor(() => {
          expect(f.openPDF).toHaveBeenLastCalledWith(pdf.id, { pageIndex: 1 });
        });
      }
    } finally {
      await f.manager.shutdown();
    }
  });
  it("shows API chat controls, sends chat overrides and preserves the next draft while streaming", async () => {
    let finish!: () => void;
    const lastDelta = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const settings = { ...defaultPaperSettings("test-chat"), provider: "compatible" as const };
    const f = fixture(undefined, undefined, { lastDelta }, profile, () => settings);
    await f.manager.startup();
    await f.render(pdfA);
    const record = await f.manager.openItem(pdfA);
    const chat = await f.store.create(record);
    chat.model = "selected-model";
    chat.modelScope = `compatible:${settings.baseUrl}`;
    chat.effort = "medium";
    chat.draft = "First question";
    f.manager.settingsChanged();
    expect(f.body.querySelector<HTMLElement>(".zotero-ai-paper-chat-models")?.hidden).toBe(false);
    const sending = f.manager.sendCurrent();
    try {
      await vi.waitFor(() => {
        expect(f.requests).toHaveLength(1);
      });
      expect(f.requests[0]?.profile.model).toBe("selected-model");
      expect(f.requests[0]?.paperOptions?.effort).toBe("medium");
      const textarea = f.body.querySelector<HTMLTextAreaElement>("textarea");
      expect(textarea?.disabled).toBe(false);
      if (!textarea) throw new Error("Missing composer");
      textarea.value = "Next question";
      textarea.dispatchEvent(new Event("input"));
      expect(chat.draft).toBe("Next question");
      finish();
      await sending;
      expect(chat.draft).toBe("Next question");
      expect(textarea.value).toBe("Next question");
      expect(f.requests).toHaveLength(1);
    } finally {
      finish();
      await sending;
      await f.manager.shutdown();
    }
  });
  it("clears capability results on a model switch but not an effort change", async () => {
    const settings = defaultPaperSettings(profile.model),
      changed = vi.fn();
    const f = fixture(undefined, undefined, {}, profile, () => settings, changed);
    await f.manager.startup();
    await f.render(pdfA);
    const record = await f.manager.openItem(pdfA);
    await f.store.create(record);
    f.manager.settingsChanged();
    const picker = f.body.querySelector<HTMLSelectElement>('select[aria-label="模型"]');
    if (!picker) throw new Error("Missing model selector");
    picker.append(new Option("Other model", "other-model"));
    picker.value = "other-model";
    picker.dispatchEvent(new Event("change"));
    await vi.waitFor(() => {
      expect(changed).toHaveBeenCalledOnce();
    });
    const effort = f.body.querySelector<HTMLSelectElement>('select[aria-label="思考强度"]');
    if (!effort) throw new Error("Missing effort selector");
    effort.value = "default";
    effort.dispatchEvent(new Event("change"));
    expect(changed).toHaveBeenCalledOnce();
    await f.manager.shutdown();
  });
  it("keeps initial material after a failed first answer and uses new settings only for a new chat", async () => {
    const settings = defaultPaperSettings("test-chat"),
      failure = { value: true };
    const f = fixture(
      undefined,
      failure,
      {},
      { ...profile, baseUrl: "http://localhost:11400/codex" },
      () => settings
    );
    await f.manager.startup();
    await f.render(pdfA);
    const record = await f.manager.openItem(pdfA),
      chat = await f.store.create(record);
    chat.draft = "First question";
    await f.manager.sendCurrent();
    expect(chat.status).toBe("error");
    expect(f.requests[0]?.paperOptions?.initialPages).toBe(-1);
    settings.initialPages = 0;
    settings.reading = "text";
    failure.value = false;
    f.body.querySelector<HTMLButtonElement>('[data-action="retry-paper-reply"]')?.click();
    await vi.waitFor(() => {
      expect(chat.status).toBe("idle");
    });
    expect(chat.status).toBe("idle");
    expect(f.requests[1]?.paperOptions?.initialPages).toBe(-1);
    settings.initialPages = 4;
    chat.draft = "Follow up";
    await f.manager.sendCurrent();
    expect(f.requests[2]?.paperOptions?.initialPages).toBe(-1);
    const newChat = await f.store.create(record);
    newChat.draft = "New chat";
    await f.manager.sendCurrent();
    expect(f.requests[3]?.paperOptions?.initialPages).toBe(4);
    await f.manager.shutdown();
  });
  it("stops oversized history before sending without deleting saved messages", async () => {
    const f = fixture();
    await f.manager.startup();
    await f.render(pdfA);
    const record = await f.manager.openItem(pdfA),
      chat = await f.store.create(record);
    chat.messages.push({
      id: "old",
      role: "user",
      content: "x".repeat(90_001),
      quotes: [],
      createdAt: "2026-11-08T00:00:00.000Z"
    });
    chat.draft = "Continue";
    await f.manager.sendCurrent();
    expect(f.requests).toHaveLength(0);
    expect(chat.error).toContain("未删减记录");
    expect(chat.messages[0]?.content).toHaveLength(90_001);
    await f.manager.shutdown();
  });
  it("freezes initial material per chat while applying the next question allowance", async () => {
    const settings = defaultPaperSettings("test-chat");
    const f = fixture(
      undefined,
      undefined,
      {},
      { ...profile, baseUrl: "http://localhost:11400/codex" },
      () => settings
    );
    await f.manager.startup();
    await f.render(pdfA);
    const record = await f.manager.openItem(pdfA),
      chat = await f.store.create(record);
    chat.draft = "First question";
    await f.manager.sendCurrent();
    expect(f.requests[0]?.paperOptions?.readingMode).toBe("auto");
    expect(f.requests[0]?.paperOptions).toMatchObject({ initialPages: -1, pageBudget: 8 });
    settings.initialPages = 0;
    settings.pageBudget = 4;
    settings.reading = "text";
    settings.prompt = "Keep the answer brief.";
    f.manager.settingsChanged();
    chat.draft = "Follow up";
    await f.manager.sendCurrent();
    expect(f.requests[1]?.paperOptions).toMatchObject({
      readingMode: "text",
      globalPrompt: "Keep the answer brief.",
      initialPages: -1,
      pageBudget: 4
    });
    expect(f.requests[1]?.messages.some((m) => m.content.includes("First question"))).toBe(true);
    expect(chat).not.toHaveProperty("reading");
    expect(chat).not.toHaveProperty("readingMode");
    await f.manager.shutdown();
  });
  it("exposes preparation, model waiting, generation and stopping while requests are actually pending", async () => {
    const deferred = () => {
      let resolve!: () => void;
      const promise = new Promise<void>((done) => {
        resolve = done;
      });
      return { promise, resolve };
    };
    const pdf = deferred(),
      firstDelta = deferred(),
      lastDelta = deferred();
    const f = fixture(undefined, undefined, {
      pdf: pdf.promise,
      firstDelta: firstDelta.promise,
      lastDelta: lastDelta.promise
    });
    await f.manager.startup();
    await f.render(pdfA);
    const record = await f.manager.openItem(pdfA);
    const chat = await f.store.create(record);
    chat.draft = "Slow question";
    const request = f.manager.sendCurrent();
    await vi.waitFor(() => {
      expect(f.body.textContent).toContain("正在准备文章上下文");
    });
    pdf.resolve();
    await vi.waitFor(() => {
      expect(f.body.textContent).toContain("等待模型回复");
    });
    expect(chat.messages.at(-1)?.content).toBe("");
    firstDelta.resolve();
    await vi.waitFor(() => {
      expect(f.body.textContent).toContain("正在生成回复");
    });
    f.body.querySelector<HTMLButtonElement>('[data-action="stop-paper-progress"]')?.click();
    expect(f.body.textContent).toContain("正在停止");
    lastDelta.resolve();
    await request;
    expect(chat.status).toBe("interrupted");
    expect(chat.error).toBeNull();
    expect(f.body.textContent).not.toContain("现有记录已保存");
    expect(f.body.querySelector<HTMLTextAreaElement>("textarea")?.disabled).toBe(false);
    expect(f.body.querySelector(".zotero-ai-paper-chat-progress")).toBeNull();
    await f.manager.shutdown();
  });

  it("adds several passages to the existing chat and retains earlier answers", async () => {
    const f = fixture();
    await f.manager.startup();
    await f.render(pdfA);
    await f.quote("First passage", 0);
    const record = await f.manager.openItem(pdfA);
    const chat = f.store.findChat(record, record.activeChatId ?? "");
    chat.draft = "First question";
    await f.manager.sendCurrent();
    await f.quote("Second passage", 1);
    expect(record.chats).toHaveLength(1);
    expect(chat.messages).toHaveLength(2);
    expect(chat.pendingQuotes[0]?.text).toBe("Second passage");
    chat.draft = "Compare the passages";
    await f.manager.sendCurrent();
    expect(chat.messages).toHaveLength(4);
    expect(chat.messages[0]?.quotes[0]?.pageIndex).toBe(0);
    expect(chat.messages[2]?.quotes[0]?.pageIndex).toBe(1);
    expect(f.body.textContent).toContain("Saved answer 1.");
    expect(f.requests[1]?.messages.some((m) => m.content.includes("First question"))).toBe(true);
    await f.manager.shutdown();
  });

  it("adds an answer excerpt without sending or losing a draft, labels its origin and restores it", async () => {
    const f = fixture();
    await f.manager.startup();
    try {
      await f.render(pdfA);
      await f.quote("Paper evidence", 0);
      const record = await f.manager.openItem(pdfA);
      const chat = f.store.findChat(record, record.activeChatId ?? "");
      chat.draft = "First question";
      await f.manager.sendCurrent();
      const input = f.body.querySelector<HTMLTextAreaElement>("textarea");
      if (!input) throw new Error("Missing input");
      input.value = "Follow up";
      input.dispatchEvent(new Event("input"));
      const range = document.createRange();
      const body = f.body.querySelector('[data-role="assistant"] .zotero-ai-paper-chat-body');
      if (!body) throw new Error("Missing answer");
      range.selectNodeContents(body);
      range.getBoundingClientRect = () =>
        ({ left: 10, top: 100, right: 100, bottom: 120, width: 90, height: 20 }) as DOMRect;
      const rectSpy = vi
        .spyOn(HTMLElement.prototype, "getBoundingClientRect")
        .mockImplementation(function (this: HTMLElement) {
          return {
            left: 0,
            top: 0,
            right: 300,
            bottom: 500,
            width: 100,
            height: this.classList.contains("zotero-ai-paper-chat-selection") ? 30 : 500
          } as DOMRect;
        });
      document.getSelection()?.removeAllRanges();
      document.getSelection()?.addRange(range);
      document.dispatchEvent(new Event("selectionchange"));
      f.body.querySelector<HTMLButtonElement>('[data-action="quote-answer"]')?.click();
      await f.store.flush();
      await Promise.resolve();
      rectSpy.mockRestore();
      expect(chat.draft).toBe("Follow up");
      expect(chat.pendingQuotes).toEqual([
        {
          sourceMessageId: chat.messages[1]?.id,
          sourceRange: { start: 0, end: 15, text: "Saved answer 1." },
          text: "Saved answer 1.",
          attachmentKey: "",
          pageLabel: "",
          pageIndex: null
        }
      ]);
      expect(f.requests).toHaveLength(1);
      await f.manager.sendCurrent();
      const latest = f.requests[1]?.messages.at(-1)?.content;
      expect(latest).toContain("QUOTED EARLIER ASSISTANT RESPONSE (not paper evidence)");
      expect(latest).not.toContain("[p.");
      expect(latest).toContain("Follow up");
      expect(input.placeholder).toBe("Ask question");
      const fresh = createPaperChatStore({
        read: (key) => Promise.resolve(f.files.get(key) ?? null),
        write: () => Promise.resolve()
      });
      expect((await fresh.load(record.paper)).chats[0]?.messages[2]?.quotes).toEqual(
        chat.messages[2]?.quotes
      );
    } finally {
      vi.restoreAllMocks();
      await f.manager.shutdown();
    }
  });

  it("uses a stable per-paper chat ID and preserves the question ID when retrying", async () => {
    const f = fixture(
      undefined,
      { value: true },
      {},
      { ...profile, baseUrl: "http://127.0.0.1:11400/codex" }
    );
    await f.manager.startup();
    await f.render(pdfA);
    const record = await f.manager.openItem(pdfA);
    const chat = await f.store.create(record);
    chat.draft = "A question";
    await f.manager.sendCurrent();
    expect(f.requests[0]?.paperOptions?.requestId).toBe(chat.messages[0]?.id);
    expect(f.requests[0]?.correlationId).toBe(`paper-chat:1-PAPER001:${chat.id}`);
    f.failure.value = false;
    f.body.querySelector<HTMLButtonElement>('[data-action="retry-paper-reply"]')?.click();
    await vi.waitFor(() => {
      expect(f.requests).toHaveLength(2);
    });
    await vi.waitFor(() => {
      expect(chat.status).toBe("idle");
    });
    expect(f.requests[1]?.paperOptions?.requestId).toBe(f.requests[0]?.paperOptions?.requestId);
    chat.draft = "Another question";
    await f.manager.sendCurrent();
    expect(f.requests[2]?.paperOptions?.requestId).not.toBe(f.requests[0]?.paperOptions?.requestId);
    expect(f.requests[2]?.correlationId).toBe(f.requests[0]?.correlationId);
    await f.manager.shutdown();
  });

  it("provides full-paper context without a selection and keeps same-paper chats separate", async () => {
    const f = fixture();
    await f.manager.startup();
    await f.render(pdfA);
    const record = await f.manager.openItem(pdfA);
    const one = await f.store.create(record, "Methods");
    one.draft = "What does page two say?";
    await f.manager.sendCurrent();
    const two = await f.store.create(record, "Results");
    two.draft = "What does page two say?";
    await f.manager.sendCurrent();
    expect(f.requests[0]?.messages.map((m) => m.content).join("\n")).toContain(
      "Unique full-paper fact 197"
    );
    expect(f.requests[0]?.correlationId).not.toBe(f.requests[1]?.correlationId);
    expect(f.requests[1]?.messages.map((m) => m.content).join("\n")).not.toContain(
      "Saved answer 1"
    );
    expect(one.messages).toHaveLength(2);
    expect(two.messages).toHaveLength(2);
    await f.manager.shutdown();
  });

  it("switches papers and restores their chat list and selected chat after restart", async () => {
    const f = fixture();
    await f.manager.startup();
    await f.render(pdfA);
    const a = await f.manager.openItem(pdfA);
    const chatA = await f.store.create(a, "A discussion");
    chatA.draft = "A question";
    await f.manager.sendCurrent();
    await f.render(pdfB);
    const b = await f.manager.openItem(pdfB);
    const chatB = await f.store.create(b, "B discussion");
    chatB.draft = "B question";
    await f.manager.sendCurrent();
    expect(f.requests[1]?.messages.map((m) => m.content).join("\n")).not.toContain(
      "Unique full-paper fact 197"
    );
    await f.render(pdfA);
    expect(f.body.textContent).toContain("A discussion");
    expect(f.body.textContent).not.toContain("B discussion");
    await f.manager.shutdown();
    const restored = fixture(f.files);
    await restored.manager.startup();
    await restored.render(pdfA);
    expect(restored.body.textContent).toContain("Saved answer 1");
    const restoredA = await restored.manager.openItem(pdfA);
    expect(restoredA.activeChatId).toBe(chatA.id);
    restored.store.findChat(restoredA, chatA.id).draft = "Continue our earlier question";
    await restored.manager.sendCurrent();
    expect(restored.requests[0]?.messages.map((m) => m.content).join("\n")).toContain(
      "Saved answer 1"
    );
    await restored.manager.shutdown();
  });

  it("preserves the next draft typed before the submitted question finishes saving", async () => {
    const f = fixture();
    await f.manager.startup();
    const record = await f.manager.openItem(pdfA);
    const chat = await f.store.create(record);
    chat.draft = "First question";
    const sending = f.manager.sendCurrent();
    expect(chat.draft).toBe("");
    chat.draft = "Next question";
    await sending;
    expect(chat.messages[0]?.content).toBe("First question");
    expect(chat.draft).toBe("Next question");
    await f.manager.shutdown();
  });
  it("does not submit twice when Enter and send are pressed before the first save finishes", async () => {
    const f = fixture();
    await f.manager.startup();
    const record = await f.manager.openItem(pdfA);
    const chat = await f.store.create(record);
    chat.draft = "One question";
    await Promise.all([f.manager.sendCurrent(), f.manager.sendCurrent()]);
    expect(f.requests).toHaveLength(1);
    expect(chat.messages).toHaveLength(2);
    await f.manager.shutdown();
  });

  it("regenerates without duplicating the question, preserves old answers and draft, and retries the same generation", async () => {
    const f = fixture(
      undefined,
      undefined,
      {},
      { ...profile, baseUrl: "http://127.0.0.1:11400/codex" }
    );
    await f.manager.startup();
    await f.render(pdfA);
    await f.quote("Evidence", 0);
    const record = await f.manager.openItem(pdfA);
    const chat = f.store.findChat(record, record.activeChatId ?? "");
    chat.draft = "Explain";
    await f.manager.sendCurrent();
    const old = chat.messages[1];
    if (!old) throw new Error("Missing first answer");
    chat.draft = "Unsent follow-up";
    await f.quote("Unsent quote", 1);
    f.failure.value = true;
    f.body.querySelector<HTMLButtonElement>('[data-action="regenerate-paper-reply"]')?.click();
    await vi.waitFor(() => {
      expect(chat.status).toBe("error");
    });
    expect(chat.messages).toContain(old);
    expect(old.content).toBe("Saved answer 1.");
    expect(f.requests[1]?.paperOptions?.replacesRequestId).toBe(
      f.requests[0]?.paperOptions?.requestId
    );
    expect(f.requests[1]?.paperOptions?.requestId).not.toBe(f.requests[0]?.paperOptions?.requestId);
    expect(f.requests[1]?.messages.at(-1)?.role).toBe("user");
    expect(f.requests[1]?.messages.some((m) => m.content.includes("Saved answer 1"))).toBe(false);
    f.failure.value = false;
    f.body.querySelector<HTMLButtonElement>('[data-action="retry-paper-reply"]')?.click();
    await vi.waitFor(() => {
      expect(chat.status).toBe("idle");
    });
    expect(chat.messages.filter((m) => m.role === "user")).toHaveLength(1);
    expect(chat.messages).toContain(old);
    expect(old.superseded).toBe(true);
    expect(chat.messages.at(-1)?.content).toBe("Saved answer 3.");
    expect(f.requests[2]?.paperOptions).toEqual(f.requests[1]?.paperOptions);
    expect(chat.draft).toBe("Unsent follow-up");
    expect(chat.pendingQuotes[0]?.text).toBe("Unsent quote");
    await f.manager.sendCurrent();
    expect(f.requests[3]?.messages.some((m) => m.content.includes("Saved answer 1"))).toBe(false);
    expect(f.requests[3]?.messages.some((m) => m.content.includes("Saved answer 3"))).toBe(true);
    expect(f.requests[3]?.paperOptions?.replacesRequestId).toBeUndefined();
    const reloaded = await createPaperChatStore({
      read: (key) => Promise.resolve(f.files.get(key) ?? null),
      write: () => Promise.resolve()
    }).load(record.paper);
    expect(reloaded.chats[0]?.messages.find((m) => m.id === old.id)?.superseded).toBe(true);
    await f.manager.shutdown();
  });

  it("preserves the question and references when the backend fails and allows retry", async () => {
    const f = fixture(undefined, { value: true });
    await f.manager.startup();
    await f.render(pdfA);
    await f.quote("Important evidence", 0);
    const record = await f.manager.openItem(pdfA);
    const chat = f.store.findChat(record, record.activeChatId ?? "");
    chat.draft = "Explain this evidence";
    await f.manager.sendCurrent();
    expect(chat.status).toBe("error");
    expect(chat.messages[0]?.quotes[0]?.text).toBe("Important evidence");
    expect(f.body.textContent).toContain("Temporary backend failure");
    f.failure.value = false;
    f.body.querySelector<HTMLButtonElement>('[data-action="retry-paper-reply"]')?.click();
    await vi.waitFor(() => {
      expect(chat.status).toBe("idle");
    });
    expect(chat.messages.filter((m) => m.role === "user")).toHaveLength(1);
    expect(chat.messages.at(-1)?.content).toBe("Saved answer 2.");
    await f.manager.shutdown();
  });
});

it("sends image-only questions, retains images for retry and omits them on follow-up", async () => {
  const f = fixture(
    undefined,
    { value: true },
    {},
    { ...profile, baseUrl: "http://localhost:11400/codex" }
  );
  await f.manager.startup();
  await f.render(pdfA);
  const record = await f.manager.openItem(pdfA),
    chat = await f.store.create(record);
  const image = { id: "image-1", dataUrl: "data:image/png;base64,iVBORw0KGgo=" };
  chat.pendingImages = [image];
  await f.manager.sendCurrent();
  expect(f.requests[0]?.paperOptions?.images).toEqual([image.dataUrl]);
  expect(chat.messages[0]?.images).toEqual([image]);
  expect(chat.pendingImages).toEqual([]);
  expect(chat.status).toBe("error");
  f.failure.value = false;
  f.body.querySelector<HTMLButtonElement>('[data-action="retry-paper-reply"]')?.click();
  await vi.waitFor(() => {
    expect(chat.status).toBe("idle");
  });
  expect(f.requests[1]?.paperOptions?.images).toEqual([image.dataUrl]);
  chat.draft = "Why?";
  await f.manager.sendCurrent();
  expect(f.requests[2]?.paperOptions?.images).toEqual([]);
  await f.manager.shutdown();
});

it("sends reordered screenshots in the same order as the saved user message", async () => {
  const f = fixture(
    undefined,
    undefined,
    {},
    { ...profile, baseUrl: "http://localhost:11400/codex" }
  );
  await f.manager.startup();
  await f.render(pdfA);
  const record = await f.manager.openItem(pdfA),
    chat = await f.store.create(record);
  const a = { id: "a", dataUrl: "data:image/png;base64,iVBORw0KGgo=" },
    b = { id: "b", dataUrl: "data:image/jpeg;base64,/9j/AA==" };
  chat.pendingImages = [a, b];
  await f.store.moveImage(record, chat.id, "b", "a");
  await f.manager.sendCurrent();
  expect(f.requests[0]?.paperOptions?.images).toEqual([b.dataUrl, a.dataUrl]);
  expect(chat.messages[0]?.images).toEqual([b, a]);
  await f.manager.shutdown();
});
