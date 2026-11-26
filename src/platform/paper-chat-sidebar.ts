/** Keep the native section API for lifecycle/navigation, but render chat beside
 * the metadata scroll viewport, never inside it. No Zotero methods are patched. */
export function createPaperChatSidebar(
  open: (doc: Document) => Promise<void>,
  report: (error: unknown) => void
) {
  type Entry = {
    body: HTMLElement;
    section: HTMLElement;
    container: HTMLElement;
    host: HTMLElement;
    enabled: boolean;
  };
  type State = {
    active: boolean;
    style: HTMLElement;
    click: (event: Event) => void;
    key: (event: KeyboardEvent) => void;
  };
  const entries = new Map<HTMLElement, Entry>();
  const documents = new Map<Document, State>();
  let paneId = "";
  const paint = (doc: Document): void => {
    const active = documents.get(doc)?.active ?? false;
    for (const entry of entries.values()) {
      if (entry.body.ownerDocument !== doc) continue;
      const visible = active && entry.enabled;
      entry.host.hidden = !visible;
      entry.container.toggleAttribute("data-paper-chat-open", visible);
    }
    for (const button of Array.from(
      doc.querySelectorAll<HTMLElement>("item-pane-sidenav [data-pane]")
    )) {
      if (button.dataset.pane === paneId) {
        button.toggleAttribute("data-paper-chat-active", active);
        button.setAttribute("aria-pressed", String(active));
      }
    }
  };
  const setActive = (doc: Document, active: boolean): void => {
    const state = documents.get(doc);
    if (!state) return;
    state.active = active;
    paint(doc);
  };
  const install = (doc: Document): void => {
    if (documents.has(doc)) return;
    const style = doc.createElementNS("http://www.w3.org/1999/xhtml", "style");
    style.textContent = `
      item-pane-custom-section[data-paper-chat-section] { display:none !important; }
      item-details[data-paper-chat-open] .zotero-view-item-main > .zotero-view-item { display:none !important; }
      .zotero-ai-paper-chat-sidebar { display:flex; flex-direction:column; flex:1; min-width:0; min-height:0; overflow:hidden; padding:12px 14px; box-sizing:border-box; }
      .zotero-ai-paper-chat-sidebar[hidden] { display:none !important; }
      .zotero-ai-paper-chat-sidebar > .zotero-ai-paper-chat { height:100%; min-height:0; flex:1; }
      .zotero-ai-paper-chat-sidebar [data-resize=panel] { display:none; }
      item-pane-sidenav [data-paper-chat-active] { background:color-mix(in srgb,CanvasText 10%,transparent); border-radius:5px; }
    `;
    doc.documentElement.append(style);
    const targetButton = (event: Event): HTMLElement | null => {
      const target = event.target as Element | null;
      return target?.closest<HTMLElement>("item-pane-sidenav [data-pane]") ?? null;
    };
    const click = (event: Event): void => {
      const button = targetButton(event);
      if (!button || button.hasAttribute("disabled")) return;
      if (button.dataset.pane === paneId) {
        event.preventDefault();
        event.stopImmediatePropagation();
        setActive(doc, true);
        void open(doc).catch(report);
      } else setActive(doc, false);
    };
    const key = (event: KeyboardEvent): void => {
      if (!["Enter", " "].includes(event.key) || targetButton(event)?.dataset.pane !== paneId)
        return;
      click(event);
    };
    documents.set(doc, { active: false, style, click, key });
    doc.addEventListener("click", click, true);
    doc.addEventListener("keydown", key, true);
  };
  const register = (body: HTMLElement): Entry | null => {
    const existing = entries.get(body);
    if (existing) return existing;
    const section = body.closest<HTMLElement>("item-pane-custom-section");
    const container = body.closest<HTMLElement>("item-details");
    const viewport = body.closest<HTMLElement>(".zotero-view-item");
    if (!section || !container || !viewport?.parentElement) return null;
    const doc = body.ownerDocument;
    install(doc);
    section.setAttribute("data-paper-chat-section", "");
    const host = doc.createElementNS("http://www.w3.org/1999/xhtml", "section");
    host.className = "zotero-ai-paper-chat-sidebar";
    host.setAttribute("aria-label", "SideChat");
    host.hidden = true;
    viewport.parentElement.append(host);
    const entry = { body, section, container, host, enabled: !section.hidden };
    entries.set(body, entry);
    paint(doc);
    return entry;
  };
  return {
    configure(id: string) {
      paneId = id;
    },
    register,
    setEnabled(body: HTMLElement, enabled: boolean) {
      const entry = register(body);
      if (!entry) return;
      entry.enabled = enabled;
      paint(body.ownerDocument);
    },
    mount(body: HTMLElement, root: HTMLElement) {
      const entry = register(body);
      if (!entry) {
        body.replaceChildren(root);
        return;
      }
      entry.host.replaceChildren(root);
      paint(body.ownerDocument);
    },
    show(doc: Document) {
      install(doc);
      setActive(doc, true);
    },
    remove(body: HTMLElement) {
      const entry = entries.get(body);
      if (!entry) return;
      entry.host.remove();
      entry.section.removeAttribute("data-paper-chat-section");
      entry.container.removeAttribute("data-paper-chat-open");
      entries.delete(body);
    },
    dispose() {
      for (const entry of entries.values()) {
        entry.host.remove();
        entry.section.removeAttribute("data-paper-chat-section");
        entry.container.removeAttribute("data-paper-chat-open");
      }
      entries.clear();
      for (const [doc, state] of documents) {
        doc.removeEventListener("click", state.click, true);
        doc.removeEventListener("keydown", state.key, true);
        state.style.remove();
        for (const button of Array.from(doc.querySelectorAll("[data-paper-chat-active]"))) {
          button.removeAttribute("data-paper-chat-active");
          button.removeAttribute("aria-pressed");
        }
      }
      documents.clear();
    }
  };
}
