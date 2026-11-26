/* @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { renderMarkdown } from "../../src/ui/markdown.js";
import { renderPaperMarkdown } from "../../src/ui/paper-chat-math.js";

const example = `第 1 页的逻辑是：
| 路线 | 怎么做 | 作者认为的不足 |
|---|---|---|
| **纯文本推理** | 把时空推理过程表达成文字 CoT | 文字冗长，难以精确描述复杂动态 |
| **外部几何模块** | 用额外模型提供几何特征、空间定位等 | 增加推理复杂度，能力不完全内生 |

所以这里针对的是第二类。`;

describe("Markdown tables in model answers", () => {
  it("renders the reported Chinese comparison with header, rows and surrounding prose", () => {
    const root = document.createElement("div");
    renderPaperMarkdown(root, example);
    expect(root.querySelectorAll("thead th")).toHaveLength(3);
    expect(root.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(root.querySelector("td strong")?.textContent).toBe("纯文本推理");
    expect(root.querySelectorAll("p")).toHaveLength(2);
    expect(root.textContent).not.toContain("|---|");
    expect(root.querySelector('[role="region"]')?.getAttribute("tabindex")).toBe("0");
  });

  it("handles alignment, missing cells, extra cells and escaped pipes without outer borders", () => {
    const root = document.createElement("div");
    renderMarkdown(
      root,
      "A | B | C\n:--- | :---: | ---:\n`a\\|b` | [link](https://example.com)\nx | y | z | ignored"
    );
    expect(Array.from(root.querySelectorAll("th")).map((cell) => cell.style.textAlign)).toEqual([
      "left",
      "center",
      "right"
    ]);
    expect(root.querySelector("td code")?.textContent).toBe("a|b");
    expect(root.querySelector("td a")?.getAttribute("href")).toBe("https://example.com/");
    expect(root.querySelectorAll("td")).toHaveLength(6);
    expect(root.querySelectorAll("td")[2]?.textContent).toBe("");
    expect(root.textContent).not.toContain("ignored");
  });

  it("preserves inline formulas and treats untrusted HTML as text in table cells", () => {
    const root = document.createElement("div");
    renderPaperMarkdown(
      root,
      String.raw`| 公式 | 内容 |
| --- | --- |
| $P(x|y)$ | <img src=x onerror=alert(1)> |
| \(x_i^2\) | [bad](javascript:alert) |`
    );
    expect(root.querySelectorAll("td .katex")).toHaveLength(2);
    expect(root.querySelectorAll("td")).toHaveLength(4);
    expect(root.querySelector("img")).toBeNull();
    expect(root.querySelector("a")?.hasAttribute("href")).toBe(false);
  });

  it("rerenders streamed tables and keeps incomplete delimiters and fenced examples literal", () => {
    const root = document.createElement("div");
    renderMarkdown(root, "| A | B |\n| --");
    expect(root.querySelector("table")).toBeNull();
    renderMarkdown(root, "| A | B |\n| --- | --- |\n| one |");
    expect(root.querySelectorAll("td")).toHaveLength(2);
    renderMarkdown(root, "```md\n" + example + "\n```");
    expect(root.querySelector("table")).toBeNull();
    expect(root.querySelector("code")?.textContent).toBe(example);
    renderMarkdown(root, "A | B\n--- | --- | ---\nnot a table");
    expect(root.querySelector("table")).toBeNull();
  });
});
