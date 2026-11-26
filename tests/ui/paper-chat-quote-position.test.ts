/* @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { captureQuotePosition, resolveQuoteRange } from "../../src/ui/paper-chat-quote-position.js";
import { renderPaperMarkdown } from "../../src/ui/paper-chat-math.js";

describe("answer quote position", () => {
  it("restores the second identical excerpt across formatting and a fresh render", () => {
    const body = document.createElement("div");
    body.innerHTML = "<p>same <strong>words</strong></p><p>same <em>words</em></p>";
    const second = body.lastElementChild;
    if (!second) throw new Error("Missing second passage");
    const selected = document.createRange();
    selected.selectNodeContents(second);
    const sourceRange = captureQuotePosition(body, selected);
    const reopened = body.cloneNode(true) as Element;
    const restored = resolveQuoteRange(reopened, { text: "same words", sourceRange });
    expect(restored?.toString()).toBe("same words");
    if (!restored) throw new Error("Missing restored range");
    expect(reopened.lastElementChild?.contains(restored.startContainer)).toBe(true);
  });
  it("finds older quotes across Markdown blocks and refuses ambiguous or missing excerpts", () => {
    const body = document.createElement("div");
    body.innerHTML = "<p>intro</p><p>chosen <b>line</b></p><p>next line</p><p>line</p>";
    expect(resolveQuoteRange(body, { text: "chosen line\nnext line" })?.toString()).toBe(
      "chosen linenext line"
    );
    expect(resolveQuoteRange(body, { text: "line" })).toBeNull();
    expect(resolveQuoteRange(body, { text: "missing" })).toBeNull();
  });
  it("does not trust a stale offset and relocates a unique excerpt", () => {
    const body = document.createElement("div");
    body.textContent = "new prefix TARGET end";
    const range = resolveQuoteRange(body, {
      text: "TARGET",
      sourceRange: { start: 0, end: 6, text: "TARGET" }
    });
    expect(range?.toString()).toBe("TARGET");
  });
  it("retains formula positions without confusing visual glyphs and TeX", () => {
    const body = document.createElement("div");
    renderPaperMarkdown(body, "before \\(x_i^2\\) after");
    const formula = body.querySelector("[data-latex]");
    if (!formula) throw new Error("Missing formula");
    const range = document.createRange();
    range.selectNodeContents(formula);
    const sourceRange = captureQuotePosition(body, range);
    const reopened = body.cloneNode(true) as Element;
    expect(resolveQuoteRange(reopened, { text: "\\(x_i^2\\)", sourceRange })?.toString()).toBe(
      range.toString()
    );
  });
});
