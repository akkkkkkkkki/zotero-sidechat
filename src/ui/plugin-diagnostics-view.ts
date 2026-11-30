export function showPluginDiagnostics(
  doc: Document,
  actions: {
    exportFile: () => Promise<void>;
    copy: () => Promise<void>;
    clear: () => Promise<void>;
  }
): void {
  doc.querySelector(".sidechat-diagnostic-dialog")?.remove();
  const element = <K extends keyof HTMLElementTagNameMap>(name: K): HTMLElementTagNameMap[K] =>
    doc.createElementNS("http://www.w3.org/1999/xhtml", name) as HTMLElementTagNameMap[K];
  const dialog = element("dialog");
  dialog.className = "sidechat-diagnostic-dialog";
  dialog.style.cssText =
    "max-width:440px;padding:24px;border:1px solid #bbb;border-radius:14px;background:Canvas;color:CanvasText;font:14px system-ui;";
  const title = element("h3");
  title.textContent = "诊断日志";
  const description = element("p");
  description.textContent =
    "保留最近 300 条操作状态，不记录密钥、论文、聊天或笔记正文。复现问题后导出，附到 issue 即可。";
  const status = element("p");
  status.setAttribute("role", "status");
  const row = element("div");
  row.style.cssText = "display:flex;gap:10px;flex-wrap:wrap";
  for (const [label, run] of [
    ["导出日志", actions.exportFile],
    ["复制日志", actions.copy],
    ["清空日志", actions.clear]
  ] as const) {
    const b = element("button");
    b.textContent = label;
    b.type = "button";
    b.addEventListener("click", () => {
      b.disabled = true;
      void run()
        .then(() => {
          status.textContent =
            label === "导出日志"
              ? "已导出并打开文件所在位置。"
              : label === "复制日志"
                ? "已复制"
                : "已清空";
        })
        .catch(() => {
          status.textContent = "操作失败，请尝试复制日志。";
        })
        .finally(() => {
          b.disabled = false;
        });
    });
    row.append(b);
  }
  const close = element("button");
  close.textContent = "关闭";
  close.type = "button";
  close.addEventListener("click", () => {
    dialog.close();
  });
  row.append(close);
  dialog.append(title, description, row, status);
  doc.documentElement.append(dialog);
  dialog.addEventListener("close", () => {
    dialog.remove();
  });
  dialog.showModal();
}
