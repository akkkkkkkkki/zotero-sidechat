import { execFile } from "node:child_process";
import { access, mkdtemp, readFile, realpath, rm, stat } from "node:fs/promises";
import { join, isAbsolute, extname } from "node:path";
import { homedir, tmpdir } from "node:os";
import { findBinary } from "../path-discovery.mjs";

async function executable(name) {
  const found = findBinary(name).path;
  if (found) return found;
  const bundled = join(
    homedir(),
    ".cache/codex-runtimes/codex-primary-runtime/dependencies/native/poppler/bin",
    name
  );
  try {
    await access(bundled);
    return bundled;
  } catch {
    throw new Error(`PDF 图像读取需要 Poppler（${name}），当前未找到。`);
  }
}
function run(command, args, signal) {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { signal, timeout: 90_000, maxBuffer: 2_000_000, encoding: "utf8" },
      (error, stdout) => (error ? reject(error) : resolve(stdout))
    );
  });
}
/** Only the PDF selected by Zotero is exposed; tool calls cannot supply paths. */
export async function openPaperPdf(path, signal) {
  if (typeof path !== "string" || !isAbsolute(path) || extname(path).toLowerCase() !== ".pdf")
    throw new Error("PDF 文件路径无效。");
  const source = await realpath(path);
  const info = await stat(source);
  if (!info.isFile() || info.size > 100 * 1024 * 1024) throw new Error("PDF 不可读或超过 100 MB。");
  const pdfinfo = await executable("pdfinfo"),
    renderer = await executable("pdftoppm");
  const report = await run(pdfinfo, [source], signal);
  const pages = Number(/^Pages:\s*(\d+)/m.exec(report)?.[1]);
  if (!Number.isSafeInteger(pages) || pages < 1)
    throw new Error("无法读取 PDF 页数，文件可能被加密。");
  const directory = await mkdtemp(join(tmpdir(), "zotero-paper-pages-"));
  const rendered = new Map();
  return {
    pages,
    fingerprint: `${source}:${info.size}:${info.mtimeMs}`,
    async image(page, high = false) {
      if (!Number.isInteger(page) || page < 1 || page > pages)
        throw new Error(`页码必须在 1–${pages} 之间。`);
      const key = `${page}-${high ? 2600 : 1800}`;
      if (!rendered.has(key)) {
        const prefix = join(directory, key);
        const task = run(
          renderer,
          [
            "-f",
            String(page),
            "-l",
            String(page),
            "-singlefile",
            "-scale-to",
            high ? "2600" : "1800",
            "-jpeg",
            "-jpegopt",
            "quality=85",
            source,
            prefix
          ],
          signal
        ).then(async () => {
          const imagePath = `${prefix}.jpg`;
          const bytes = await stat(imagePath);
          if (bytes.size > 12_000_000) throw new Error("页面图像过大，无法发送。");
          return imagePath;
        });
        rendered.set(key, task);
      }
      return rendered.get(key);
    },
    async toolPages(request) {
      if (!Array.isArray(request.pages) || request.pages.length < 1 || request.pages.length > 4)
        throw new Error("每次请读取 1–4 页。");
      const items = [];
      for (const page of request.pages) {
        const path = await this.image(page, request.highResolution === true);
        items.push({ type: "inputText", text: `当前论文第 ${page} 页` });
        items.push({
          type: "inputImage",
          imageUrl: `data:image/jpeg;base64,${(await readFile(path)).toString("base64")}`
        });
      }
      return items;
    },
    dispose() {
      return rm(directory, { recursive: true, force: true });
    }
  };
}
