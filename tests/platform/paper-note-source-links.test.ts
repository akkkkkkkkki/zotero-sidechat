/* @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createNoteSourceLinks } from "../../src/platform/paper-note-source-links.js";

const cleanup: (() => void)[] = [];
afterEach(() => {
  cleanup.splice(0).forEach((fn) => {
    fn();
  });
  document.body.replaceChildren();
  vi.restoreAllMocks();
});
function fixture(platform = "Macintosh", blankParagraphs = 0) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(platform);
  const editor = document.createElement("div"),
    excerpt = document.createElement("span");
  excerpt.append(document.createTextNode("“Some text (p."), document.createTextNode("1 ↗)”"));
  editor.append(excerpt);
  document.body.append(editor);
  const source = {
    attachmentURI: "http://zotero.org/users/local/test/items/PDF00001",
    pageLabel: "1",
    position: { pageIndex: 0, rects: [[1, 2, 3, 4]] }
  };
  let snapshot: { type: string; content: object[] } = {
    type: "doc",
    content: [
      ...Array.from({ length: blankParagraphs }, () => ({ type: "paragraph" })),
      {
        type: "paragraph",
        content: [
          {
            type: "highlight",
            attrs: { annotation: source },
            content: [{ type: "text", text: excerpt.textContent }]
          }
        ]
      }
    ]
  };
  const selected: string[] = [];
  Object.defineProperty(Range.prototype, "getClientRects", {
    configurable: true,
    value: function (this: Range) {
      selected.push(this.toString());
      return [
        {
          x: 100,
          y: 100,
          left: 100,
          top: 100,
          right: 165,
          bottom: 120,
          width: 65,
          height: 20,
          toJSON: () => ({})
        }
      ];
    }
  });
  const open = vi.fn();
  const helper = createNoteSourceLinks({
    doc: document,
    snapshot: () => snapshot,
    nodeDOM: (position) => (position === blankParagraphs * 2 + 1 ? excerpt : null),
    nodeSize: (position) => {
      if (position < blankParagraphs * 2) return 2;
      const textSize = excerpt.textContent.length;
      return position === blankParagraphs * 2
        ? textSize + 4
        : position === blankParagraphs * 2 + 1
          ? textSize + 2
          : textSize;
    },
    open
  });
  cleanup.push(() => {
    helper.dispose();
  });
  helper.refresh();
  const click = (options: MouseEventInit = {}) => {
    const event = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      detail: 1,
      clientX: 104,
      clientY: 110,
      ...options
    });
    excerpt.dispatchEvent(event);
    return event;
  };
  return {
    helper,
    open,
    editor,
    excerpt,
    source,
    selected,
    click,
    clear: () => {
      snapshot = { type: "doc", content: [] };
    }
  };
}
describe("note source link", () => {
  it("finds source markers after empty paragraphs omitted from native JSON content", () => {
    const f = fixture("Macintosh", 3);
    expect(f.selected).toEqual(["(p.1 ↗)"]);
    expect(f.click({ metaKey: true }).defaultPrevented).toBe(true);
    expect(f.open).toHaveBeenCalledWith(f.source);
  });
  it("covers the entire marker across text nodes while leaving ordinary editing clicks untouched", () => {
    const f = fixture();
    expect(f.selected).toEqual(["(p.1 ↗)"]);
    const button = document.querySelector<HTMLButtonElement>('[data-action="jump-note-source"]');
    expect(button?.getAttribute("aria-label")).toBe("⌘＋点击回到原文选段 · 第 1 页");
    expect(button?.style.pointerEvents).toBe("none");
    expect(f.editor.contains(button)).toBe(false);
    const bubble = vi.fn();
    f.editor.addEventListener("click", bubble);
    const original = f.editor.innerHTML;
    expect(f.click().defaultPrevented).toBe(false);
    expect(bubble).toHaveBeenCalledOnce();
    expect(f.open).not.toHaveBeenCalled();
    expect(f.click({ metaKey: true }).defaultPrevented).toBe(true);
    expect(f.open).toHaveBeenCalledWith(f.source);
    expect(bubble).toHaveBeenCalledOnce();
    expect(f.editor.innerHTML).toBe(original);
  });
  it("uses Ctrl on Windows and does not intercept other parts of the excerpt", () => {
    const f = fixture("Win32");
    f.click({ metaKey: true });
    expect(f.open).not.toHaveBeenCalled();
    f.click({ ctrlKey: true, clientX: 50 });
    expect(f.open).not.toHaveBeenCalled();
    f.click({ ctrlKey: true });
    expect(f.open).toHaveBeenCalledOnce();
  });
  it("shows a shortcut hint on hover and keeps keyboard link activation available", () => {
    const f = fixture();
    f.excerpt.dispatchEvent(
      new MouseEvent("mousemove", { bubbles: true, clientX: 105, clientY: 110 })
    );
    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain("⌘＋点击");
    document.querySelector<HTMLButtonElement>('[role="link"]')?.click();
    expect(f.open).toHaveBeenCalledWith(f.source);
  });
  it("clears hit targets on scroll, removal and disposal", () => {
    const f = fixture();
    document.dispatchEvent(new Event("scroll"));
    f.click({ metaKey: true });
    expect(f.open).not.toHaveBeenCalled();
    f.helper.refresh();
    f.click({ metaKey: true });
    expect(f.open).toHaveBeenCalledOnce();
    f.clear();
    f.helper.refresh();
    expect(document.querySelector("button")).toBeNull();
    f.helper.dispose();
    expect(f.editor.textContent).toContain("Some text");
  });
});
