/* @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createPaperNoteActions,
  noteSnippetHTML,
  type PaperNoteEditor
} from "../../src/platform/paper-note-actions.js";
import type { PaperIdentity } from "../../src/conversation/paper-chat-store.js";

const disposers: (() => void)[] = [];
afterEach(() => {
  disposers.splice(0).forEach((dispose) => {
    dispose();
  });
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
function fixture(focused = true) {
  vi.useFakeTimers();
  const paper: PaperIdentity = { libraryID: 1, itemKey: "PAPER001", title: "Paper" };
  let current: PaperIdentity | null = paper;
  let focus = focused;
  vi.spyOn(document, "hasFocus").mockImplementation(() => focus);
  const before = {};
  const core = {
    readOnly: false,
    view: {
      dom: document.body,
      hasFocus: () => focus,
      state: { doc: before, selection: { to: 7 } }
    },
    insertHTML: vi.fn(() => {
      core.view.state = { doc: {}, selection: { to: 12 } };
    })
  };
  const undo = vi.fn(() => {
    core.view.state = { doc: before, selection: { to: 7 } };
    return true;
  });
  const saved = vi.fn();
  const editor: PaperNoteEditor = {
    _item: { id: 2, libraryID: 1 },
    _iframeWindow: Object.assign(window, {
      _currentEditorInstance: { _editorCore: core },
      doUndo: undo
    }),
    saveSync: saved
  };
  let editors = [editor];
  const accepts = vi.fn(
    (e: PaperNoteEditor, p: PaperIdentity) => e._item?.libraryID === p.libraryID
  );
  const diagnostic = vi.fn();
  const copy = vi.fn(),
    currentEditor = vi.fn<() => PaperNoteEditor | null>().mockReturnValue(null),
    openNote = vi.fn<(id: number) => Promise<void>>().mockResolvedValue(undefined),
    openNotes = vi.fn();
  const actions = createPaperNoteActions({
    diagnostic,
    window: () => window,
    editors: () => editors,
    currentEditor,
    currentPaper: () => current,
    accepts,
    copy,
    openNotes,
    openNote,
    pdfLink: () => "zotero://open-pdf/library/items/PDF00001?page=2"
  });
  disposers.push(() => {
    actions.dispose();
  });
  actions.start();
  return {
    actions,
    diagnostic,
    accepts,
    saved,
    paper,
    core,
    editor,
    currentEditor,
    copy,
    openNotes,
    openNote,
    undo,
    addEditor: (other: PaperNoteEditor) => {
      editors.push(other);
    },
    focus: () => {
      focus = true;
    },
    blur: () => {
      focus = false;
    },
    locate: (position: number) => {
      focus = true;
      core.view.state.selection.to = position;
      document.dispatchEvent(new Event("selectionchange"));
      focus = false;
    },
    close: () => {
      editors = [];
    },
    switchPaper: () => {
      current = { ...paper, itemKey: "PAPER002" };
      return current;
    }
  };
}
describe("native note selection actions", () => {
  it("records why insertion was refused without logging excerpt content", () => {
    const f = fixture(false);
    f.actions.add({ paper: f.paper, text: "PRIVATE EXCERPT" });
    document.querySelector<HTMLButtonElement>('[data-action="insert-note-here"]')?.click();
    expect(f.diagnostic).toHaveBeenCalledWith("note.no_target", { explicit: true, editorCount: 1 });
    expect(JSON.stringify(f.diagnostic.mock.calls)).not.toContain("PRIVATE EXCERPT");
  });

  it("allows an explicitly selected note from another paper but never inserts there automatically", () => {
    const f = fixture();
    f.accepts.mockReturnValue(false);
    f.actions.add({ paper: f.paper, text: "cross-paper excerpt" });
    expect(f.core.insertHTML).not.toHaveBeenCalled();
    f.locate(9);
    document.querySelector<HTMLButtonElement>('[data-action="insert-note-here"]')?.click();
    expect(f.core.insertHTML).toHaveBeenCalledWith(9, "<p>cross-paper excerpt</p>");
    expect(f.saved).toHaveBeenCalledTimes(1);
  });

  it("still rejects explicit insertion into a read-only note from another paper", () => {
    const f = fixture();
    f.accepts.mockReturnValue(false);
    f.actions.add({ paper: f.paper, text: "excerpt" });
    f.locate(9);
    f.editor._readOnly = true;
    document.querySelector<HTMLButtonElement>('[data-action="insert-note-here"]')?.click();
    expect(f.core.insertHTML).not.toHaveBeenCalled();
  });

  it("opens the inserted note even after the current paper and editor change", async () => {
    const f = fixture();
    f.actions.add({ paper: f.paper, text: "excerpt" });
    f.switchPaper();
    f.editor._item = { id: 99, libraryID: 1 };
    document.querySelector<HTMLButtonElement>('[data-action="open-inserted-note"]')?.click();
    expect(f.openNote).toHaveBeenCalledExactlyOnceWith(2);
    expect(f.core.insertHTML).toHaveBeenCalledOnce();
    await Promise.resolve();
  });
  it("reports note navigation failures without inserting the excerpt again", async () => {
    const f = fixture();
    f.openNote.mockRejectedValueOnce(new Error("Note unavailable"));
    f.actions.add({ paper: f.paper, text: "excerpt" });
    document.querySelector<HTMLButtonElement>('[data-action="open-inserted-note"]')?.click();
    await Promise.resolve();
    expect(document.querySelector(".zotero-ai-note-notice")?.textContent).toContain("无法打开笔记");
    expect(f.core.insertHTML).toHaveBeenCalledOnce();
  });
  it("escapes content and keeps PDF source understated without inventing answer provenance", () => {
    expect(noteSnippetHTML("<script>x</script>\nline\n\nsecond")).toBe(
      "<p>&lt;script&gt;x&lt;/script&gt;<br>line</p><p>second</p>"
    );
    expect(noteSnippetHTML("excerpt", 'zotero://example?a="b"', "2")).toContain("p.2 ↗</a>");
    expect(noteSnippetHTML("excerpt")).toBe("<p>excerpt</p>");
  });
  it("embeds native excerpt coordinates so Zotero can navigate within the page", () => {
    const annotation = {
      attachmentURI: "http://zotero.org/users/local/test/items/PDF00001",
      pageLabel: "1",
      position: { pageIndex: 0, rects: [[12, 24, 160, 42]] }
    };
    const html = noteSnippetHTML("selected <text>", "zotero://fallback", "1", annotation);
    const template = document.createElement("template");
    template.innerHTML = html;
    const excerpt = template.content.querySelector("span.highlight");
    expect(JSON.parse(decodeURIComponent(excerpt?.getAttribute("data-annotation") ?? ""))).toEqual(
      annotation
    );
    expect(excerpt?.textContent).toBe("selected <text> (p.1 ↗)");
    expect(template.content.querySelector("a")).toBeNull();
  });
  it("inserts at the remembered caret after blur, advances subsequent inserts, and saves", () => {
    const f = fixture();
    f.blur();
    f.actions.add({ paper: f.paper, text: "first" });
    expect(f.core.insertHTML).toHaveBeenLastCalledWith(7, "<p>first</p>");
    f.actions.add({ paper: f.paper, text: "second" });
    expect(f.core.insertHTML).toHaveBeenLastCalledWith(12, "<p>second</p>");
    expect(f.saved).toHaveBeenCalledTimes(2);
  });
  it("retains a pending snippet until the user explicitly picks a caret and inserts", () => {
    const f = fixture(false);
    f.actions.add({ paper: f.paper, text: "pending" });
    expect(f.openNotes).toHaveBeenCalledOnce();
    const button = document.querySelector<HTMLButtonElement>('[data-action="insert-note-here"]');
    expect(button?.disabled).toBe(false);
    f.locate(4);
    expect(button?.disabled).toBe(false);
    expect(f.core.insertHTML).not.toHaveBeenCalled();
    button?.click();
    expect(f.core.insertHTML).toHaveBeenCalledWith(4, "<p>pending</p>");
  });
  it("captures a direct editor interaction even while chrome reports no document focus", () => {
    const f = fixture(false);
    f.actions.add({ paper: f.paper, text: "pending" });
    const editorBody = document.createElement("div");
    document.body.append(editorBody);
    f.core.view.dom = editorBody;
    f.core.view.state.selection.to = 8;
    editorBody.dispatchEvent(new Event("pointerup", { bubbles: true }));
    document.querySelector<HTMLButtonElement>('[data-action="insert-note-here"]')?.click();
    expect(f.core.insertHTML).toHaveBeenCalledWith(8, "<p>pending</p>");
  });
  it("uses the editor's mapped current caret for explicit insertion after a transaction", () => {
    const f = fixture(false);
    f.actions.add({ paper: f.paper, text: "pending" });
    f.locate(4);
    // A transaction after blur changes both the document and its mapped selection.
    f.core.view.state = { doc: {}, selection: { to: 10 } };
    vi.advanceTimersByTime(300);
    document.querySelector<HTMLButtonElement>('[data-action="insert-note-here"]')?.click();
    expect(f.core.insertHTML).toHaveBeenCalledExactlyOnceWith(10, "<p>pending</p>");
    expect(f.saved).toHaveBeenCalledOnce();
  });
  it("keeps the pending source when another paper becomes current before selecting the note caret", () => {
    const f = fixture(false);
    f.actions.add({ paper: f.paper, text: "pending from first paper" });
    f.switchPaper();
    f.locate(5);
    document.querySelector<HTMLButtonElement>('[data-action="insert-note-here"]')?.click();
    expect(f.core.insertHTML).toHaveBeenCalledExactlyOnceWith(5, "<p>pending from first paper</p>");
  });
  it("reads the active note caret on click even when focus tracking missed it", () => {
    const f = fixture(false);
    const body = document.createElement("div");
    body.textContent = "editable note";
    document.body.append(body);
    f.core.view.dom = body;
    f.actions.add({ paper: f.paper, text: "pending" });
    f.currentEditor.mockReturnValue(f.editor);
    f.core.view.state.selection.to = 6;
    const range = document.createRange();
    const text = body.firstChild;
    if (!text) throw new Error("Missing note text");
    range.setStart(text, 5);
    range.collapse(true);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);
    document.querySelector<HTMLButtonElement>('[data-action="insert-note-here"]')?.click();
    expect(f.core.insertHTML).toHaveBeenCalledExactlyOnceWith(6, "<p>pending</p>");
  });
  it("rejects the last selected editor if it has closed instead of inserting elsewhere", () => {
    const f = fixture(false);
    f.actions.add({ paper: f.paper, text: "pending" });
    f.locate(5);
    f.close();
    document.querySelector<HTMLButtonElement>('[data-action="insert-note-here"]')?.click();
    expect(f.core.insertHTML).not.toHaveBeenCalled();
  });
  it("explains a missing target and keeps the pending excerpt available for retry", () => {
    const f = fixture(false);
    f.actions.add({ paper: f.paper, text: "pending" });
    const button = document.querySelector<HTMLButtonElement>('[data-action="insert-note-here"]');
    button?.click();
    expect(document.querySelector(".zotero-ai-note-notice")?.textContent).toContain("请先在可编辑");
    expect(f.core.insertHTML).not.toHaveBeenCalled();
    f.locate(3);
    button?.click();
    expect(f.core.insertHTML).toHaveBeenCalledWith(3, "<p>pending</p>");
  });
  it("rejects a now-readonly editor even on explicit insertion", () => {
    const f = fixture(false);
    f.actions.add({ paper: f.paper, text: "pending" });
    f.locate(4);
    f.core.readOnly = true;
    document.querySelector<HTMLButtonElement>('[data-action="insert-note-here"]')?.click();
    expect(f.core.insertHTML).not.toHaveBeenCalled();
  });
  it("copies without modifying the note or opening it", async () => {
    const f = fixture();
    await f.actions.copy("chosen text");
    expect(f.copy).toHaveBeenCalledWith("chosen text");
    expect(f.core.insertHTML).not.toHaveBeenCalled();
    expect(f.openNotes).not.toHaveBeenCalled();
  });
  it.each(["changed", "closed", "readonly", "other-paper"])(
    "rejects an invalid bookmark: %s",
    (reason) => {
      const f = fixture();
      f.blur();
      let paper = f.paper;
      if (reason === "changed") f.core.view.state.doc = {};
      if (reason === "closed") f.close();
      if (reason === "readonly") f.core.readOnly = true;
      if (reason === "other-paper") paper = f.switchPaper();
      f.actions.add({ paper, text: "never append blindly" });
      expect(f.core.insertHTML).not.toHaveBeenCalled();
      expect(f.openNotes).toHaveBeenCalledOnce();
    }
  );
  it("ignores destroyed iframe wrappers and still inserts into the live editor", () => {
    const f = fixture();
    f.blur();
    f.addEditor({
      get _iframeWindow(): never {
        throw new Error("can't access dead object");
      }
    });
    expect(() => {
      f.actions.add({ paper: f.paper, text: "after closing a note" });
    }).not.toThrow();
    expect(f.core.insertHTML).toHaveBeenCalledWith(7, "<p>after closing a note</p>");
    expect(document.querySelector(".zotero-ai-note-notice")?.textContent).toContain("已插入笔记");
  });
  it("recovers the current caret after editor transactions without a selection event", () => {
    const f = fixture(false);
    f.actions.add({ paper: f.paper, text: "pending" });
    f.focus();
    f.core.view.state = { doc: {}, selection: { to: 9 } };
    vi.advanceTimersByTime(300);
    f.blur();
    const button = document.querySelector<HTMLButtonElement>('[data-action="insert-note-here"]');
    expect(button?.disabled).toBe(false);
    button?.click();
    expect(f.core.insertHTML).toHaveBeenCalledWith(9, "<p>pending</p>");
  });
  it("keeps a pending excerpt available when switching to the notes pane fails", () => {
    const f = fixture(false);
    f.openNotes.mockImplementation(() => {
      throw new Error("pane closed");
    });
    expect(() => {
      f.actions.add({ paper: f.paper, text: "keep this" });
    }).not.toThrow();
    expect(document.querySelector('[data-action="copy-pending-note"]')).not.toBeNull();
  });
  it("offers undo for its own insertion but never undoes subsequent user edits", () => {
    const f = fixture();
    f.blur();
    f.actions.add({ paper: f.paper, text: "first" });
    document.querySelector<HTMLButtonElement>('[data-action="undo-note-insert"]')?.click();
    expect(f.undo).toHaveBeenCalledOnce();
    f.actions.add({ paper: f.paper, text: "second" });
    f.core.view.state.doc = {};
    document.querySelector<HTMLButtonElement>('[data-action="undo-note-insert"]')?.click();
    expect(f.undo).toHaveBeenCalledOnce();
  });
});
