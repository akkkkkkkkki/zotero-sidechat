import type { PaperQuote } from "../conversation/paper-chat-store.js";
import { captureQuotePosition } from "./paper-chat-quote-position.js";
type AnswerExcerpt = {
  messageId: string;
  text: string;
  noteText: string;
  sourceRange: NonNullable<PaperQuote["sourceRange"]>;
};
/** A captured excerpt survives focus moving from the answer to its action button. */
export function createAnswerSelection(
  root: HTMLElement,
  messages: HTMLElement,
  add?: (messageId: string, text: string, sourceRange?: PaperQuote["sourceRange"]) => void,
  extra: { note?: (messageId: string, text: string) => void; copy?: (text: string) => void } = {}
) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const button = doc.createElementNS("http://www.w3.org/1999/xhtml", "button") as HTMLButtonElement;
  button.type = "button";
  const menu = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  menu.className = "zotero-ai-paper-chat-selection";
  menu.setAttribute("role", "toolbar");
  menu.setAttribute("aria-label", "选段操作");
  menu.hidden = true;
  const buttons: HTMLButtonElement[] = [button];
  button.dataset.action = "quote-answer";
  button.textContent = "添加到提问";
  button.hidden = true;
  menu.append(button);
  const additional = (
    label: string,
    action: string,
    callback: (quote: AnswerExcerpt) => void
  ): void => {
    const node = doc.createElementNS("http://www.w3.org/1999/xhtml", "button") as HTMLButtonElement;
    node.type = "button";
    node.textContent = label;
    node.dataset.action = action;
    node.hidden = true;
    node.addEventListener("click", () => {
      const quote = captured;
      hide();
      if (quote) {
        doc.getSelection()?.removeAllRanges();
        callback(quote);
      }
    });
    menu.append(node);
    buttons.push(node);
  };
  if (extra.note)
    additional("插入到笔记光标处", "note-answer", (quote) =>
      extra.note?.(quote.messageId, quote.noteText)
    );
  if (extra.copy) additional("复制", "copy-answer-selection", (quote) => extra.copy?.(quote.text));
  root.append(menu);
  let captured: AnswerExcerpt | null = null;
  const hide = (): void => {
    menu.hidden = true;
    for (const item of buttons) item.hidden = true;
    captured = null;
  };
  const bodyAt = (node: Node): Element | null =>
    (node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest(
      '.zotero-ai-paper-chat-message[data-role="assistant"] > .zotero-ai-paper-chat-body'
    ) ?? null;
  const selectionRange = (): Range | null => {
    const selection = doc.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
    const ranges = Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i))
      .filter((range) => !range.collapsed)
      .sort((a, b) => a.compareBoundaryPoints(0, b));
    const first = ranges[0];
    if (!first) return null;
    const body = bodyAt(first.startContainer);
    if (!body || !messages.contains(body)) return null;
    if (ranges.length === 1) return bodyAt(first.endContainer) === body ? first : null;
    const combined = first.cloneRange();
    for (const range of ranges) {
      if (bodyAt(range.startContainer) !== body || bodyAt(range.endContainer) !== body) return null;
      // Gecko splits a drag selection around KaTeX's unselectable MathML layer.
      // Join those pieces, but never fill a gap containing unselected visible prose.
      const gap = doc.createRange();
      gap.setStart(combined.endContainer, combined.endOffset);
      gap.setEnd(range.startContainer, range.startOffset);
      const ancestor =
        gap.commonAncestorContainer.nodeType === 1
          ? (gap.commonAncestorContainer as Element)
          : gap.commonAncestorContainer.parentElement;
      if (!ancestor?.closest(".katex-mathml")) {
        const content = gap.cloneContents();
        for (const hidden of Array.from(content.querySelectorAll(".katex-mathml"))) hidden.remove();
        if (content.textContent.trim()) return null;
      }
      if (range.compareBoundaryPoints(2, combined) > 0)
        combined.setEnd(range.endContainer, range.endOffset);
    }
    return combined;
  };
  const readSelection = (range = selectionRange()): AnswerExcerpt | null => {
    if (!range) return null;
    const body = bodyAt(range.startContainer);
    if (!body) return null;
    const messageId = body.parentElement?.dataset.messageId;
    if (!messageId) {
      return null;
    }
    const fragment = range.cloneContents();
    // Expand any selected piece of a formula to its original TeX. This avoids
    // copying both KaTeX's visual glyphs and its MathML accessibility layer.
    for (const math of Array.from(fragment.querySelectorAll<HTMLElement>("[data-latex]")))
      math.replaceWith(doc.createTextNode(math.dataset.latex ?? ""));
    // A range wholly inside a formula doesn't clone the enclosing wrapper.
    const formula = (
      range.commonAncestorContainer.nodeType === 1
        ? (range.commonAncestorContainer as Element)
        : range.commonAncestorContainer.parentElement
    )?.closest<HTMLElement>("[data-latex]");
    for (const hidden of Array.from(fragment.querySelectorAll(".katex-mathml"))) hidden.remove();
    for (const block of Array.from(
      fragment.querySelectorAll("p,li,pre,h1,h2,h3,h4,blockquote,tr,br")
    ))
      block.append(doc.createTextNode("\n"));
    const text = (formula?.dataset.latex ?? fragment.textContent).trim();
    // Remove only generated citation controls from note excerpts, not prose page numbers.
    for (const citation of Array.from(fragment.querySelectorAll(".zotero-ai-paper-page-citation")))
      citation.remove();
    const insideCitation = (
      range.commonAncestorContainer.nodeType === 1
        ? (range.commonAncestorContainer as Element)
        : range.commonAncestorContainer.parentElement
    )?.closest(".zotero-ai-paper-page-citation");
    const noteText = insideCitation ? "" : (formula?.dataset.latex ?? fragment.textContent).trim();
    return text
      ? { messageId, text, noteText, sourceRange: captureQuotePosition(body, range) }
      : null;
  };
  const show = (): void => {
    if (!add) return;
    const range = selectionRange();
    const quote = readSelection(range);
    if (!quote || !range) {
      hide();
      return;
    }
    const bounds = messages.getBoundingClientRect();
    const rootBounds = root.getBoundingClientRect();
    const left = Math.max(bounds.left, rootBounds.left, 0) + 6;
    const right = Math.min(bounds.right, rootBounds.right, win?.innerWidth ?? bounds.right) - 6;
    const top = Math.max(bounds.top, rootBounds.top, 0) + 4;
    const bottom =
      Math.min(bounds.bottom, rootBounds.bottom, win?.innerHeight ?? bounds.bottom) - 4;
    if (right <= left || bottom <= top) {
      hide();
      return;
    }
    const rect = range.getBoundingClientRect();
    if (rect.bottom < top || rect.top > bottom) {
      hide();
      return;
    }
    captured = quote;
    menu.hidden = false;
    for (const item of buttons) item.hidden = false;
    const noteButton = menu.querySelector<HTMLButtonElement>('[data-action="note-answer"]');
    if (noteButton) noteButton.disabled = !quote.noteText;
    menu.style.maxWidth = `${String(right - left)}px`;
    const width = menu.getBoundingClientRect().width;
    const height = menu.getBoundingClientRect().height;
    if (bottom - top < height) {
      hide();
      return;
    }
    const y = rect.top - height - 6 >= top ? rect.top - height - 6 : rect.bottom + 6;
    menu.style.left = `${String(Math.max(left, Math.min(rect.left, right - width)))}px`;
    menu.style.top = `${String(Math.max(top, Math.min(y, bottom - height)))}px`;
  };
  const isEditable = (target: EventTarget | null): boolean => {
    const node = target as Node | null;
    const element = node?.nodeType === 1 ? (node as Element) : node?.parentElement;
    return Boolean(
      element?.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])")
    );
  };
  const copySelection = (event: Event): void => {
    if (!extra.copy || isEditable(event.target)) return;
    const quote = readSelection();
    if (!quote) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    extra.copy(quote.text);
  };
  const originalTabIndex = messages.getAttribute("tabindex");
  messages.tabIndex = -1;
  const onPointerDown = (event: Event): void => {
    if (menu.contains(event.target as Node)) event.preventDefault();
    else if (!messages.contains(event.target as Node)) hide();
    else if (
      !(event.target as Element).closest("a, button, input, textarea, select, [contenteditable]")
    ) {
      // A chrome sidebar can keep focus in the PDF iframe/composer while
      // displaying a DOM selection. Give keyboard commands to the answer pane.
      messages.focus({ preventScroll: true });
    }
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") hide();
    if (
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === "c"
    )
      copySelection(event);
  };
  const onPointerUp = (event: Event): void => {
    if (messages.contains(event.target as Node)) show();
  };
  button.addEventListener("click", () => {
    const quote = captured;
    hide();
    if (!quote) return;
    doc.getSelection()?.removeAllRanges();
    add?.(quote.messageId, quote.text, quote.sourceRange);
  });
  doc.addEventListener("selectionchange", show);
  doc.addEventListener("pointerdown", onPointerDown);
  doc.addEventListener("pointerup", onPointerUp);
  doc.addEventListener("keydown", onKey, true);
  doc.addEventListener("copy", copySelection, true);
  doc.addEventListener("scroll", show, true);
  win?.addEventListener("resize", show);
  return {
    hide,
    dispose() {
      hide();
      menu.remove();
      doc.removeEventListener("selectionchange", show);
      doc.removeEventListener("pointerdown", onPointerDown);
      doc.removeEventListener("pointerup", onPointerUp);
      doc.removeEventListener("keydown", onKey, true);
      doc.removeEventListener("copy", copySelection, true);
      if (originalTabIndex === null) messages.removeAttribute("tabindex");
      else messages.setAttribute("tabindex", originalTabIndex);
      doc.removeEventListener("scroll", show, true);
      win?.removeEventListener("resize", show);
    }
  };
}
