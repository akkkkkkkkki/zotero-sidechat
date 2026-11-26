/** GFM pipe rows: escaped pipes belong to the cell, including inside code. */
export function tableCells(line: string): string[] | null {
  const value = line.trim();
  const cells: string[] = [];
  let cell = "",
    separators = 0;
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i] ?? "";
    if (char === "\\" && i + 1 < value.length) {
      const next = value[i + 1] ?? "";
      cell += next === "|" ? next : char + next;
      i += 1;
    } else if (char === "|") {
      cells.push(cell.trim());
      cell = "";
      separators += 1;
    } else cell += char;
  }
  if (!separators) return null;
  cells.push(cell.trim());
  if (value.startsWith("|")) cells.shift();
  if (cell === "" && value.endsWith("|")) cells.pop();
  return cells;
}

export function tableHeader(header: string, delimiter: string) {
  const cells = tableCells(header),
    rules = tableCells(delimiter);
  if (
    !cells?.length ||
    cells.length !== rules?.length ||
    !rules.every((rule) => /^:?-{3,}:?$/u.test(rule))
  )
    return null;
  const align = rules.map((rule): "left" | "center" | "right" =>
    rule.endsWith(":") ? (rule.startsWith(":") ? "center" : "right") : "left"
  );
  return { cells, align };
}

export const MARKDOWN_TABLE_CSS = `
  .zotero-ai-markdown-table { max-width:100%; min-width:0; overflow-x:auto; margin:12px 0; scrollbar-width:thin; }
  .zotero-ai-markdown-table:focus-visible { outline:1px solid currentColor; outline-offset:2px; }
  .zotero-ai-markdown-table table { width:100%; border-collapse:collapse; font:inherit; font-size:.94em; line-height:1.6; }
  .zotero-ai-markdown-table th,.zotero-ai-markdown-table td { min-width:6em; max-width:24em; padding:8px 10px; vertical-align:top; white-space:normal; overflow-wrap:anywhere; border-bottom:1px solid color-mix(in srgb,currentColor 16%,transparent); }
  .zotero-ai-markdown-table th { font-weight:600; background:color-mix(in srgb,currentColor 5%,transparent); }
  .zotero-ai-markdown-table tbody tr:last-child td { border-bottom:0; }
`;
