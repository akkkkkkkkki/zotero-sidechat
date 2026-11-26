import type { ProxySettingsState, ProxySettingsFormValues } from "./settings-view.js";

export type ConnectionService = {
  snapshot(): ProxySettingsState;
  applyValues(values: ProxySettingsFormValues): ProxySettingsState;
  start(): Promise<unknown>;
  stop(): Promise<void>;
  redetectNode(): ProxySettingsState;
  setAutoStart(enabled: boolean): ProxySettingsState;
};

export function connectionDiagnostics(doc: Document, service: ConnectionService) {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K) =>
    doc.createElementNS("http://www.w3.org/1999/xhtml", tag) as HTMLElementTagNameMap[K];
  const root = el("div"),
    status = el("p"),
    actions = el("div"),
    message = el("p");
  root.className = "sc-diagnostics";
  status.setAttribute("role", "status");
  message.className = "ts-hint";
  message.setAttribute("role", "status");
  actions.className = "sc-diagnostics-actions";
  const button = (title: string, name: string) => {
    const b = el("button");
    b.type = "button";
    b.textContent = title;
    b.dataset.action = name;
    return b;
  };
  const start = button("启动服务", "diagnostics-start"),
    stop = button("停止服务", "diagnostics-stop");
  const refresh = button("刷新状态", "diagnostics-refresh");
  actions.append(start, stop, refresh);
  const config = el("details"),
    summary = el("summary");
  summary.textContent = "服务配置";
  config.append(summary);
  const field = (title: string, name: string, type: string) => {
    const label = el("label"),
      caption = el("span"),
      input = el("input");
    label.className = "ts-field";
    caption.className = "ts-label";
    caption.textContent = title;
    input.name = name;
    input.type = type;
    label.append(caption, input);
    config.append(label);
    return input;
  };
  const initial = service.snapshot();
  const node = field("Node 路径", "diagnosticsNode", "text");
  node.value = initial.nodeBinaryPath;
  const detect = button("自动查找", "diagnostics-detect");
  const nodeRow = el("div");
  nodeRow.className = "sc-diagnostics-node";
  node.replaceWith(nodeRow);
  nodeRow.append(node, detect);
  const port = field("端口", "diagnosticsPort", "number");
  port.value = String(initial.port);
  port.min = "1";
  port.max = "65535";
  port.step = "1";
  const autoLabel = el("label"),
    auto = el("input"),
    autoText = el("span");
  autoLabel.className = "ts-toggle";
  auto.type = "checkbox";
  auto.checked = initial.autoStart !== false;
  autoText.textContent = "随 Zotero 自动启动";
  auto.setAttribute("aria-label", autoText.textContent);
  autoLabel.append(autoText, auto);
  config.append(autoLabel);
  const hint = el("p");
  hint.className = "ts-hint";
  hint.textContent = "路径和端口在启动或重启时保存。重启会中断正在进行的请求。";
  config.append(hint);
  const details = el("details"),
    title = el("summary"),
    error = el("pre");
  title.textContent = "错误详情";
  details.append(title, error);
  root.append(status, actions, message, config, details);
  let busy = false,
    disposed = false;
  const paint = () => {
    if (disposed) return;
    const s = service.snapshot();
    status.textContent = s.externallyManaged
      ? `端口 ${String(s.port)} 由其他服务占用`
      : s.running
        ? `本机服务运行中 · 端口 ${String(s.port)}`
        : "本机服务未运行";
    start.textContent = busy ? "处理中…" : s.running ? "重启服务" : "启动服务";
    start.disabled = busy || s.externallyManaged === true;
    stop.disabled = busy || !s.running || s.externallyManaged === true;
    node.disabled = port.disabled = auto.disabled = detect.disabled = busy;
    details.hidden = !s.lastError;
    error.textContent = s.lastError ?? "";
    if (s.nodeAutoDetectFailed) config.open = true;
  };
  const run = async (action: () => void | Promise<void>) => {
    if (busy || disposed) return;
    busy = true;
    message.textContent = "";
    paint();
    try {
      await action();
    } catch (e) {
      message.textContent = e instanceof Error ? e.message : "操作失败，请重试。";
    } finally {
      busy = false;
      paint();
    }
  };
  start.addEventListener("click", () => {
    void run(async () => {
      const path = node.value.trim(),
        number = Number(port.value),
        before = service.snapshot();
      if (before.externallyManaged) throw new Error("此服务不由插件管理，无法重启。");
      if (!path) throw new Error("请先查找或填写 Node 路径。");
      if (!port.value.trim() || !Number.isInteger(number) || number < 1 || number > 65535)
        throw new Error("端口请填写 1–65535 的整数。");
      if (before.running) await service.stop();
      service.applyValues({
        nodeBinaryPath: path,
        port: number,
        serverScriptPath: before.serverScriptPath
      });
      const result = await service.start();
      if (result && typeof result === "object" && "error" in result)
        throw new Error("启动失败，请查看错误详情。");
    });
  });
  stop.addEventListener("click", () => {
    void run(async () => {
      if (service.snapshot().externallyManaged) throw new Error("此服务不由插件管理，无法停止。");
      await service.stop();
    });
  });
  detect.addEventListener("click", () => {
    void run(() => {
      const s = service.redetectNode();
      node.value = s.nodeBinaryPath;
      message.textContent = s.nodeAutoDetectFailed
        ? "未找到 Node，请安装后重试或手动填写路径。"
        : "已找到 Node。";
    });
  });
  auto.addEventListener("change", () => {
    try {
      service.setAutoStart(auto.checked);
    } catch {
      auto.checked = service.snapshot().autoStart !== false;
      message.textContent = "保存自动启动设置失败，请重试。";
    }
  });
  refresh.addEventListener("click", paint);
  doc.addEventListener("sidechat-proxy-state", paint);
  paint();
  return {
    root,
    dispose() {
      disposed = true;
      doc.removeEventListener("sidechat-proxy-state", paint);
    }
  };
}
