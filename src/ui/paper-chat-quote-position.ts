import type { PaperQuote } from "../conversation/paper-chat-store.js";

export function captureQuotePosition(
  body: Element,
  range: Range
): NonNullable<PaperQuote["sourceRange"]> {
  const prefix = range.cloneRange();
  prefix.selectNodeContents(body);
  prefix.setEnd(range.startContainer, range.startOffset);
  const start = prefix.toString().length;
  const text = range.toString();
  return { start, end: start + text.length, text };
}

/** DOM-text offsets survive rerendering and distinguish repeated passages. */
export function resolveQuoteRange(
  body: Element,
  quote: Pick<PaperQuote, "text" | "sourceRange">
): Range | null {
  const doc = body.ownerDocument;
  const text = body.textContent;
  let start = -1,
    end = -1;
  const anchor = quote.sourceRange;
  if (anchor?.text && text.slice(anchor.start, anchor.end) === anchor.text) {
    start = anchor.start;
    end = anchor.end;
  } else {
    // Older quotes have no offsets. Ignore whitespace inserted by Markdown blocks,
    // but do not guess if the same excerpt occurs more than once.
    const positions: number[] = [];
    let normalized = "";
    for (let i = 0; i < text.length; i++) {
      if (/\s/u.test(text[i] ?? "")) continue;
      normalized += text[i] ?? "";
      positions.push(i);
    }
    const needle = (anchor?.text ?? quote.text).replace(/\s/gu, "");
    const index = needle ? normalized.indexOf(needle) : -1;
    if (index >= 0 && !normalized.includes(needle, index + 1)) {
      start = positions[index] ?? -1;
      end = (positions[index + needle.length - 1] ?? -2) + 1;
    }
  }
  if (start < 0 || end <= start) return null;
  const walker = doc.createTreeWalker(body, 4 /* SHOW_TEXT */);
  const range = doc.createRange();
  let offset = 0,
    started = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    if (!started && start < offset + length) {
      range.setStart(node, start - offset);
      started = true;
    }
    if (started && end <= offset + length) {
      range.setEnd(node, end - offset);
      return range;
    }
    offset += length;
  }
  return null;
}

/** Paint only the quoted lines without changing Markdown/KaTeX or text selection. */
export function createQuoteFlash(container: HTMLElement) {
  const doc = container.ownerDocument;
  let nodes: HTMLElement[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let scrollTop = 0;
  let containerTop = 0;
  const onScroll = () => {
    if (container.scrollTop !== scrollTop || container.getBoundingClientRect().top !== containerTop)
      clear();
  };
  const clear = () => {
    doc.removeEventListener("scroll", onScroll, true);
    doc.defaultView?.removeEventListener("resize", clear);
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    nodes.forEach((node) => {
      node.remove();
    });
    nodes = [];
  };
  return {
    clear,
    show(range: Range) {
      clear();
      const bounds = container.getBoundingClientRect();
      scrollTop = container.scrollTop;
      containerTop = bounds.top;
      for (const rect of Array.from(range.getClientRects())) {
        const left = Math.max(bounds.left, rect.left),
          top = Math.max(bounds.top, rect.top);
        const right = Math.min(bounds.right, rect.right),
          bottom = Math.min(bounds.bottom, rect.bottom);
        if (right <= left || bottom <= top) continue;
        const node = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
        node.className = "zotero-ai-quote-flash";
        node.setAttribute("aria-hidden", "true");
        node.style.cssText = `position:fixed;pointer-events:none;z-index:2147483646;background:rgba(230,180,55,.25);border-radius:2px;left:${String(left)}px;top:${String(top)}px;width:${String(right - left)}px;height:${String(bottom - top)}px;`;
        doc.documentElement.append(node);
        nodes.push(node);
      }
      // Layout can change while an answer streams; clear on movement rather than
      // leaving a highlight floating above unrelated text.
      doc.addEventListener("scroll", onScroll, true);
      doc.defaultView?.addEventListener("resize", clear);
      timer = setTimeout(clear, 1500);
    },
    dispose() {
      clear();
      doc.removeEventListener("scroll", onScroll, true);
      doc.defaultView?.removeEventListener("resize", clear);
    }
  };
}
