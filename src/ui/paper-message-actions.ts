/** Compact per-message controls; clipboard failures stay visible beside the action. */
export function createPaperMessageActions(
  doc: Document,
  content: string,
  retry?: { label: string; action: string; run: () => void },
  copyText?: (text: string) => void | Promise<void>
): HTMLElement {
  const element = <K extends keyof HTMLElementTagNameMap>(name: K): HTMLElementTagNameMap[K] =>
    doc.createElementNS("http://www.w3.org/1999/xhtml", name) as HTMLElementTagNameMap[K];
  const bar = element("div");
  bar.className = "zotero-ai-paper-chat-message-actions";
  const control = (label: string, action: string, paths: string[]): HTMLButtonElement => {
    const button = element("button");
    button.type = "button";
    button.dataset.action = action;
    button.title = label;
    button.setAttribute("aria-label", label);
    const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "zotero-ai-paper-chat-icon");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.6");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    for (const d of paths) {
      const path = doc.createElementNS(svg.namespaceURI, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    button.append(svg);
    bar.append(button);
    return button;
  };
  const copyPaths = ["M9 9h11v11H9z", "M15 5V3H3v12h2"];
  const copy = control("复制", "copy-paper-message", copyPaths);
  let resetTimer: ReturnType<typeof setTimeout> | undefined;
  const showCopied = (copied: boolean): void => {
    const svg = copy.querySelector("svg");
    if (!svg) return;
    svg.replaceChildren(
      ...(copied ? ["M5 12l4 4L19 6"] : copyPaths).map((d) => {
        const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", d);
        return path;
      })
    );
    copy.title = copied ? "已复制" : "复制";
    copy.setAttribute("aria-label", copy.title);
  };
  const feedback = element("span");
  feedback.setAttribute("role", "status");
  copy.addEventListener("click", () => {
    if (resetTimer !== undefined) clearTimeout(resetTimer);
    resetTimer = undefined;
    showCopied(false);
    feedback.textContent = "";
    copy.disabled = true;
    void (async () => {
      try {
        if (copyText) await copyText(content);
        else {
          const clipboard = doc.defaultView?.navigator.clipboard;
          if (!clipboard) throw new Error("Clipboard unavailable");
          await clipboard.writeText(content);
        }
        showCopied(true);
        resetTimer = setTimeout(() => {
          showCopied(false);
          resetTimer = undefined;
        }, 2000);
      } catch {
        feedback.textContent = "复制失败，请选中文字复制";
      } finally {
        copy.disabled = false;
      }
    })();
  });
  if (retry) {
    const again = control(retry.label, retry.action, [
      "M20 7v5h-5",
      "M20 12a8 8 0 1 0-2.4 5.7",
      "M20 12a8 8 0 0 0-2.4-5.7"
    ]);
    again.addEventListener("click", () => {
      again.disabled = true;
      retry.run();
    });
  }
  bar.append(feedback);
  return bar;
}
