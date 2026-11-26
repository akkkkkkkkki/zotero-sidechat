import { readPDFPosition, type PDFSelectionPosition } from "../selection/pdf-position.js";

export type NoteSource = {
  attachmentURI: string;
  pageLabel: string;
  position: PDFSelectionPosition;
};
type NodeJSON = {
  type?: string;
  text?: string;
  attrs?: { annotation?: Partial<NoteSource> };
  content?: NodeJSON[];
};
type Link = { source: NoteSource; rects: DOMRect[]; buttons: HTMLButtonElement[] };
const marker = /\(p\.[^)]* ↗\)(?=[”"]?$)/u;

/** Pointer-transparent decorations preserve normal ProseMirror clicks and selection. */
export function createNoteSourceLinks(deps: {
  doc: Document;
  snapshot: () => unknown;
  nodeDOM: (position: number) => Node | null;
  nodeSize: (position: number) => number;
  open: (source: NoteSource) => void;
}) {
  const links = new Map<Element, Link>();
  const win = deps.doc.defaultView;
  const mac = /Macintosh|Mac OS X|iPhone|iPad/u.test(win?.navigator.userAgent ?? "");
  const shortcut = mac ? "⌘" : "Ctrl";
  const modified = (event: MouseEvent | KeyboardEvent): boolean =>
    mac ? event.metaKey : event.ctrlKey;
  let tooltip: HTMLDivElement | null = null;
  let previousSnapshot: unknown, root: NodeJSON | undefined;
  const remove = (node: Element): void => {
    try {
      node.remove();
    } catch {
      /* Closed iframe. */
    }
  };
  const clearTooltip = (): void => {
    if (tooltip) remove(tooltip);
    tooltip = null;
  };
  const label = (source: NoteSource): string =>
    `${shortcut}＋点击回到原文选段 · 第 ${source.pageLabel} 页`;
  const showTooltip = (link: Link): void => {
    const rect = link.rects[0];
    if (!rect || !win) return;
    if (!tooltip) {
      tooltip = deps.doc.createElement("div");
      tooltip.dataset.noteSourceTooltip = "true";
      tooltip.setAttribute("role", "tooltip");
      tooltip.style.cssText =
        "position:fixed;z-index:1000;pointer-events:none;background:Canvas;color:CanvasText;border:1px solid #8885;border-radius:5px;padding:5px 8px;font:12px system-ui;max-width:calc(100vw - 24px);box-shadow:0 2px 8px #0002;";
      deps.doc.body.append(tooltip);
    }
    tooltip.textContent = label(link.source);
    const box = tooltip.getBoundingClientRect();
    tooltip.style.left = `${String(Math.max(6, Math.min(rect.left, win.innerWidth - box.width - 6)))}px`;
    tooltip.style.top = `${String(rect.top > box.height + 8 ? rect.top - box.height - 6 : rect.bottom + 6)}px`;
  };
  const hit = (event: MouseEvent): Link | undefined => {
    for (const [element, link] of links) {
      if (
        !element.contains(event.target as Node) &&
        !link.buttons.includes(event.target as HTMLButtonElement)
      )
        continue;
      if (
        link.rects.some(
          (rect) =>
            event.clientX >= rect.left &&
            event.clientX <= rect.right &&
            event.clientY >= rect.top &&
            event.clientY <= rect.bottom
        )
      )
        return link;
    }
    return undefined;
  };
  const onPointer = (event: MouseEvent): void => {
    const link = hit(event);
    if (event.type === "mousemove") {
      if (link) showTooltip(link);
      else clearTooltip();
      return;
    }
    if (!link || !modified(event) || event.button !== 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === "click") {
      clearTooltip();
      deps.open(link.source);
    }
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") clearTooltip();
  };
  const hide = (): void => {
    clearTooltip();
    for (const link of links.values()) {
      link.rects = [];
      for (const button of link.buttons) button.style.display = "none";
    }
  };
  const blur = (): void => {
    clearTooltip();
  };
  const refresh = (): void => {
    const seen = new Set<Element>();
    try {
      const snapshot = deps.snapshot();
      if (snapshot !== previousSnapshot || !root) {
        root = JSON.parse(JSON.stringify(snapshot)) as NodeJSON;
        previousSnapshot = snapshot;
      }
      const textOf = (node: NodeJSON): string =>
        node.text ?? (node.content ?? []).map(textOf).join("");
      const visit = (node: NodeJSON, position: number): number => {
        // JSON omits `content` for both empty containers and leaf nodes. Only
        // the native schema knows whether they occupy two positions or one.
        const size = node.type === "doc" ? 0 : deps.nodeSize(position);
        if (node.type !== "doc" && size < 1) return 0;
        if (node.content) {
          let offset = position + (node.type === "doc" ? 0 : 1);
          for (const child of node.content ?? []) {
            const count = visit(child, offset);
            offset += count;
          }
        }
        const annotation = node.attrs?.annotation,
          coordinates = readPDFPosition(annotation?.position);
        if (
          node.type !== "highlight" ||
          !annotation?.attachmentURI ||
          !coordinates ||
          !marker.test(textOf(node))
        )
          return size;
        const dom = deps.nodeDOM(position);
        if (dom?.nodeType !== 1 || !win) return size;
        const element = dom as Element;
        const walker = deps.doc.createTreeWalker(element, 4),
          leaves: { node: Node; start: number; end: number }[] = [];
        let leaf: Node | null,
          text = "";
        while ((leaf = walker.nextNode())) {
          const start = text.length;
          text += leaf.textContent ?? "";
          leaves.push({ node: leaf, start, end: text.length });
        }
        const match = marker.exec(text);
        if (!match) return size;
        const start = match.index,
          end = start + match[0].length;
        const first = leaves.find((part) => part.end > start),
          last = leaves.find((part) => part.end >= end);
        if (!first || !last) return size;
        const range = deps.doc.createRange();
        range.setStart(first.node, start - first.start);
        range.setEnd(last.node, end - last.start);
        const rects = Array.from(range.getClientRects()).filter(
          (rect) =>
            rect.width > 0 &&
            rect.height > 0 &&
            rect.top >= 0 &&
            rect.bottom <= win.innerHeight &&
            rect.left >= 0 &&
            rect.right <= win.innerWidth
        );
        if (!rects.length) return size;
        seen.add(element);
        const source: NoteSource = {
          attachmentURI: annotation.attachmentURI,
          pageLabel: annotation.pageLabel ?? String(coordinates.pageIndex + 1),
          position: coordinates
        };
        const link = links.get(element) ?? { source, rects, buttons: [] };
        link.source = source;
        link.rects = rects;
        links.set(element, link);
        while (link.buttons.length > rects.length) {
          const button = link.buttons.pop();
          if (button) remove(button);
        }
        rects.forEach((rect, index) => {
          let button = link.buttons[index];
          if (!button) {
            button = deps.doc.createElement("button");
            button.type = "button";
            button.dataset.action = "jump-note-source";
            button.setAttribute("role", "link");
            button.style.cssText =
              "position:fixed;z-index:2;display:block;min-width:0;min-height:0;box-shadow:none;padding:0;margin:0;background:transparent;color:inherit;border:0;border-bottom:1px solid currentColor;border-radius:2px;cursor:pointer;box-sizing:border-box;";
            // Enter on the focused link remains available without a pointing device.
            button.addEventListener("click", (event) => {
              if (event.detail === 0) {
                event.preventDefault();
                clearTooltip();
                deps.open(link.source);
              }
            });
            button.addEventListener("focus", () => {
              showTooltip(link);
            });
            button.addEventListener("blur", clearTooltip);
            deps.doc.body.append(button);
            link.buttons.push(button);
          }
          button.tabIndex = index === 0 ? 0 : -1;
          button.setAttribute("aria-label", label(source));
          button.style.display = "block";
          button.style.pointerEvents = "none";
          button.style.left = `${String(rect.left)}px`;
          button.style.top = `${String(rect.top)}px`;
          button.style.width = `${String(rect.width)}px`;
          button.style.height = `${String(rect.height)}px`;
        });
        return size;
      };
      visit(root, 0);
    } catch {
      /* Detached note frames have no actionable sources. */
    }
    for (const [element, link] of links)
      if (!seen.has(element)) {
        link.buttons.forEach(remove);
        links.delete(element);
      }
  };
  const pointerEvents = ["pointerdown", "mousedown", "click", "mousemove"] as const;
  for (const name of pointerEvents) deps.doc.addEventListener(name, onPointer, true);
  deps.doc.addEventListener("keydown", onKey, true);
  deps.doc.addEventListener("keyup", onKey, true);
  deps.doc.addEventListener("scroll", hide, true);
  win?.addEventListener("resize", hide);
  win?.addEventListener("blur", blur);
  return {
    refresh,
    dispose() {
      try {
        for (const name of pointerEvents) deps.doc.removeEventListener(name, onPointer, true);
        deps.doc.removeEventListener("keydown", onKey, true);
        deps.doc.removeEventListener("keyup", onKey, true);
        deps.doc.removeEventListener("scroll", hide, true);
        win?.removeEventListener("resize", hide);
        win?.removeEventListener("blur", blur);
      } catch {
        /* Closed iframe. */
      }
      clearTooltip();
      for (const link of links.values()) link.buttons.forEach(remove);
      links.clear();
    }
  };
}
