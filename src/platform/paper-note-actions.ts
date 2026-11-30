import type { DiagnosticRecord } from "./plugin-diagnostics.js";
import { createNoteSourceLinks, type NoteSource } from "./paper-note-source-links.js";
import { readPDFPosition, type PDFSelectionPosition } from "../selection/pdf-position.js";
import type { PaperIdentity, PaperQuote } from "../conversation/paper-chat-store.js";

type EditorCore = {
  readOnly?: boolean;
  view: {
    dom: HTMLElement;
    hasFocus(): boolean;
    nodeDOM?(position: number): Node | null;
    state: {
      doc: object & {
        toJSON?(): unknown;
        nodeAt?(position: number): { nodeSize: number } | null;
      };
      selection: { to: number };
    };
  };
  insertHTML(position: number, html: string): void;
};
export type PaperNoteEditor = {
  _item?: {
    id: number;
    libraryID: number;
    parentItemID?: number | null;
    deleted?: boolean;
    isEditable?(): boolean;
  };
  _readOnly?: boolean;
  _iframeWindow?: Window & {
    wrappedJSObject?: Window;
    _currentEditorInstance?: { _editorCore?: EditorCore };
    doUndo?: () => boolean;
  };
  saveSync?(): void;
};
type Snippet = { paper: PaperIdentity; text: string; quote?: PaperQuote };
type Target = { editor: PaperNoteEditor; core: EditorCore; document: object; position: number };
const key = (paper: PaperIdentity): string => `${String(paper.libraryID)}-${paper.itemKey}`;
const escapeHTML = (text: string): string =>
  text
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;");

export type NotePDFAnnotation = {
  attachmentURI: string;
  pageLabel: string;
  position: PDFSelectionPosition;
};
export function noteSnippetHTML(
  text: string,
  href?: string,
  pageLabel?: string,
  annotation?: NotePDFAnnotation
): string {
  const position = annotation && readPDFPosition(annotation.position);
  if (annotation && position) {
    const data = encodeURIComponent(
      JSON.stringify({
        attachmentURI: annotation.attachmentURI,
        pageLabel: annotation.pageLabel,
        position
      })
    );
    const paragraphs = text.trim().split(/\n\s*\n/u);
    return paragraphs
      .map(
        (p, index) =>
          `<p><span class="highlight" data-annotation="${data}">${escapeHTML(p).replace(/\n/gu, "<br>")}${index === paragraphs.length - 1 ? ` (p.${escapeHTML(annotation.pageLabel)} ↗)` : ""}</span></p>`
      )
      .join("");
  }
  const paragraphs = text
    .trim()
    .split(/\n\s*\n/u)
    .map((p) => `<p>${escapeHTML(p).replace(/\n/gu, "<br>")}</p>`);
  if (href && paragraphs.length) {
    const last = paragraphs.length - 1;
    paragraphs[last] =
      paragraphs[last]?.replace(
        /<\/p>$/u,
        ` <a href="${escapeHTML(href)}" style="color: #888; font-size: 0.85em">p.${escapeHTML(pageLabel ?? "")} ↗</a></p>`
      ) ?? "";
  }
  return paragraphs.join("");
}

/** Bookmark live editors, not saved HTML offsets: insertion remains an undoable
 * editor transaction and never rewrites the whole note behind the editor. */
