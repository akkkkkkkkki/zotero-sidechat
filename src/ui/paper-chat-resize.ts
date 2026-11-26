/** View-local resize controls. No conversation data or requests are changed. */
export function createPaperChatResize(
  root: HTMLElement,
  composer: HTMLElement,
  refreshInput: () => void
) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  let endDrag: (() => void) | null = null;
  const controls: HTMLElement[] = [];
  const hasAttachments = (): boolean =>
    Boolean(composer.querySelector(".zotero-ai-paper-chat-attachments:not([hidden])"));
  const sizeCards = (): void => {
    // Use actual height: native sidebar/window constraints can also shrink the composer.
    const height = composer.getBoundingClientRect().height;
    if (!height) return;
    // Auto height depends on the cards themselves; size from the available space
    // instead to avoid a feedback loop keeping the first attachment tiny.
    const available = composer.dataset.resized === "true" ? height : root.clientHeight * 0.55;
    const size = Math.round(Math.max(40, Math.min(88, available - 106)));
    composer.dataset.compactCards = String(size < 64);
    composer.style.setProperty(
      "--pc-card-lines",
      String(Math.max(1, Math.floor((size - 34) / 15.4)))
    );
    const value = `${String(size)}px`;
    if (composer.style.getPropertyValue("--pc-card-size") !== value)
      composer.style.setProperty("--pc-card-size", value);
  };
  const observer = win?.ResizeObserver ? new win.ResizeObserver(sizeCards) : null;
  observer?.observe(composer);
  const make = (kind: "panel" | "input"): HTMLElement => {
    const handle = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
    handle.className = "zotero-ai-paper-chat-resize";
    handle.dataset.resize = kind;
    handle.tabIndex = 0;
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-orientation", "horizontal");
    const name = kind === "panel" ? "调整聊天区高度" : "调整输入区高度";
    handle.setAttribute("aria-label", name);
    handle.title = `${name}；双击恢复自动高度，方向键微调`;
    const target = kind === "panel" ? root : composer;
    const property = kind === "panel" ? "--pc-manual-height" : "--pc-composer-height";
    const bounds = (): [number, number] => {
      const available =
        parseFloat(root.style.getPropertyValue("--pc-available-height")) ||
        Math.max(240, (win?.innerHeight ?? 700) - 230);
      const max = kind === "panel" ? available : Math.max(110, root.clientHeight * 0.55);
      return [Math.min(kind === "panel" ? 280 : hasAttachments() ? 146 : 110, max), max];
    };
    const setHeight = (height: number): void => {
      const [min, max] = bounds();
      const next = Math.round(Math.min(max, Math.max(min, height)));
      target.style.setProperty(property, `${String(next)}px`);
      if (kind === "input") {
        composer.dataset.resized = "true";
        refreshInput();
        sizeCards();
      }
      handle.setAttribute("aria-valuemin", String(Math.round(min)));
      handle.setAttribute("aria-valuemax", String(Math.round(max)));
      handle.setAttribute("aria-valuenow", String(next));
    };
    const reset = (): void => {
      target.style.removeProperty(property);
      if (kind === "input") {
        delete composer.dataset.resized;
        composer.style.removeProperty("--pc-card-size");
        delete composer.dataset.compactCards;
        composer.style.removeProperty("--pc-card-lines");
      }
      handle.removeAttribute("aria-valuenow");
      if (kind === "input") refreshInput();
    };
    handle.addEventListener("dblclick", reset);
    handle.addEventListener("keydown", (event) => {
      if (event.key === "Home") {
        event.preventDefault();
        reset();
      } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        const direction = (event.key === "ArrowDown" ? 1 : -1) * (kind === "panel" ? 1 : -1);
        setHeight(target.getBoundingClientRect().height + direction * (event.shiftKey ? 40 : 10));
      }
    });
    handle.addEventListener("pointerdown", (event) => {
      if (!win || event.button !== 0) return;
      event.preventDefault();
      endDrag?.();
      const startY = event.clientY;
      const startHeight = target.getBoundingClientRect().height;
      const move = (next: PointerEvent): void => {
        if (next.pointerId !== event.pointerId) return;
        next.preventDefault();
        setHeight(startHeight + (next.clientY - startY) * (kind === "panel" ? 1 : -1));
      };
      const finish = (): void => {
        win.removeEventListener("pointermove", move, true);
        win.removeEventListener("pointerup", finish, true);
        win.removeEventListener("pointercancel", finish, true);
        win.removeEventListener("blur", finish);
        delete handle.dataset.dragging;
        endDrag = null;
      };
      endDrag = finish;
      handle.dataset.dragging = "true";
      win.addEventListener("pointermove", move, true);
      win.addEventListener("pointerup", finish, true);
      win.addEventListener("pointercancel", finish, true);
      win.addEventListener("blur", finish);
    });
    controls.push(handle);
    return handle;
  };
  return {
    panel: make("panel"),
    input: make("input"),
    dispose() {
      endDrag?.();
      observer?.disconnect();
      for (const control of controls) control.remove();
    }
  };
}
