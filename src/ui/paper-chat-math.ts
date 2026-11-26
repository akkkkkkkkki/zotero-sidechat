import { renderToString } from "katex";
import { renderMarkdown } from "./markdown.js";

type Formula = { raw: string; tex: string; display: boolean; complete: boolean };
const cache = new Map<string, string | null>();

function escaped(source: string, index: number): boolean {
  let count = 0;
  for (let i = index - 1; i >= 0 && source[i] === "\\"; i -= 1) count += 1;
  return count % 2 === 1;
}

/** Protect math before Markdown can interpret its operators and line breaks. */
function protectMath(source: string) {
  let prefix = "ZOTEROMATHTOKEN";
  while (source.includes(prefix)) prefix += "X";
  const formulas: Formula[] = [];
  let text = "";
  for (let i = 0; i < source.length; ) {
    // Leave Markdown link destinations untouched.
    if (source.startsWith("](", i)) {
      const close = source.indexOf(")", i + 2);
      if (close >= 0) {
        text += source.slice(i, close + 1);
        i = close + 1;
        continue;
      }
    }
    // Code fences and code spans are literal, including incomplete fences.
    if (source[i] === "`" || (source[i] === "~" && source.slice(i, i + 3) === "~~~")) {
      const char = source[i];
      let end = i + 1;
      while (source[end] === char) end += 1;
      const fence = source.slice(i, end);
      const close = source.indexOf(fence, end);
      const stop = close < 0 ? source.length : close + fence.length;
      text += source.slice(i, stop);
      i = stop;
      continue;
    }
    const open = ["$$", "\\[", "\\(", "$"].find((delimiter) => source.startsWith(delimiter, i));
    if (!open || escaped(source, i)) {
      text += source[i] ?? "";
      i += 1;
      continue;
    }
    const singleDollar = open === "$";
    if (singleDollar && /\s/u.test(source[i + 1] ?? " ")) {
      text += "$";
      i += 1;
      continue;
    }
    const closing = open === "\\[" ? "\\]" : open === "\\(" ? "\\)" : open;
    let close = source.indexOf(closing, i + open.length);
    while (close >= 0 && escaped(source, close))
      close = source.indexOf(closing, close + closing.length);
    if (singleDollar && close < 0 && !/\d/u.test(source[i + 1] ?? "")) {
      const newline = source.indexOf("\n", i);
      const end = newline < 0 ? source.length : newline;
      text += `${prefix}${String(formulas.length)}ENDTOKEN`;
      formulas.push({ raw: source.slice(i, end), tex: "", display: false, complete: false });
      i = end;
      continue;
    }
    // A price such as "$5 and $10" must not consume the next dollar expression.
    if (
      singleDollar &&
      (close < 0 ||
        /\s/u.test(source[close - 1] ?? " ") ||
        /\d/u.test(source[close + 1] ?? "") ||
        source.slice(i + 1, close).includes("\n"))
    ) {
      text += "$";
      i += 1;
      continue;
    }
    const end = close < 0 ? source.length : close + closing.length;
    const display = open === "$$" || open === "\\[";
    const token = `${prefix}${String(formulas.length)}ENDTOKEN`;
    formulas.push({
      raw: source.slice(i, end),
      tex: source.slice(i + open.length, close < 0 ? end : close),
      display,
      complete: close >= 0
    });
    text += display ? `\n\n${token}\n\n` : token;
    i = end;
  }
  return { text, prefix, formulas };
}

function mathNode(doc: Document, formula: Formula): Node {
  const fallback = () => doc.createTextNode(formula.raw);
  if (!formula.complete || !formula.tex.trim() || formula.tex.length > 20_000) return fallback();
  const key = `${String(formula.display)}:${formula.tex}`;
  try {
    let html = cache.get(key);
    if (html === undefined) {
      html = renderToString(formula.tex, {
        displayMode: formula.display,
        throwOnError: true,
        trust: false,
        strict: "ignore",
        maxExpand: 1000,
        maxSize: 20,
        output: "htmlAndMathml"
      });
      if (html.length > 500_000) html = null;
      if (cache.size >= 128) cache.clear();
      cache.set(key, html);
    }
    if (html === null) return fallback();
    const Parser = doc.defaultView?.DOMParser;
    if (!Parser) return fallback();
    // Only KaTeX-generated markup reaches the parser, never model-provided HTML.
    // Import into the owner document: Zotero has XHTML chrome documents, and
    // KaTeX's browser render() otherwise relies on a global HTML document.
    const parsed = new Parser().parseFromString(html, "text/html");
    const span = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
    span.dataset.latex = formula.raw;
    span.className = `zotero-ai-paper-chat-math${formula.display ? " zotero-ai-paper-chat-math-display" : ""}`;
    for (const child of Array.from(parsed.body.childNodes))
      span.append(doc.importNode(child, true));
    return span;
  } catch {
    if (cache.size >= 128) cache.clear();
    cache.set(key, null);
    return fallback();
  }
}

export function renderPaperMarkdown(target: HTMLElement, source: string): void {
  const { text, prefix, formulas } = protectMath(source);
  renderMarkdown(target, text);
  if (!formulas.length) return;
  const doc = target.ownerDocument;
  const walker = doc.createTreeWalker(target, 4 /* SHOW_TEXT */);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    if (walker.currentNode.textContent?.includes(prefix)) nodes.push(walker.currentNode as Text);
  }
  const pattern = new RegExp(`${prefix}(\\d+)ENDTOKEN`, "gu");
  for (const node of nodes) {
    const value = node.data;
    const fragment = doc.createDocumentFragment();
    let cursor = 0;
    for (const match of value.matchAll(pattern)) {
      fragment.append(doc.createTextNode(value.slice(cursor, match.index)));
      const formula = formulas[Number(match[1])];
      fragment.append(formula ? mathNode(doc, formula) : doc.createTextNode(match[0]));
      cursor = match.index + match[0].length;
    }
    fragment.append(doc.createTextNode(value.slice(cursor)));
    node.replaceWith(fragment);
  }
}
