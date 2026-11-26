/* @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPaperChatSidebar } from "../../src/platform/paper-chat-sidebar.js";

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.replaceChildren();
});
function fixture() {
  document.body.innerHTML = `<item-pane-sidenav><button data-pane="chat">Chat</button><button data-pane="info">Info</button><button data-pane="context-notes">Notes</button></item-pane-sidenav>
    <item-details><div class="zotero-view-item-main"><header>Paper A</header><div class="zotero-view-item"><div data-pane="info">Metadata</div><item-pane-custom-section><div id="body"></div></item-pane-custom-section></div></div></item-details>`;
  const open = vi.fn(() => Promise.resolve());
  const sidebar = createPaperChatSidebar(open, vi.fn());
  sidebar.configure("chat");
  const body = document.getElementById("body");
  if (!body) throw new Error("Missing fixture body");
  const root = document.createElement("div");
  root.className = "zotero-ai-paper-chat";
  const input = document.createElement("textarea");
  input.value = "Unsent draft";
  root.append(input);
  sidebar.mount(body, root);
  cleanups.push(() => {
    sidebar.dispose();
  });
  return { sidebar, open, root, body, input };
}
describe("independent paper chat sidebar", () => {
  it("mounts outside metadata and preserves the same draft/view when switching to information or notes", () => {
    const f = fixture();
    expect(f.root.closest(".zotero-view-item")).toBeNull();
    const host = f.root.closest<HTMLElement>(".zotero-ai-paper-chat-sidebar");
    expect(host?.hidden).toBe(true);
    document.querySelector<HTMLButtonElement>('[data-pane="chat"]')?.click();
    expect(f.open).toHaveBeenCalledWith(document);
    expect(host?.hidden).toBe(false);
    expect(document.querySelector("item-details")?.hasAttribute("data-paper-chat-open")).toBe(true);
    for (const pane of ["info", "context-notes"]) {
      document.querySelector<HTMLButtonElement>(`[data-pane="${pane}"]`)?.click();
      expect(host?.hidden).toBe(true);
      expect(document.querySelector("item-details")?.hasAttribute("data-paper-chat-open")).toBe(
        false
      );
      document.querySelector<HTMLButtonElement>('[data-pane="chat"]')?.click();
      expect(host?.hidden).toBe(false);
      expect(host?.firstElementChild).toBe(f.root);
      expect(f.input.value).toBe("Unsent draft");
    }
  });
  it("handles keyboard navigation and keeps invalid selections on metadata", () => {
    const f = fixture();
    document
      .querySelector('[data-pane="chat"]')
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(f.open).toHaveBeenCalledOnce();
    f.sidebar.setEnabled(f.body, false);
    expect(document.querySelector("item-details")?.hasAttribute("data-paper-chat-open")).toBe(
      false
    );
    f.sidebar.setEnabled(f.body, true);
    expect(document.querySelector("item-details")?.hasAttribute("data-paper-chat-open")).toBe(true);
    f.sidebar.dispose();
    expect(document.querySelector(".zotero-ai-paper-chat-sidebar")).toBeNull();
    expect(document.querySelector("[data-paper-chat-section]")).toBeNull();
    expect(document.querySelector("[data-paper-chat-open]")).toBeNull();
    document.querySelector<HTMLButtonElement>('[data-pane="chat"]')?.click();
    expect(f.open).toHaveBeenCalledOnce();
  });
});
