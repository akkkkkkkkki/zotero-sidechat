/** Fit a standalone sidebar, independently of the metadata scroll position. */
function fitStandaloneChat(root: HTMLElement, host: HTMLElement): () => void {
  const win = root.ownerDocument.defaultView;
  if (!win) return () => undefined;
  const measure = (): void => {
    if (!host.clientHeight) return;
    const style = win.getComputedStyle(host);
    const height =
      host.clientHeight -
      (parseFloat(style.paddingTop) || 0) -
      (parseFloat(style.paddingBottom) || 0);
    root.style.setProperty("--pc-available-height", `${String(Math.max(0, Math.floor(height)))}px`);
  };
  const observer = new win.ResizeObserver(measure);
  observer.observe(host);
  measure();
  return () => {
    observer.disconnect();
    root.style.removeProperty("--pc-available-height");
  };
}

/** Fit the chat to its native scroll viewport, excluding the section header. */
export function fitPaperChatLayout(root: HTMLElement): () => void {
  const host = root.closest<HTMLElement>(".zotero-ai-paper-chat-sidebar");
  if (host) return fitStandaloneChat(root, host);
  const win = root.ownerDocument.defaultView;
  const section = root.closest<HTMLElement>("item-pane-custom-section");
  const viewport = root.closest<HTMLElement>(".zotero-view-item");
  if (!win || !section || !viewport) return () => undefined;

  const previousShrink = section.style.flexShrink;
  section.style.flexShrink = "0";
  let frame: number | null = null;
  let disposed = false;
  let lastViewportSize = "";
  let wasAligned = false;
  const viewportSize = (): string =>
    `${String(viewport.clientWidth)}:${String(viewport.clientHeight)}`;
  const isAligned = (): boolean => {
    const s = section.getBoundingClientRect(),
      v = viewport.getBoundingClientRect();
    return s.bottom > v.top && s.top <= v.top + 40;
  };
  const onScroll = (): void => {
    // Ignore scroll anchoring caused by a resize until that resize is measured.
    if (viewportSize() === lastViewportSize) wasAligned = isAligned();
  };
  viewport.addEventListener("scroll", onScroll);
  const measure = (): void => {
    frame = null;
    if (disposed || !root.isConnected || viewport.clientHeight === 0) return;
    const sectionRect = section.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    if (!rootRect.height) return; // Hidden/collapsed tabs are measured on reopening.
    const style = win.getComputedStyle(viewport);
    const padding = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
    const chromeHeight = Math.max(0, sectionRect.height - rootRect.height);
    const height = Math.max(180, Math.floor(viewport.clientHeight - padding - chromeHeight - 2));
    const value = `${String(height)}px`;
    if (root.style.getPropertyValue("--pc-available-height") !== value) {
      root.style.setProperty("--pc-available-height", value);
    }
    const viewportRect = viewport.getBoundingClientRect();
    const size = viewportSize();
    // Reflow above this section changes its offset. Keep the visible chat
    // aligned after a splitter/window resize without hijacking other panes.
    if (lastViewportSize && size !== lastViewportSize && (wasAligned || isAligned())) {
      viewport.scrollTop +=
        section.getBoundingClientRect().top - viewportRect.top - viewport.clientTop;
    }
    lastViewportSize = size;
    wasAligned = isAligned();
  };
  const schedule = (): void => {
    if (!disposed && frame === null) frame = win.requestAnimationFrame(measure);
  };
  const observer = new win.ResizeObserver(schedule);
  observer.observe(viewport);
  observer.observe(section);
  win.addEventListener("resize", schedule);
  const wheel = (event: WheelEvent): void => {
    if (root.closest("collapsible-section:not([open])")) return;
    if (
      event.defaultPrevented ||
      event.ctrlKey ||
      event.shiftKey ||
      !event.deltaY ||
      Math.abs(event.deltaX) > Math.abs(event.deltaY)
    )
      return;
    const target = event.target as Element | null;
    // Native scrolling remains available inside text, quotes and formulas.
    // Blank side margins and toolbar/composer chrome scroll the conversation,
    // rather than pushing this entire section behind Zotero's article header.
    if (
      target?.closest(
        ".zotero-ai-paper-chat-messages,.zotero-ai-paper-chat-pending,textarea,select,input"
      )
    )
      return;
    const messages = root.querySelector<HTMLElement>(".zotero-ai-paper-chat-messages");
    if (!messages) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? messages.clientHeight : 1;
    messages.scrollTop += event.deltaY * unit;
  };
  section.addEventListener("wheel", wheel, { passive: false });
  schedule();
  return () => {
    disposed = true;
    observer.disconnect();
    viewport.removeEventListener("scroll", onScroll);
    win.removeEventListener("resize", schedule);
    section.removeEventListener("wheel", wheel);
    if (frame !== null) win.cancelAnimationFrame(frame);
    section.style.flexShrink = previousShrink;
    root.style.removeProperty("--pc-available-height");
  };
}
