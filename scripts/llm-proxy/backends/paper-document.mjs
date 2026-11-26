import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, extname } from "node:path";
import { openPaperPdf } from "./paper-pdf.mjs";

/** Authenticated local helper. Remote model tools can choose pages, never filesystem paths. */
export async function paperDocument(body, signal, openPdf = openPaperPdf) {
  const path = body?.path;
  if (typeof path !== "string" || !isAbsolute(path) || extname(path).toLowerCase() !== ".pdf")
    throw new Error("PDF 文件路径无效。");
  if (body.action === "file") {
    const source = await realpath(path),
      info = await stat(source);
    if (!info.isFile() || info.size > 45 * 1024 * 1024)
      throw new Error("完整 PDF 上传限制为 45 MB。");
    const data = await readFile(source);
    if (!data.subarray(0, 1024).includes(Buffer.from("%PDF-")))
      throw new Error("不是有效的 PDF 文件。");
    return { dataUrl: `data:application/pdf;base64,${data.toString("base64")}` };
  }
  const pdf = await openPdf(path, signal);
  try {
    if (body.action === "info") return { pages: pdf.pages };
    if (body.action !== "pages") throw new Error("未知 PDF 操作。");
    return { pages: pdf.pages, content: await pdf.toolPages({ pages: body.pages }) };
  } finally {
    await pdf.dispose();
  }
}
