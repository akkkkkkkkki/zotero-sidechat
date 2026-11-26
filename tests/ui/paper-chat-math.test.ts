/* @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import { renderPaperMarkdown } from "../../src/ui/paper-chat-math.js";

function render(source: string) {
  const root = document.createElement("div");
  document.body.append(root);
  renderPaperMarkdown(root, source);
  return root;
}
afterEach(() => {
  document.body.replaceChildren();
});

describe("paper-chat mathematical answers", () => {
  it("renders both inline conventions while preserving ordinary Markdown", () => {
    const root = render(String.raw`**定义**：$x_i^2$ 与 \(\frac{a}{b}\)。`);
    expect(root.querySelectorAll(".katex")).toHaveLength(2);
    expect(root.querySelector("strong")?.textContent).toBe("定义");
    expect(root.querySelectorAll("math")).toHaveLength(2);
    expect(root.querySelector("annotation")?.textContent).toBe("x_i^2");
  });

  it("protects multiline aligned formulas and matrices from Markdown", () => {
    const root = render(String.raw`前文
$$
\begin{aligned}
x &= a * b \\
y &= \frac{1}{2}
\end{aligned}
$$
\[\begin{bmatrix}1&2\\3&4\end{bmatrix}\]
后文`);
    expect(root.querySelectorAll(".katex-display")).toHaveLength(2);
    expect(root.querySelectorAll("em")).toHaveLength(0);
    expect(root.textContent).toContain("后文");
  });

  it("leaves code, prices, escaped dollars and link URLs untouched", () => {
    const root = render(
      "`$code$`\n\n```latex\n\\[code\\]\n```\n\n$5 and $10; \\$literal. $x$ [link](https://example.com/$value$)"
    );
    expect(root.querySelectorAll(".katex")).toHaveLength(1);
    expect(root.querySelector("code")?.textContent).toBe("$code$");
    expect(root.textContent).toContain("$5 and $10");
    expect(root.querySelector("a")?.getAttribute("href")).toBe("https://example.com/$value$");
  });

  it("renders a growing stream only after the closing delimiter arrives", () => {
    const partial = render("答案 $a*b*c");
    expect(partial.textContent).toBe("答案 $a*b*c");
    expect(partial.querySelector("em")).toBeNull();
    const root = render(String.raw`结果 \[\frac{a}{b}`);
    expect(root.querySelector(".katex")).toBeNull();
    expect(root.textContent).toContain(String.raw`\[\frac{a}{b}`);
    renderPaperMarkdown(root, String.raw`结果 \[\frac{a}{b}\]`);
    expect(root.querySelector(".katex")).not.toBeNull();
    expect(root.textContent).not.toContain("ZOTEROMATHTOKEN");
  });

  it("falls back to the original invalid formula without losing valid neighbors", () => {
    const root = render(String.raw`$\unknowncommand{x}$ 与 $y^2$`);
    expect(root.querySelectorAll(".katex")).toHaveLength(1);
    expect(root.textContent).toContain(String.raw`$\unknowncommand{x}$`);
  });

  it("does not execute model HTML or enable trusted TeX HTML commands", () => {
    const root = render(
      String.raw`<img src=x onerror=alert(1)> $\href{javascript:alert(1)}{x}$ $\htmlStyle{background:url(https://example.com)}{x}$`
    );
    expect(root.querySelector("img,script,iframe,a[href],*[onerror]")).toBeNull();
    expect(root.innerHTML).not.toContain('style="background:url');
    expect(root.textContent).toContain("<img src=x onerror=alert(1)>");
  });

  it("keeps placeholder-looking source literal and supports a different owner document", () => {
    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const doc = iframe.contentDocument;
    if (!doc) throw new Error("Missing iframe document");
    const root = doc.createElement("div");
    renderPaperMarkdown(root, "ZOTEROMATHTOKEN0ENDTOKEN $x$");
    expect(root.querySelector(".katex")?.ownerDocument).toBe(doc);
    expect(root.textContent).toContain("ZOTEROMATHTOKEN0ENDTOKEN");
  });
});