export function createPaperNoteActions(deps: {
  diagnostic?: DiagnosticRecord;
  window: () => Window;
  editors: () => PaperNoteEditor[];
  currentEditor?: () => PaperNoteEditor | null;
  currentPaper: () => PaperIdentity | null;
  accepts: (editor: PaperNoteEditor, paper: PaperIdentity) => boolean;
  copy: (text: string) => void | Promise<void>;
  openNotes: () => void;
  openNote: (id: number) => Promise<void>;
  openSource?: (source: NoteSource) => Promise<void>;
  pdfAnnotation?: (paper: PaperIdentity, quote: PaperQuote) => NotePDFAnnotation | undefined;
  pdfLink: (paper: PaperIdentity, quote: PaperQuote) => string | undefined;
}) {
  const targets = new Map<string, Target>();
  const listeners = new Map<
    PaperNoteEditor,
    {
      doc: Document;
      capture: (event?: Event) => void;
      links?: ReturnType<typeof createNoteSourceLinks>;
    }
  >();
  let timer: ReturnType<typeof setInterval> | null = null;
  let pending: Snippet | null = null;
  let latestTarget: Target | null = null;
  let notice: HTMLElement | null = null;
  let clearNotice: ReturnType<typeof setTimeout> | null = null;
  // Firefox can keep an editor registered briefly after its iframe is destroyed.
  const editorWindow = (editor: PaperNoteEditor): PaperNoteEditor["_iframeWindow"] => {
    try {
      const win = editor._iframeWindow?.wrappedJSObject ?? editor._iframeWindow;
      return win?.closed ? undefined : win;
    } catch {
      return undefined;
    }
  };
  const coreOf = (editor: PaperNoteEditor): EditorCore | undefined => {
    try {
      return editorWindow(editor)?._currentEditorInstance?._editorCore;
    } catch {
      return undefined;
    }
  };
  const documentOf = (editor: PaperNoteEditor): Document | undefined => {
    try {
      return editorWindow(editor)?.document;
    } catch {
      return undefined;
    }
  };
  const events = ["selectionchange", "focusin", "focusout", "pointerup", "keyup", "input"];
  const detach = (listener: { doc: Document; capture: (event?: Event) => void }): void => {
    try {
      for (const name of events) listener.doc.removeEventListener(name, listener.capture);
    } catch {
      /* The iframe was destroyed, so its listeners are already gone. */
    }
  };
  const valid = (paper: PaperIdentity, currentSelection = false): Target | null => {
    const log = deps.diagnostic ?? (() => undefined);
    let target = currentSelection ? latestTarget : targets.get(key(paper));
    try {
      if (currentSelection) {
        const editor = deps.currentEditor?.();
        const core = editor && coreOf(editor);
        const selection = editor && documentOf(editor)?.getSelection();
        log("note.editor_probe", {
          hasActiveEditor: !!editor,
          hasCore: !!core,
          hasSelection: !!selection?.anchorNode,
          selectionInside: !!(
            core &&
            selection?.anchorNode &&
            core.view.dom.contains(selection.anchorNode)
          ),
          editorCount: deps.editors().length
        });
        if (editor && core && selection?.anchorNode && core.view.dom.contains(selection.anchorNode))
          target = {
            editor,
            core,
            document: core.view.state.doc,
            position: core.view.state.selection.to
          };
      }
      const reject = (event: Parameters<DiagnosticRecord>[0]): null => {
        log(event, { explicit: currentSelection, editorCount: deps.editors().length });
        return null;
      };
      if (!target) return reject("note.no_target");
      if (!deps.editors().includes(target.editor)) return reject("note.unregistered");
      if (!currentSelection && !deps.accepts(target.editor, paper))
        return reject("note.wrong_paper");
      if (
        target.editor._readOnly ||
        target.editor._item?.isEditable?.() === false ||
        target.core.readOnly
      )
        return reject("note.readonly");
      if (target.editor._item?.deleted) return reject("note.deleted");
      if (coreOf(target.editor) !== target.core) return reject("note.core_changed");
      if (!currentSelection && target.core.view.state.doc !== target.document)
        return reject("note.document_changed");
      if (!Number.isInteger(target.position)) return reject("note.invalid_position");
      log("note.editor_probe", {
        explicit: currentSelection,
        samePaper: deps.accepts(target.editor, paper),
        documentFocused: documentOf(target.editor)?.hasFocus() ?? false,
        editorFocused: target.core.view.hasFocus(),
        position: target.position
      });
      if (currentSelection) {
        const position = target.core.view.state.selection.to;
        if (!Number.isInteger(position)) return null;
        target.document = target.core.view.state.doc;
        target.position = position;
      }
      return target;
    } catch {
      log("note.selection_exception", { explicit: currentSelection });
      return null;
    }
  };
  const scan = (): void => {
    const current = deps.editors();
    for (const [editor, listener] of listeners) {
      if (current.includes(editor) && documentOf(editor) === listener.doc) continue;
      listener.links?.dispose();
      detach(listener);
      listeners.delete(editor);
    }
    for (const editor of current) {
      const core = coreOf(editor),
        doc = documentOf(editor);
      if (!core || !doc) continue;
      if (!listeners.has(editor)) {
        const capture = (event?: Event): void => {
          try {
            const paper = pending?.paper ?? deps.currentPaper(),
              live = coreOf(editor);
            const localInteraction = Boolean(
              live &&
              event?.target &&
              event.type !== "selectionchange" &&
              live.view.dom.contains(event.target as Node)
            );
            if (!live || (!(doc.hasFocus() && live.view.hasFocus()) && !localInteraction)) return;
            const target = {
              editor,
              core: live,
              document: live.view.state.doc,
              position: live.view.state.selection.to
            };
            latestTarget = target;
            if (paper && deps.accepts(editor, paper)) targets.set(key(paper), target);
          } catch {
            if (latestTarget?.editor === editor) latestTarget = null;
            for (const [id, target] of targets) if (target.editor === editor) targets.delete(id);
          }
        };
        let snapshotDoc: object | undefined, snapshotJSON: unknown;
        const links = deps.openSource
          ? createNoteSourceLinks({
              doc,
              snapshot: () => {
                const current = coreOf(editor)?.view.state.doc;
                if (current !== snapshotDoc) {
                  snapshotDoc = current;
                  snapshotJSON = current?.toJSON?.();
                }
                return snapshotJSON;
              },
              nodeDOM: (position) => coreOf(editor)?.view.nodeDOM?.(position) ?? null,
              nodeSize: (position) =>
                coreOf(editor)?.view.state.doc.nodeAt?.(position)?.nodeSize ?? 0,
              open: (source) => {
                void deps.openSource?.(source).catch((error: unknown) => {
                  show(`无法回到原文：${String(error)}`);
                });
              }
            })
          : undefined;
        listeners.set(editor, { doc, capture, ...(links ? { links } : {}) });
        for (const name of events) doc.addEventListener(name, capture);
      }
      // Also capture editor transactions that do not emit DOM selectionchange.
      listeners.get(editor)?.capture();
      listeners.get(editor)?.links?.refresh();
    }
  };
  const dismiss = (): void => {
    if (clearNotice !== null) clearTimeout(clearNotice);
    clearNotice = null;
    notice?.remove();
    notice = null;
    pending = null;
  };
  const show = (
    text: string,
    buttons: { label: string; action: string; run: () => void }[] = [],
    persistent = false,
    compact = false
  ): void => {
    dismiss();
    const doc = deps.window().document;
    const node = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
    node.className = "zotero-ai-note-notice";
    node.setAttribute("role", "status");
    node.style.cssText =
      "position:fixed;z-index:2147483647;right:48px;bottom:18px;max-width:min(360px,calc(100vw - 64px));padding:10px 12px;border-width:1px;border-style:solid;border-color:color-mix(in srgb,CanvasText 18%,transparent);border-radius:10px;background:Canvas;color:CanvasText;box-shadow:0 3px 16px #0002;font:13px system-ui;line-height:1.6;";
    if (compact)
      Object.assign(node.style, {
        padding: "4px 8px",
        border: "0",
        borderRadius: "6px",
        fontSize: "12px",
        lineHeight: "1.4",
        boxShadow: "0 2px 8px #0001",
        pointerEvents: "none"
      });
    const label = doc.createElementNS(node.namespaceURI, "div");
    label.textContent = text;
    node.append(label);
    for (const option of buttons) {
      const button = doc.createElementNS(node.namespaceURI, "button") as HTMLButtonElement;
      button.type = "button";
      button.dataset.action = option.action;
      button.textContent = option.label;
      button.style.cssText =
        "font:inherit;color:inherit;background:transparent;border:0;padding:5px 8px;margin:3px 4px 0 0;cursor:pointer;text-decoration:underline;text-underline-offset:3px;";
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
      });
      button.addEventListener("click", option.run);
      node.append(button);
    }
    doc.documentElement.append(node);
    notice = node;
    if (!persistent) clearNotice = setTimeout(dismiss, compact ? 800 : 4500);
  };
  const insert = (snippet: Snippet, currentSelection = false): boolean => {
    const target = valid(snippet.paper, currentSelection);
    if (!target) return false;
    const operation = <T>(name: string, run: () => T): T => {
      try {
        return run();
      } catch (error) {
        deps.diagnostic?.("note.failed");
        throw new Error(`${name}失败：${String(error)}`);
      }
    };
    const html = operation("准备摘录", () => {
      const href = snippet.quote ? deps.pdfLink(snippet.paper, snippet.quote) : undefined;
      return noteSnippetHTML(
        snippet.text,
        href,
        snippet.quote?.pageLabel,
        snippet.quote ? deps.pdfAnnotation?.(snippet.paper, snippet.quote) : undefined
      );
    });
    const before = target.core.view.state.doc;
    operation("写入笔记", () => {
      target.core.insertHTML(target.position, html);
    });
    if (target.core.view.state.doc === before) {
      deps.diagnostic?.("note.no_change");
      throw new Error("笔记未接受内容，请确认插入位置可编辑。");
    }
    target.document = target.core.view.state.doc;
    target.position = target.core.view.state.selection.to;
    try {
      target.editor.saveSync?.();
    } catch (error) {
      deps.diagnostic?.("note.save_failed");
      show(`内容已插入，但保存未完成：${String(error)}。请保持笔记打开，勿重复插入。`, [], true);
      return true;
    }
    deps.diagnostic?.("note.inserted");
    const inserted = target.document;
    const noteID = target.editor._item?.id;
    show("已插入笔记", [
      ...(noteID
        ? [
            {
              label: "查看笔记",
              action: "open-inserted-note",
              run: () => {
                void deps.openNote(noteID).catch((error: unknown) => {
                  show(`无法打开笔记：${String(error)}`);
                });
              }
            }
          ]
        : []),
      {
        label: "撤销",
        action: "undo-note-insert",
        run: () => {
          if (coreOf(target.editor) !== target.core || target.core.view.state.doc !== inserted) {
            show("笔记已有其他修改，请在笔记编辑器中撤销。");
            return;
          }
          if (editorWindow(target.editor)?.doUndo?.()) {
            target.document = target.core.view.state.doc;
            target.position = target.core.view.state.selection.to;
            target.editor.saveSync?.();
            show("已撤销插入");
          } else show("请在笔记编辑器中撤销。");
        }
      }
    ]);
    return true;
  };
  const add = (snippet: Snippet): void => {
    if (!snippet.text.trim()) return;
    deps.diagnostic?.("note.request", { editorCount: deps.editors().length });
    try {
      scan();
      if (insert(snippet)) return;
    } catch (error) {
      show(error instanceof Error ? error.message : String(error));
      return;
    }
    try {
      deps.openNotes();
    } catch {
      /* Keep the excerpt and manual copy available. */
    }
    show(
      "先打开或新建一份笔记，点选插入位置，再点「插入此处」。",
      [
        {
          label: "插入此处",
          action: "insert-note-here",
          run: () => {
            deps.diagnostic?.("note.explicit");
            const value = pending;
            if (!value) return;
            try {
              scan();
              if (insert(value, true)) return;
              const label = notice?.firstElementChild;
              if (label) label.textContent = "请先在可编辑的笔记正文中点一下，再点「插入此处」。";
            } catch (error) {
              deps.diagnostic?.("note.failed");
              const label = notice?.firstElementChild;
              if (label) label.textContent = error instanceof Error ? error.message : String(error);
            }
          }
        },
        {
          label: "复制",
          action: "copy-pending-note",
          run: () => {
            if (pending) void copy(pending.text);
          }
        },
        { label: "取消", action: "cancel-note-insert", run: dismiss }
      ],
      true
    );
    pending = snippet;
  };
  const copy = async (text: string): Promise<void> => {
    try {
      await deps.copy(text);
      show("已复制", [], false, true);
    } catch {
      show("复制失败，请选中文字后按 ⌘C 复制。");
    }
  };
  return {
    add,
    copy,
    reportError(error: unknown) {
      show(`无法添加到笔记：${error instanceof Error ? error.message : String(error)}`);
    },
    start() {
      if (timer === null) {
        scan();
        timer = setInterval(scan, 300);
      }
    },
    dispose() {
      if (timer !== null) clearInterval(timer);
      timer = null;
      dismiss();
      targets.clear();
      latestTarget = null;
      for (const listener of listeners.values()) {
        listener.links?.dispose();
        detach(listener);
      }
      listeners.clear();
    }
  };
}
