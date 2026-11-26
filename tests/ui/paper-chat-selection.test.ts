/* @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAnswerSelection } from "../../src/ui/paper-chat-selection.js";
import { renderPaperMarkdown } from "../../src/ui/paper-chat-math.js";
import { linkPaperPages } from "../../src/ui/paper-page-citations.js";

const disposers: (() => void)[] = [];
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  document.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});
function fixture() {
  const root = document.createElement("div");
  const messages = document.createElement("div");
  root.append(messages);
  document.body.append(root);
  const add = vi.fn();
  const note = vi.fn(),
    copy = vi.fn();
  const helper = createAnswerSelection(root, messages, add, { note, copy });
  disposers.push(() => {
    helper.dispose();
  });
  const rect = (x: number, y: number, width: number, height: number): DOMRect => ({
    x,
    y,
    width,
    height,
    left: x,
    top: y,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({})
  });
  Object.defineProperty(Range.prototype, "getBoundingClientRect", {
    configurable: true,
    writable: true,
    value: () => rect(220, 65, 60, 20)
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement
  ) {
    return this.classList.contains("zotero-ai-paper-chat-selection")
      ? rect(0, 0, 110, 32)
      : rect(10, 40, 280, 400);
  });
  const message = (id: string, role = "assistant", text = "**架构**：masked convolution。") => {
    const row = document.createElement("div");
    row.className = "zotero-ai-paper-chat-message";
    row.dataset.role = role;
    row.dataset.messageId = id;
    const body = document.createElement("div");
    body.className = "zotero-ai-paper-chat-body";
    renderPaperMarkdown(body, text);
    row.append(body);
    messages.append(row);
    return body;
  };
  const select = (body: Node) => {
    const range = document.createRange();
    range.selectNodeContents(body);
    range.getBoundingClientRect = () => rect(220, 65, 60, 20);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
    return range;
  };
  const button = root.querySelector<HTMLButtonElement>("button");
  if (!button) throw new Error("Missing quote button");
  return { root, messages, add, note, copy, helper, message, select, button };
}
describe("answer selection action", () => {
  it.each(["note-answer", "quote-answer"])(
    "accepts Gecko's split math selection for %s",
    (action) => {
      const f = fixture();
      const body = f.message("a1", "assistant", String.raw`文字 $p$ 和 $n$，力矩 $p \times f$。`);
      const whole = f.select(body);
      const ranges: Range[] = [];
      let start = whole.cloneRange();
      for (const mathml of Array.from(body.querySelectorAll(".katex-mathml"))) {
        start.setEndBefore(mathml);
        ranges.push(start);
        start = whole.cloneRange();
        start.setStartAfter(mathml);
      }
      ranges.push(start);
      const nativeSelection = document.getSelection();
      vi.spyOn(document, "getSelection").mockReturnValue({
        isCollapsed: false,
        rangeCount: ranges.length,
        getRangeAt: (i: number) => ranges[i],
        removeAllRanges: () => nativeSelection?.removeAllRanges()
      } as unknown as Selection);
      document.dispatchEvent(new Event("selectionchange"));
      const button = f.root.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
      expect(button?.hidden).toBe(false);
      button?.click();
      const calls = action === "note-answer" ? f.note.mock.calls : f.add.mock.calls;
      expect(calls[0]?.[1]).toBe(String.raw`文字 $p$ 和 $n$，力矩 $p \times f$。`);
    }
  );
  it("does not merge disjoint selections over unselected prose", () => {
    const f = fixture();
    const body = f.message("a1", "assistant", "selected OMIT selected");
    const whole = f.select(body);
    const text = body.querySelector("p")?.firstChild;
    if (!text) throw new Error("Missing text");
    const a = whole.cloneRange(),
      b = whole.cloneRange();
    a.setStart(text, 0);
    a.setEnd(text, 8);
    b.setStart(text, 14);
    b.setEnd(text, 22);
    vi.spyOn(document, "getSelection").mockReturnValue({
      isCollapsed: false,
      rangeCount: 2,
      removeAllRanges: vi.fn(),
      getRangeAt: (i: number) => [a, b][i]
    } as unknown as Selection);
    document.dispatchEvent(new Event("selectionchange"));
    expect(f.button.hidden).toBe(true);
  });
  it("captures formatted text, keeps the button inside a narrow pane and sends only on click", () => {
    const f = fixture();
    f.select(f.message("a1"));
    expect(f.button.hidden).toBe(false);
    expect(parseFloat(f.button.parentElement?.style.left ?? "")).toBeLessThanOrEqual(174);
    expect(f.add).not.toHaveBeenCalled();
    const down = new Event("pointerdown", { bubbles: true, cancelable: true });
    f.button.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    f.button.click();
    expect(f.add).toHaveBeenCalledWith(
      "a1",
      "架构：masked convolution。",
      expect.objectContaining({ start: 0 })
    );
    expect(f.button.hidden).toBe(true);
  });
  it("keeps one original TeX expression instead of copying both KaTeX layers", () => {
    const f = fixture();
    f.select(f.message("a1", "assistant", "Formula \\(x_i^2\\) is useful."));
    f.button.click();
    expect(f.add).toHaveBeenCalledWith(
      "a1",
      "Formula \\(x_i^2\\) is useful.",
      expect.objectContaining({ start: 0 })
    );
  });
  it("offers note insertion and copying without adding or sending a question", () => {
    const f = fixture();
    const body = f.message("a1");
    f.select(body);
    f.root.querySelector<HTMLButtonElement>('[data-action="note-answer"]')?.click();
    expect(f.note).toHaveBeenCalledWith("a1", "架构：masked convolution。");
    expect(f.add).not.toHaveBeenCalled();
    f.select(body);
    f.root.querySelector<HTMLButtonElement>('[data-action="copy-answer-selection"]')?.click();
    expect(f.copy).toHaveBeenCalledWith("架构：masked convolution。");
    expect(f.add).not.toHaveBeenCalled();
    expect(f.button.hidden).toBe(true);
  });
  it.each([{ ctrlKey: true }, { metaKey: true }])(
    "copies the live answer selection with %j, even after the toolbar closes",
    (modifier) => {
      const f = fixture();
      const body = f.message("a1", "assistant", "Formula \\(x_i^2\\) is useful.");
      const input = document.createElement("textarea");
      f.root.append(input);
      input.focus();
      body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      expect(document.activeElement).toBe(f.messages);
      f.select(body);
      f.helper.hide();
      const event = new KeyboardEvent("keydown", {
        key: "c",
        ...modifier,
        bubbles: true,
        cancelable: true
      });
      f.messages.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(f.copy).toHaveBeenCalledExactlyOnceWith("Formula \\(x_i^2\\) is useful.");
      expect(document.getSelection()?.isCollapsed).toBe(false);
      expect(f.add).not.toHaveBeenCalled();
    }
  );
  it("handles native copy commands and reads a changed selection instead of an old captured quote", () => {
    const f = fixture();
    f.select(f.message("a1"));
    const body = f.message("a2", "assistant", "A different answer.");
    const range = document.createRange();
    range.selectNodeContents(body);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);
    const event = new Event("copy", { bubbles: true, cancelable: true });
    f.messages.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(f.copy).toHaveBeenCalledExactlyOnceWith("A different answer.");
    f.helper.dispose();
    f.messages.dispatchEvent(
      new KeyboardEvent("keydown", { key: "c", ctrlKey: true, bubbles: true })
    );
    expect(f.copy).toHaveBeenCalledTimes(1);
  });
  it("leaves composer editing, other shortcuts, cleared and outside selections to the host", () => {
    const f = fixture();
    f.select(f.message("a1"));
    const input = document.createElement("textarea");
    f.root.append(input);
    input.focus();
    const editCopy = new KeyboardEvent("keydown", {
      key: "c",
      ctrlKey: true,
      bubbles: true,
      cancelable: true
    });
    input.dispatchEvent(editCopy);
    expect(editCopy.defaultPrevented).toBe(false);
    f.messages.dispatchEvent(
      new KeyboardEvent("keydown", { key: "c", ctrlKey: true, shiftKey: true, bubbles: true })
    );
    document.getSelection()?.removeAllRanges();
    f.messages.dispatchEvent(
      new KeyboardEvent("keydown", { key: "c", metaKey: true, bubbles: true })
    );
    f.select(f.message("u1", "user"));
    f.messages.dispatchEvent(new Event("copy", { bubbles: true }));
    expect(f.copy).not.toHaveBeenCalled();
  });
  it("rejects user text and selections spanning two answers", () => {
    const f = fixture();
    f.select(f.message("u1", "user"));
    expect(f.button.hidden).toBe(true);
    const a = f.message("a1"),
      b = f.message("a2");
    const range = f.select(a);
    range.setEnd(b, b.childNodes.length);
    document.dispatchEvent(new Event("selectionchange"));
    expect(f.button.hidden).toBe(true);
    f.button.click();
    expect(f.add).not.toHaveBeenCalled();
  });
  it("removes generated page citations only when inserting a note", () => {
    const f = fixture();
    const body = f.message("a1", "assistant", "正文第 4 页 [p.4][p.5] 公式 \\(x_i\\)。");
    linkPaperPages(body, vi.fn());
    f.select(body);
    f.root.querySelector<HTMLButtonElement>('[data-action="note-answer"]')?.click();
    expect(f.note).toHaveBeenCalledWith("a1", "正文第 4 页  公式 \\(x_i\\)。");
    expect(body.querySelectorAll(".zotero-ai-paper-page-citation")).toHaveLength(2);
    f.select(body);
    f.button.click();
    expect(f.add.mock.calls[0]?.[1]).toContain("第 5 页");
  });
  it("keeps the selection toolbar available after scrolling and restores it on pointer release", () => {
    const f = fixture();
    const body = f.message("a1", "assistant", "文字 \\(p \\times f\\) 继续文字。");
    f.select(body);
    f.messages.dispatchEvent(new Event("scroll"));
    expect(f.button.hidden).toBe(false);
    f.button.click();
    expect(f.add).toHaveBeenCalledOnce();
    f.select(body);
    f.helper.hide();
    body.dispatchEvent(new Event("pointerup", { bubbles: true }));
    expect(f.button.hidden).toBe(false);
  });
  it("invalidates captured excerpts on rerender, selection clear and disposal", () => {
    const f = fixture();
    const body = f.message("a1");
    f.select(body);
    f.helper.hide();
    f.button.click();
    expect(f.add).not.toHaveBeenCalled();
    f.select(body);
    document.getSelection()?.removeAllRanges();
    document.dispatchEvent(new Event("selectionchange"));
    expect(f.button.hidden).toBe(true);
    f.helper.dispose();
    f.select(body);
    expect(f.button.isConnected).toBe(false);
  });
});
