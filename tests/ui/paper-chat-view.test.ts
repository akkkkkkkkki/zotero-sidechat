/* @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPaperChatStore } from "../../src/conversation/paper-chat-store.js";
import * as images from "../../src/conversation/paper-image.js";
import { createPaperChatView } from "../../src/ui/paper-chat-view.js";
const disposers: (() => void)[] = [];

async function fixture() {
  const store = createPaperChatStore({
    read: () => Promise.resolve(null),
    write: () => Promise.resolve()
  });
  const record = await store.load({ libraryID: 1, itemKey: "PAPER001", title: "A paper" });
  const chat = await store.create(record);
  const actions = {
    openSettings: vi.fn(),
    addImages: vi.fn(() => Promise.resolve()),
    removeImage: vi.fn(),
    moveImage: vi.fn(() => Promise.resolve()),
    create: vi.fn(),
    select: vi.fn(),
    rename: vi.fn(),
    remove: vi.fn(() => Promise.resolve()),
    draft: vi.fn(),
    send: vi.fn(),
    retry: vi.fn(),
    regenerate: vi.fn(),
    stop: vi.fn(),
    removeQuote: vi.fn(),
    jump: vi.fn(),
    jumpPage: vi.fn()
  };
  const view = createPaperChatView(document, actions);
  disposers.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  view.update(record);
  return { view, record, chat, actions };
}
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("paper-chat composer interactions", () => {
  it("hides legacy manual-stop notices while retaining actual errors", async () => {
    const f = await fixture();
    f.chat.status = "interrupted";
    f.chat.error = "回复已停止；现有记录已保存。";
    f.view.update(f.record);
    const status = f.view.root.querySelector<HTMLElement>(".zotero-ai-paper-chat-status");
    expect(status?.hidden).toBe(true);
    f.chat.status = "error";
    f.chat.error = "连接失败";
    f.view.update(f.record);
    expect(status?.hidden).toBe(false);
    expect(status?.textContent).toBe("连接失败");
  });
  it("keeps the old model until the conflict action is chosen and discards the prompt when changing chats", async () => {
    const f = await fixture();
    f.view.dispose();
    const configure = vi.fn();
    const view = createPaperChatView(
      document,
      {
        ...f.actions,
        configure,
        listModels: () =>
          Promise.resolve([
            { id: "vision", name: "Vision", efforts: [], defaultEffort: "default", vision: true },
            { id: "text", name: "Text", efforts: [], defaultEffort: "default", vision: false }
          ]),
        modelInput: (model) => (model === "text" ? "no" : "yes"),
        readingNeedsImages: () => true
      },
      { defaultModel: "vision", modelControls: true }
    );
    disposers.push(() => {
      view.dispose();
    });
    document.body.append(view.root);
    f.chat.draft = "Keep my draft";
    view.update(f.record);
    const picker = view.root.querySelector<HTMLSelectElement>('select[aria-label="模型"]');
    if (!picker) throw new Error("Missing picker");
    await vi.waitFor(() => {
      expect(picker.options.length).toBe(2);
    });
    const choose = () => {
      picker.value = "text";
      picker.dispatchEvent(new Event("change"));
    };
    choose();
    expect(configure).not.toHaveBeenCalled();
    expect(picker.value).toBe("vision");
    view.textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(f.actions.send).not.toHaveBeenCalled();
    view.root
      .querySelector<HTMLButtonElement>('[data-action="paper-model-switch-cancel"]')
      ?.click();
    expect(configure).not.toHaveBeenCalled();
    expect(view.textarea.value).toBe("Keep my draft");
    choose();
    view.root.querySelector<HTMLButtonElement>('[data-action="paper-model-text-only"]')?.click();
    expect(configure).toHaveBeenCalledWith("text", "default", "text");
    f.record.activeChatId = null;
    view.update(f.record);
    expect(
      view.root.querySelector<HTMLElement>(".zotero-ai-paper-chat-model-conflict")?.hidden
    ).toBe(true);
  });
  it("links old and streamed page citations without changing source text, code, math or links", async () => {
    const { view, record, chat, actions } = await fixture();
    const source =
      "原文 [p.4][p.4] 和 [p.2][p.6]。`[p.8]` [p.9](https://example.com) \\(x+[p.7]\\) [p.0] [p.-1] [p.999999999999999999999]";
    chat.messages.push({
      id: "old-answer",
      role: "assistant",
      content: source,
      quotes: [],
      createdAt: "now"
    });
    view.update(record);
    const citations = () =>
      Array.from(view.root.querySelectorAll<HTMLButtonElement>(".zotero-ai-paper-page-citation"));
    expect(citations().map((b) => b.dataset.page)).toEqual(["4", "2", "6"]);
    citations()[0]?.click();
    expect(actions.jumpPage).toHaveBeenCalledWith(4);
    expect(chat.messages[0]?.content).toBe(source);
    expect(view.root.querySelector("code")?.textContent).toBe("[p.8]");
    const answer = chat.messages[0];
    if (!answer) throw new Error("Missing answer");
    answer.content += " 正在引用 [p.";
    view.update(record);
    expect(citations()).toHaveLength(3);
    answer.content += "10]";
    view.update(record);
    expect(citations().at(-1)?.textContent).toBe("第 10 页 ↗");
    citations().at(-1)?.click();
    expect(actions.jumpPage).toHaveBeenLastCalledWith(10);
  });
  it("copies raw message content including math, and reports clipboard failure", async () => {
    const { view, record, chat } = await fixture();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: { writeText }
    });
    chat.messages.push({
      id: "a",
      role: "assistant",
      content: "**Formula** \\(x^2\\)",
      quotes: [],
      createdAt: "now"
    });
    view.update(record);
    view.root.querySelector<HTMLButtonElement>('[data-action="copy-paper-message"]')?.click();
    await vi.waitFor(() => {
      expect(
        view.root.querySelector('[data-action="copy-paper-message"]')?.getAttribute("aria-label")
      ).toBe("已复制");
      expect(view.root.textContent).not.toContain("已复制");
    });
    expect(writeText).toHaveBeenCalledWith(chat.messages[0]?.content);
    writeText.mockRejectedValueOnce(new Error("denied"));
    view.root.querySelector<HTMLButtonElement>('[data-action="copy-paper-message"]')?.click();
    await vi.waitFor(() => {
      expect(view.root.textContent).toContain("复制失败");
    });
    Reflect.deleteProperty(window.navigator, "clipboard");
  });

  it("shows retry on unanswered questions, regenerate on only the latest answer, and hides both while streaming", async () => {
    const { view, record, chat, actions } = await fixture();
    chat.messages.push({
      id: "q",
      role: "user",
      content: "Question",
      quotes: [],
      createdAt: "now"
    });
    view.update(record);
    view.root.querySelector<HTMLButtonElement>('[data-action="retry-paper-reply"]')?.click();
    expect(actions.retry).toHaveBeenCalledOnce();
    chat.messages.push({
      id: "a",
      role: "assistant",
      content: "Answer",
      quotes: [],
      createdAt: "now"
    });
    view.update(record);
    expect(view.root.querySelector('[data-action="retry-paper-reply"]')).toBeNull();
    view.root.querySelector<HTMLButtonElement>('[data-action="regenerate-paper-reply"]')?.click();
    expect(actions.regenerate).toHaveBeenCalledOnce();
    chat.status = "streaming";
    view.update(record);
    expect(
      view.root.querySelector(
        '[data-action="retry-paper-reply"], [data-action="regenerate-paper-reply"]'
      )
    ).toBeNull();
    chat.status = "error";
    view.update(record);
    expect(
      view.root.querySelector('[data-role="user"] [data-action="retry-paper-reply"]')
    ).not.toBeNull();
    expect(view.root.querySelector('[data-action="regenerate-paper-reply"]')).toBeNull();
  });

  it("shows immediate waiting feedback, a real elapsed clock and a working stop action", async () => {
    vi.useFakeTimers();
    const { view, record, chat, actions } = await fixture();
    chat.status = "streaming";
    const progress = { phase: "waiting" as const, startedAt: Date.now() };
    view.update(record, "", "", progress);
    expect(view.root.textContent).toContain("等待模型回复");
    vi.advanceTimersByTime(2000);
    expect(view.root.textContent).toContain("已用时 2 秒");
    view.root.querySelector<HTMLButtonElement>('[data-action="stop-paper-progress"]')?.click();
    expect(actions.stop).toHaveBeenCalledOnce();
    chat.status = "idle";
    view.update(record);
    expect(view.root.querySelector(".zotero-ai-paper-chat-progress")).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not send while the Chinese input method is composing or on Shift+Enter", async () => {
    const { view, record, chat, actions } = await fixture();
    chat.draft = "问题";
    view.update(record);
    view.textarea.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true })
    );
    view.textarea.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true })
    );
    expect(actions.send).not.toHaveBeenCalled();
    view.textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(actions.send).toHaveBeenCalledOnce();
  });

  it("removes a quote inside the composer without submitting the question", async () => {
    const { view, record, chat, actions } = await fixture();
    chat.pendingQuotes.push({
      text: "Quoted evidence",
      attachmentKey: "PDF00001",
      pageLabel: "2",
      pageIndex: 1
    });
    chat.draft = "A question";
    view.update(record);
    view.root.querySelector<HTMLButtonElement>('[data-action="remove-paper-quote"]')?.click();
    expect(actions.removeQuote).toHaveBeenCalledWith(0);
    expect(actions.send).not.toHaveBeenCalled();
    view.root.querySelector<HTMLButtonElement>('[data-action="jump-paper-quote"]')?.click();
    expect(actions.jump).toHaveBeenCalledWith(chat.pendingQuotes[0]);
    expect(actions.send).not.toHaveBeenCalled();
  });

  it("keeps draft focus on history updates and clears the submitted question during streaming", async () => {
    const { view, record, chat } = await fixture();
    view.textarea.focus();
    view.textarea.value = "正在写的问题";
    view.update(record);
    expect(document.activeElement).toBe(view.textarea);
    expect(view.textarea.value).toBe("正在写的问题");
    chat.draft = "";
    chat.status = "streaming";
    view.update(record);
    expect(view.textarea.value).toBe("");
    expect(view.textarea.disabled).toBe(false);
  });

  it("allows drafting during a reply but blocks Enter and submit until the reply finishes", async () => {
    const { view, record, chat, actions } = await fixture();
    chat.status = "streaming";
    view.update(record);
    actions.draft.mockImplementation((text: string) => {
      chat.draft = text;
      view.update(record);
    });
    view.textarea.focus();
    view.textarea.value = "下一条问题";
    view.textarea.dispatchEvent(new Event("input"));
    view.update(record);
    expect(view.textarea.value).toBe("下一条问题");
    expect(view.textarea.disabled).toBe(false);
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    view.textarea.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    view.root.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(actions.send).not.toHaveBeenCalled();
    expect(
      view.root.querySelector<HTMLButtonElement>('[data-action="send-paper-question"]')?.disabled
    ).toBe(true);
    const newline = new KeyboardEvent("keydown", {
      key: "Enter",
      shiftKey: true,
      cancelable: true
    });
    view.textarea.dispatchEvent(newline);
    expect(newline.defaultPrevented).toBe(false);
    view.root.querySelector<HTMLButtonElement>('[data-action="stop-paper-reply"]')?.click();
    expect(actions.stop).toHaveBeenCalledOnce();
    chat.status = "idle";
    view.update(record);
    expect(view.textarea.value).toBe("下一条问题");
    view.textarea.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
    );
    expect(actions.send).toHaveBeenCalledOnce();
  });

  it("supports keyboard rename and keeps saving failures visible", async () => {
    const { view, record, actions } = await fixture();
    view.root.querySelector<HTMLButtonElement>('[data-action="rename-paper-chat"]')?.click();
    const input = view.root.querySelector<HTMLInputElement>(".zotero-ai-paper-chat-rename input");
    if (!input) throw new Error("Rename input missing");
    input.value = "Methods discussion";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(actions.rename).toHaveBeenCalledWith("Methods discussion");
    expect(input.hidden).toBe(true);
    view.root.querySelector<HTMLButtonElement>('[data-action="rename-paper-chat"]')?.click();
    expect(input.closest(".zotero-ai-paper-chat-toolbar")).not.toBeNull();
    expect(
      view.root.querySelector<HTMLSelectElement>('select[aria-label="切换当前文章的对话"]')?.hidden
    ).toBe(true);
    input.value = "Cancelled title";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(actions.rename).toHaveBeenCalledTimes(1);
    expect(input.hidden).toBe(true);
    expect(
      view.root.querySelector<HTMLSelectElement>('select[aria-label="切换当前文章的对话"]')?.hidden
    ).toBe(false);
    view.update(record, "已读取当前 PDF 正文（12 页）。聊天自动保存到本地。", "Disk full");
    const status = view.root.querySelector<HTMLElement>(".zotero-ai-paper-chat-status");
    expect(status?.hidden).toBe(false);
    expect(status?.textContent).toBe("Disk full");
    expect(status?.getAttribute("role")).toBe("alert");
  });
});

describe("paper model controls", () => {
  it("loads account capabilities and changes model and effort without losing the draft", async () => {
    const f = await fixture();
    const configure = vi.fn();
    const view = createPaperChatView(
      document,
      {
        ...f.actions,
        configure,
        listModels: () =>
          Promise.resolve([
            {
              id: "gpt-5.5",
              name: "GPT-5.5",
              efforts: ["medium", "high"],
              defaultEffort: "medium",
              vision: true
            },
            {
              id: "test-vision",
              name: "Vision",
              efforts: ["low", "medium"],
              defaultEffort: "medium",
              vision: true
            }
          ])
      },
      { modelControls: true, defaultModel: "gpt-5.5" }
    );
    disposers.push(() => {
      view.dispose();
    });
    document.body.append(view.root);
    f.chat.draft = "Keep this question";
    view.update(f.record);
    await Promise.resolve();
    const model = view.root.querySelector<HTMLSelectElement>('select[aria-label="模型"]');
    const effort = view.root.querySelector<HTMLSelectElement>('select[aria-label="思考强度"]');
    if (!model || !effort) throw new Error("Missing model controls");
    model.value = "test-vision";
    model.dispatchEvent(new Event("change"));
    expect(configure).toHaveBeenLastCalledWith("test-vision", "default");
    effort.value = "low";
    effort.dispatchEvent(new Event("change"));
    expect(configure).toHaveBeenLastCalledWith("test-vision", "low");
    expect(view.textarea.value).toBe("Keep this question");
    f.chat.model = "test-vision";
    f.chat.effort = "low";
    f.chat.status = "streaming";
    view.update(f.record);
    expect(model.disabled).toBe(false);
    expect(effort.disabled).toBe(false);
    effort.value = "medium";
    effort.dispatchEvent(new Event("change"));
    expect(configure).toHaveBeenLastCalledWith("test-vision", "medium");
    expect(
      view.root.querySelector<HTMLButtonElement>('[data-action="send-paper-question"]')?.disabled
    ).toBe(true);
  });
});

const screenshot = { id: "image-1", dataUrl: "data:image/png;base64,iVBORw0KGgo=" };
function paste(view: ReturnType<typeof createPaperChatView>, count = 1) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      items: Array.from({ length: count }, () => ({
        kind: "file",
        type: "image/png",
        getAsFile: () => new File(["png"], "clip.png", { type: "image/png" })
      }))
    }
  });
  view.textarea.dispatchEvent(event);
  return event;
}
it("binds a delayed paste to its original chat and blocks send during decoding", async () => {
  const f = await fixture();
  let resolve!: (value: images.PaperImage) => void;
  vi.spyOn(images, "preparePaperImage").mockReturnValue(
    new Promise((done) => {
      resolve = done;
    })
  );
  expect(paste(f.view).defaultPrevented).toBe(true);
  f.view.textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  expect(f.actions.send).not.toHaveBeenCalled();
  f.record.activeChatId = null;
  f.view.update(f.record);
  resolve(screenshot);
  await vi.waitFor(() => {
    expect(f.actions.addImages).toHaveBeenCalledWith(f.chat.id, [screenshot]);
  });
});
it("shows removable thumbnails, enables image-only send and caps images", async () => {
  const f = await fixture();
  f.chat.pendingImages = [screenshot];
  f.view.update(f.record);
  expect(
    f.view.root.querySelector<HTMLImageElement>(".zotero-ai-paper-chat-composer img")?.src
  ).toBe(screenshot.dataUrl);
  expect(
    f.view.root.querySelector<HTMLButtonElement>('[data-action="send-paper-question"]')?.disabled
  ).toBe(false);
  f.view.root.querySelector<HTMLButtonElement>('[data-action="remove-paper-image"]')?.click();
  expect(f.actions.removeImage).toHaveBeenCalledWith(screenshot.id);
  paste(f.view, 3);
  expect(f.view.root.textContent).toContain("最多添加 3 张");
  expect(f.actions.addImages).not.toHaveBeenCalled();
});
it("ignores a decode that completes after the view was disposed", async () => {
  const f = await fixture();
  let resolve!: (value: images.PaperImage) => void;
  vi.spyOn(images, "preparePaperImage").mockReturnValue(
    new Promise((done) => {
      resolve = done;
    })
  );
  paste(f.view);
  f.view.dispose();
  resolve(screenshot);
  await new Promise((done) => setTimeout(done, 0));
  expect(f.actions.addImages).not.toHaveBeenCalled();
});

describe("delete conversation confirmation", () => {
  function mockDialog() {
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = true;
        }
      },
      close: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = false;
        }
      }
    });
    disposers.push(() => {
      Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
      Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
    });
  }
  it("cancels without deleting and confirms only the named conversation", async () => {
    mockDialog();
    const { view, chat, actions } = await fixture();
    const click = (action: string) =>
      view.root.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)?.click();
    click("delete-paper-chat");
    expect(view.root.querySelector("dialog")?.textContent).toContain(chat.title);
    expect(document.activeElement?.textContent).toBe("取消");
    expect(actions.remove).not.toHaveBeenCalled();
    click("cancel-delete-paper-chat");
    expect(view.root.querySelector("dialog")).toBeNull();
    expect(actions.remove).not.toHaveBeenCalled();
    click("delete-paper-chat");
    click("confirm-delete-paper-chat");
    click("confirm-delete-paper-chat");
    await vi.waitFor(() => {
      expect(view.root.querySelector("dialog")).toBeNull();
    });
    expect(actions.remove).toHaveBeenCalledExactlyOnceWith(chat.id);
  });
  it("retains the confirmation with an error when saving fails; disables deletion while streaming or empty", async () => {
    mockDialog();
    const { view, record, chat, actions } = await fixture();
    actions.remove.mockRejectedValueOnce(new Error("Disk full"));
    const remove = view.root.querySelector<HTMLButtonElement>('[data-action="delete-paper-chat"]');
    if (!remove) throw new Error("Missing delete button");
    remove.click();
    view.root
      .querySelector<HTMLButtonElement>('[data-action="confirm-delete-paper-chat"]')
      ?.click();
    await vi.waitFor(() => {
      expect(view.root.querySelector("dialog [role=alert]")?.textContent).toContain("Disk full");
    });
    view.root.querySelector<HTMLButtonElement>('[data-action="cancel-delete-paper-chat"]')?.click();
    chat.status = "streaming";
    view.update(record);
    expect(remove.disabled).toBe(true);
    record.chats = [];
    record.activeChatId = null;
    view.update(record);
    expect(remove.disabled).toBe(true);
  });
});

it("numbers draft and sent images, supports drag and keyboard reordering, and locks sent cards", async () => {
  const { view, record, chat, actions } = await fixture();
  const images = ["a", "b", "c"].map((id) => ({
    id,
    dataUrl: "data:image/png;base64,iVBORw0KGgo="
  }));
  chat.pendingImages = images;
  view.update(record);
  const cards = () =>
    Array.from(
      view.root.querySelectorAll<HTMLElement>(".zotero-ai-paper-chat-composer [data-image-id]")
    );
  expect(cards().map((node) => node.querySelector("img")?.alt)).toEqual([
    "Fig. 1",
    "Fig. 2",
    "Fig. 3"
  ]);
  expect(cards().every((node) => node.draggable)).toBe(true);
  cards()[0]?.dispatchEvent(new Event("dragstart", { bubbles: true }));
  const drop = new Event("drop", { bubbles: true, cancelable: true });
  cards()[2]?.dispatchEvent(drop);
  expect(drop.defaultPrevented).toBe(true);
  expect(actions.moveImage).toHaveBeenCalledWith(chat.id, "a", "c");
  await vi.waitFor(() => {
    expect(document.activeElement).toBe(cards()[0]);
  });
  cards()[1]?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", altKey: true, bubbles: true })
  );
  expect(actions.moveImage).toHaveBeenLastCalledWith(chat.id, "b", "a");
  chat.pendingImages = [images[2], images[0], images[1]].filter(
    (image): image is NonNullable<typeof image> => Boolean(image)
  );
  chat.messages.push({
    id: "q",
    role: "user",
    content: "Compare",
    quotes: [],
    createdAt: "now",
    images: chat.pendingImages
  });
  chat.status = "streaming";
  view.update(record);
  expect(cards().map((node) => node.dataset.imageId)).toEqual(["c", "a", "b"]);
  expect(cards().every((node) => !node.draggable)).toBe(true);
  const sent = Array.from(
    view.root.querySelectorAll<HTMLElement>(".zotero-ai-paper-chat-message [data-image-id]")
  );
  expect(sent.map((node) => node.querySelector("img")?.alt)).toEqual([
    "Fig. 1",
    "Fig. 2",
    "Fig. 3"
  ]);
  expect(sent.every((node) => !node.draggable)).toBe(true);
});

it("opens more settings from the composer menu without submitting the draft", async () => {
  const { view, actions } = await fixture();
  const button = view.root.querySelector<HTMLButtonElement>('[data-action="open-paper-settings"]');
  if (!button) throw new Error("Missing settings button");
  const menu = button.closest("details");
  if (!menu) throw new Error("Missing more menu");
  expect(menu.hidden).toBe(false);
  expect(menu.open).toBe(false);
  expect(button.textContent).toBe("更多设置");
  menu.open = true;
  expect(button.hidden).toBe(false);
  button.click();
  expect(menu.open).toBe(false);
  expect(actions.openSettings).toHaveBeenCalledOnce();
  expect(actions.send).not.toHaveBeenCalled();
});
