/** Turn model page markers into native PDF navigation without changing stored answers. */
export function linkPaperPages(root: HTMLElement, jump: (page: number) => void): void {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, 4 /* SHOW_TEXT */);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.parentElement?.closest("a, button, code, pre, .katex, math")) nodes.push(node);
  }
  for (const node of nodes) {
    const text = node.data;
    const matches = [...text.matchAll(/\[p\.\s*([1-9]\d*)\]/giu)];
    if (!matches.length) continue;
    const fragment = doc.createDocumentFragment();
    let cursor = 0;
    let previousPage = 0;
    for (const match of matches) {
      const page = Number(match[1]);
      if (!Number.isSafeInteger(page)) continue;
      const between = text.slice(cursor, match.index);
      fragment.append(doc.createTextNode(between));
      if (page !== previousPage || between.trim()) {
        const button = doc.createElementNS(
          "http://www.w3.org/1999/xhtml",
          "button"
        ) as HTMLButtonElement;
        button.type = "button";
        button.className = "zotero-ai-paper-page-citation";
        button.dataset.page = String(page);
        button.textContent = `第 ${String(page)} 页 ↗`;
        button.title = `跳到当前论文的 PDF 第 ${String(page)} 页`;
        button.setAttribute("aria-label", button.title);
        button.addEventListener("click", () => {
          jump(page);
        });
        fragment.append(button);
      }
      previousPage = page;
      cursor = match.index + match[0].length;
    }
    fragment.append(doc.createTextNode(text.slice(cursor)));
    node.replaceWith(fragment);
  }
}
