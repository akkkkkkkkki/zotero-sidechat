import { preserveInputEvidence } from "../preferences/paper-capability-cache.js";
import {
  declaredInputs,
  failedInputCheck,
  inputCheckLabel,
  resolveInputCapabilities,
  usesLocalPDF
} from "../providers/paper-input-support.js";
import { supportsPageRequests } from "../providers/paper-capabilities.js";
import {
  PaperCompatibilityError,
  type PaperConnectionProbe
} from "../providers/paper-conversation-probe.js";
import { TRANSLATION_SETTINGS_CSS } from "./translation-settings-styles.js";
import { PAPER_SETTINGS_CSS } from "./paper-settings-styles.js";
import { paperModelPicker } from "./paper-model-picker.js";
import {
  UNKNOWN_CAPABILITIES,
  parsePaperSettings,
  type PaperSettings,
  type ReadingMode
} from "../preferences/paper-settings.js";
import type { PaperModel } from "../providers/provider-types.js";
export type PaperSettingsUI = {
  diagnostics?(doc: Document): { root: HTMLElement; dispose(): void };
  compatibilityIssue?: boolean;
  load(): PaperSettings;
  save(settings: PaperSettings, key: string): Promise<void>;
  cachedCapabilities?(settings: PaperSettings): PaperSettings;
  cachedModels?(settings: PaperSettings): PaperModel[];
  models(settings: PaperSettings, key: string): Promise<PaperModel[]>;
  probe(
    settings: PaperSettings,
    key: string,
    image: string,
    pdf: string,
    code: string,
    signal: AbortSignal
  ): Promise<PaperConnectionProbe>;
};
export function paperSettingsView(
  doc: Document,
  api: PaperSettingsUI
): { root: HTMLElement; dispose(): void } {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K) =>
    doc.createElementNS("http://www.w3.org/1999/xhtml", tag) as HTMLElementTagNameMap[K];
  const root = el("div"),
    form = el("div"),
    navigation = el("nav"),
    content = el("div"),
    style = el("style");
  root.className = "translation-settings paper-settings";
  root.dataset.paperSettings = "true";
  style.textContent = TRANSLATION_SETTINGS_CSS + PAPER_SETTINGS_CSS;
  form.className = "ps-layout";
  navigation.className = "ps-navigation";
  navigation.setAttribute("aria-label", "设置分类");
  navigation.setAttribute("role", "tablist");
  content.className = "ps-scroll";
  form.append(navigation, content);
  root.append(style, form);
  let compatibilityIssue = api.compatibilityIssue ?? false;
  let saved = api.load(),
    capabilities = { ...saved.capabilities },
    capabilityCheck = saved.capabilityCheck,
    inputChecks = saved.inputChecks,
    inputModalities = saved.inputModalities,
    checkError = "",
    checking = false,
    selectionRevision = 0,
    conversationSupport = saved.conversationSupport,
    readingMode: ReadingMode =
      (saved.initialPages ?? (saved.reading === "full" ? -1 : 0)) === -1
        ? "full"
        : (saved.initialPages ?? 0) > 0
          ? "auto"
          : "text",
    disposed = false;
  const abort = new AbortController();
  let mounted = false;
  let diagnostics: { root: HTMLElement; dispose(): void } | undefined;
  const Observer = doc.defaultView?.MutationObserver;
  const observer = Observer
    ? new Observer(() => {
        if (root.isConnected) mounted = true;
        else if (mounted) {
          disposed = true;
          diagnostics?.dispose();
          abort.abort();
          observer?.disconnect();
        }
      })
    : null;
  observer?.observe(doc.documentElement, { childList: true, subtree: true });

  const pages = new Map<string, { tab: HTMLButtonElement; panel: HTMLElement }>();
  const pageID = `paper-settings-${Math.random().toString(36).slice(2)}`;
  const showPage = (id: string) => {
    for (const [name, { tab, panel }] of pages) {
      const active = name === id;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      panel.hidden = !active;
    }
    content.scrollTop = 0;
  };
  const page = (id: string, title: string) => {
    const tab = el("button"),
      panel = el("section"),
      heading = el("h2");
    tab.type = "button";
    tab.textContent = title;
    tab.id = `${pageID}-tab-${id}`;
    tab.dataset.settingsPage = id;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `${pageID}-panel-${id}`);
    panel.id = `${pageID}-panel-${id}`;
    panel.className = "ps-page";
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    panel.tabIndex = 0;
    heading.textContent = title;
    panel.append(heading);
    navigation.append(tab);
    content.append(panel);
    pages.set(id, { tab, panel });
    tab.addEventListener("click", () => {
      showPage(id);
    });
    tab.addEventListener("keydown", (event) => {
      const ids = [...pages.keys()];
      const index = ids.indexOf(id);
      let next: string | undefined;
      if (event.key === "ArrowDown" || event.key === "ArrowRight")
        next = ids[(index + 1) % ids.length];
      if (event.key === "ArrowUp" || event.key === "ArrowLeft")
        next = ids[(index + ids.length - 1) % ids.length];
      if (event.key === "Home") next = ids[0];
      if (event.key === "End") next = ids.at(-1);
      if (next) {
        event.preventDefault();
        showPage(next);
        pages.get(next)?.tab.focus();
      }
    });
    return panel;
  };
  const preferences = page("reading", "阅读与回答");
  const connectionPage = page("connection", "连接与模型");
  const advancedPage = page("advanced", "高级设置");
  showPage("reading");
  const section = (title: string, parent: HTMLElement = preferences) => {
    const node = el("section"),
      h = el("h3");
    node.className = "ts-section";
    h.textContent = title;
    node.append(h);
    parent.append(node);
    return node;
  };
  const hint = (parent: HTMLElement, text: string) => {
    const node = el("p");
    node.className = "ts-hint";
    node.textContent = text;
    parent.append(node);
    return node;
  };
  const field = <T extends HTMLElement>(
    parent: HTMLElement,
    label: string,
    input: T,
    description = ""
  ) => {
    const wrapper = el("label"),
      copy = el("span"),
      text = el("span");
    wrapper.className = "ts-field";
    text.className = "ts-label";
    text.textContent = label;
    copy.className = "ps-field-copy";
    copy.append(text);
    if (description) {
      const help = el("span");
      help.className = "ts-hint";
      help.textContent = description;
      copy.append(help);
    }
    wrapper.append(copy, input);
    parent.append(wrapper);
    return input;
  };
  const select = (pairs: [string, string][], value: string) => {
    const node = el("select");
    for (const [id, label] of pairs) {
      const o = el("option");
      o.value = id;
      o.textContent = label;
      node.append(o);
    }
    node.value = value;
    return node;
  };
  const button = (text: string, action: string) => {
    const b = el("button");
    b.type = "button";
    b.textContent = text;
    b.dataset.action = action;
    return b;
  };
  const connection = section("服务与默认模型", connectionPage);
  const provider = field(
    connection,
    "接入方式",
    select(
      [
        ["codex", "Codex（本机登录）"],
        ["compatible", "自定义 OpenAI 兼容接口"]
      ],
      saved.provider
    )
  );
  provider.name = "paperProvider";
  const remote = el("div");
  connection.append(remote);
  remote.className = "ps-remote";
  const address = field(remote, "API 地址", el("input"), "包含 /v1 等版本路径。");
  address.name = "paperBaseUrl";
  address.value = saved.baseUrl;
  const key = field(remote, "API Key", el("input"));
  key.type = "password";
  key.name = "paperApiKey";
  key.autocomplete = "off";
  key.placeholder = "留空使用此地址已保存的 Key";
  hint(remote, "新 Key 点击「保存」后才会保留。");
  const modelRow = el("div");
  modelRow.className = "ps-model-row";
  connection.append(modelRow);
  let catalog = api.cachedModels?.(saved) ?? [];
  const modelPicker = paperModelPicker(doc, saved.model, () => {
    updateEfforts();
    invalidate();
  });
  modelPicker.setModels(catalog);
  const model = modelPicker.input;
  const modelChoice = field(modelRow, "默认模型", modelPicker.select);
  const refresh = button("获取列表", "paper-settings-models");
  refresh.title = "获取可用模型列表";
  const modelLabel = modelChoice.closest("label");
  modelChoice.id = `${pageID}-model`;
  if (modelLabel) modelLabel.htmlFor = modelChoice.id;
  modelPicker.controls.prepend(modelChoice);
  modelPicker.controls.append(refresh);
  modelRow.append(modelPicker.root);
  const modelStatus = hint(modelPicker.root, "");
  modelStatus.setAttribute("role", "status");
  modelStatus.hidden = true;
  const effort = field(
    connection,
    "默认思考强度",
    select([["default", "默认（由服务端决定）"]], "default")
  );
  effort.name = "paperEffort";
  const updateEfforts = (wanted = effort.value) => {
    const entry = catalog.find((m) => m.id === model.value);
    const levels =
      entry?.efforts ??
      (provider.value === saved.provider &&
      (provider.value === "codex" || address.value === saved.baseUrl) &&
      !catalog.length &&
      model.value === saved.model &&
      saved.effort !== "default"
        ? [saved.effort]
        : []);
    effort.replaceChildren(
      ...Array.from(
        select(
          [
            ["default", "默认（由服务端决定）"],
            ...levels.filter((e) => e !== "default").map((e): [string, string] => [e, e])
          ],
          "default"
        ).options
      )
    );
    effort.value = levels.includes(wanted) ? wanted : "default";
    effort.disabled = !levels.length;
  };
  updateEfforts(saved.effort);
  const effortHint = hint(connection, "");
  const readingSection = section("论文阅读");
  const budget = field(
    readingSection,
    "每个问题允许 AI 额外查看几页？",
    el("input"),
    "从第一问起，每次提问都可按需额外查看页面图片，上限按每个问题单独计算。填写 0–16 页；0 表示不额外查看。"
  );
  budget.name = "paperPageBudget";
  budget.type = "number";
  budget.min = "0";
  budget.max = "16";
  budget.step = "1";
  budget.value = String(saved.pageBudget ?? 8);
  const initialLink = button("设置预先发送的论文内容", "paper-settings-initial");
  initialLink.className = "ps-text-button";
  initialLink.addEventListener("click", () => {
    showPage("advanced");
    pages.get("advanced")?.panel.focus();
  });
  readingSection.append(initialLink);
  const budgetHint = budget.closest("label")?.querySelector(".ts-hint");
  const defaultBudgetHint = budgetHint?.textContent ?? "";
  const readingStatus = hint(readingSection, "");
  readingStatus.classList.add("ps-reading-status");
  readingStatus.setAttribute("aria-live", "polite");
  const initialSection = section("新聊天首次提供", advancedPage);
  if (api.diagnostics) {
    const diagnosticSection = section("连接诊断", advancedPage);
    hint(diagnosticSection, "连接异常时，查看或重启本机服务。");
    diagnostics = api.diagnostics(doc);
    diagnosticSection.append(diagnostics.root);
  }
  const initialHint = hint(initialSection, "");
  const readingChoices = el("fieldset");
  readingChoices.className = "ps-reading-choices";
  readingChoices.setAttribute("aria-label", "新对话首次提供的论文内容");
  initialSection.append(readingChoices);
  for (const [value, title] of [
    ["text", "全文文字"],
    ["auto", "全文文字＋前 N 页图片"],
    ["full", "全文文字＋全部页面图片"]
  ] as const) {
    const option = el("label"),
      input = el("input"),
      name = el("span");
    option.className = "ps-reading-option";
    input.type = "radio";
    input.name = "paperReading";
    input.value = value;
    input.checked = value === readingMode;
    name.className = "ps-reading-option-title";
    name.textContent = title;
    option.append(input, name);
    readingChoices.append(option);
    input.addEventListener("change", () => {
      if (input.checked) {
        readingMode = value;
        paintReading();
      }
    });
  }
  const initialCount = field(initialSection, "附带前几页图片", el("input"));
  initialCount.name = "paperInitialPages";
  initialCount.type = "number";
  initialCount.min = "1";
  initialCount.max = "40";
  initialCount.step = "1";
  initialCount.value = String((saved.initialPages ?? 0) > 0 ? saved.initialPages : 4);
  const fullHint = hint(initialSection, "");
  const initialStatus = hint(initialSection, "");
  const paintReading = () => {
    if (budgetHint)
      budgetHint.textContent =
        budget.value === "0"
          ? "第一问和后续追问都不允许额外查看页面。AI 仍可使用预先提供的文字、图片和你手动附上的截图。"
          : defaultBudgetHint;
    const countField = initialCount.closest("label");
    if (countField) countField.hidden = readingMode !== "auto";
    const compatible = provider.value === "compatible";
    fullHint.hidden = readingMode !== "full";
    const canRead =
      !compatible ||
      (capabilities.images === "yes" &&
        supportsPageRequests({
          ...saved,
          provider: "compatible",
          baseUrl: address.value,
          model: model.value,
          capabilities
        }));
    fullHint.textContent =
      compatible && capabilities.pdf === "yes"
        ? "直接提供 PDF 文件。"
        : "首次最多提供 40 页图片。更长的论文请选择全文文字或前 N 页图片。" +
          (canRead ? "其余页面可按每问上限补看。" : "");
    readingStatus.textContent =
      Number(budget.value) > 0 && !canRead
        ? capabilities.images === "yes"
          ? "支持图片输入；当前接入未启用自动选页，可手动附上截图。"
          : capabilities.images === "no"
            ? "当前模型不支持图片，无法补看页面。"
            : "图片输入尚未确认，可在「支持的输入」中检查。"
        : "";
    if (!compatible && capabilities.images === "no" && Number(budget.value) > 0)
      readingStatus.textContent = "当前模型不支持图片，无法补看页面。";
    readingStatus.hidden = !readingStatus.textContent;
    initialStatus.textContent =
      compatible &&
      readingMode !== "text" &&
      capabilities.images !== "yes" &&
      (readingMode !== "full" || capabilities.pdf !== "yes")
        ? "提供图片或 PDF 前，请先验证模型能力。"
        : "";
    const repeats =
      compatible &&
      (protocol.value === "chat-completions" ||
        (protocol.value === "auto" && conversationSupport === "no"));
    const pending = compatible && protocol.value === "auto" && conversationSupport === "unknown";
    const title = repeats ? "每次提问附带的论文素材" : pending ? "论文素材" : "新聊天首次提供";
    const heading = initialSection.querySelector("h3");
    if (heading) heading.textContent = title;
    readingChoices.setAttribute("aria-label", title);
    initialHint.textContent = repeats
      ? "修改仅影响尚未发送问题的新聊天。当前接口每次提问都会重新发送该聊天原先选定的素材。"
      : pending
        ? "修改仅影响尚未发送问题的新聊天。能续接会话时首次发送，否则每次提问都会发送该聊天原先选定的素材。"
        : "修改仅影响尚未发送问题的新聊天；已有聊天沿用原先提供的素材。";
    initialStatus.hidden = !initialStatus.textContent;
  };
  budget.addEventListener("change", paintReading);
  const instructions = section("回答偏好");
  const prompt = field(
    instructions,
    "自定义指令",
    el("textarea"),
    "例如回答语言、详略程度和术语习惯。"
  );
  prompt.closest("label")?.classList.add("ps-field-stacked");
  prompt.name = "paperPrompt";
  prompt.value = saved.prompt;
  prompt.maxLength = 12000;
  prompt.placeholder = "例如：默认用中文回答，保留关键英文术语。";
  const capabilitySection = section("支持的输入", connectionPage);
  const summary = el("div");
  summary.className = "ps-capabilities";
  summary.setAttribute("aria-live", "polite");
  capabilitySection.append(summary);
  const protocolSection = el("details"),
    protocolHeading = el("summary");
  protocolSection.className = "ps-help ps-compatibility";
  protocolSection.dataset.compatibilityHelp = "true";
  protocolSection.append(protocolHeading);
  connectionPage.append(protocolSection);
  const protocol = field(
    protocolSection,
    "连接方式",
    select(
      [
        ["auto", "自动选择（推荐）"],
        ["chat-completions", "兼容连接"],
        ["conversations", "服务端会话"]
      ],
      saved.apiProtocol
    )
  );
  protocol.name = "paperApiProtocol";
  hint(
    protocolSection,
    "自动识别失败时可尝试兼容连接，保存后再提问。兼容连接会随每次提问重新携带论文和历史，可能增加用量；随时可以恢复自动选择。"
  );
  const inputConfig = (): PaperSettings => ({
    ...saved,
    provider: provider.value as PaperSettings["provider"],
    baseUrl: address.value,
    model: model.value,
    capabilities,
    inputChecks,
    inputModalities
  });
  const paint = () => {
    protocolSection.hidden =
      provider.value !== "compatible" || (!compatibilityIssue && protocol.value === "auto");
    protocolHeading.textContent =
      protocol.value === "auto" ? "尝试其他兼容方式" : "已手动设置连接方式";
    const entry = catalog.find((m) => m.id === model.value);
    if (entry) inputModalities = entry.inputModalities;
    const config = inputConfig();
    const declared = declaredInputs(config, entry);
    capabilities = resolveInputCapabilities(config, entry);
    summary.replaceChildren();
    for (const [name, label] of [
      ["text", "文字"],
      ["images", "图片"],
      ["pdf", "PDF 直接上传"]
    ] as const) {
      const row = el("div"),
        title = el("span"),
        state = el("span");
      row.className = "ps-input-row";
      row.dataset.input = name;
      title.textContent = label;
      if (!model.value.trim()) {
        state.textContent = "请选择模型";
      } else if (name === "pdf" && usesLocalPDF(config)) {
        state.textContent = "当前接入不支持";
      } else {
        const check = inputChecks?.[name];
        const support = check?.outcome === "passed" ? "yes" : declared[name];
        const declaration = support === "yes" ? "支持" : support === "no" ? "不支持" : "";
        const result = checking
          ? "正在检查…"
          : check
            ? inputCheckLabel(check)
            : support === "no"
              ? ""
              : "尚未检查";
        state.textContent = [declaration, result].filter(Boolean).join(" · ");
        // Codex checks model metadata only; do not present this as a paid inference test.
        if (provider.value === "codex" && !checking && capabilities[name] !== "unknown")
          state.textContent =
            capabilities[name] === "yes" ? "支持（模型信息）" : "不支持（模型信息）";
      }
      row.append(title, state);
      summary.append(row);
    }
    checkFailure.textContent = checkError;
    checkFailure.hidden = !checkError;
    paintReading();
  };
  const snapshot = (allowEmpty = false): PaperSettings => {
    if (!budget.value.trim() || !budget.checkValidity())
      throw new Error("每个问题的额外查看页数请填写 0–16 的整数。");
    if (
      readingMode === "auto" &&
      (!Number.isInteger(Number(initialCount.value)) ||
        Number(initialCount.value) < 1 ||
        Number(initialCount.value) > 40)
    )
      throw new Error("图片页数请填写 1–40 的整数。");
    return parsePaperSettings(
      JSON.stringify({
        version: 1,
        provider: provider.value,
        baseUrl: address.value,
        model: model.value || (allowEmpty ? "_discovery_" : ""),
        effort: effort.value,
        reading: readingMode,
        initialPages:
          readingMode === "full" ? -1 : readingMode === "text" ? 0 : Number(initialCount.value),
        pageBudget: Number(budget.value),
        prompt: prompt.value,
        capabilities,
        capabilityCheck,
        inputChecks,
        inputModalities,
        apiProtocol: protocol.value,
        conversationSupport
      }),
      saved.model
    );
  };
  const invalidate = (restore = true) => {
    selectionRevision += 1;
    checking = false;
    modelStatus.textContent = "";
    modelStatus.hidden = true;
    compatibilityIssue = false;
    capabilities = { ...UNKNOWN_CAPABILITIES };
    capabilityCheck = "not-run";
    inputChecks = undefined;
    inputModalities = undefined;
    checkError = "";
    conversationSupport = "unknown";
    if (restore && !key.value.trim() && model.value.trim()) {
      const cached = api.cachedCapabilities?.({
        ...inputConfig(),
        apiProtocol: protocol.value as PaperSettings["apiProtocol"]
      });
      if (cached) {
        capabilities = cached.capabilities;
        inputChecks = cached.inputChecks;
        inputModalities = cached.inputModalities;
        capabilityCheck = cached.capabilityCheck;
      }
    }
    paint();
  };
  protocol.addEventListener("change", () => {
    invalidate();
  });
  address.addEventListener("input", () => {
    catalog = [];
    updateEfforts("default");
    modelPicker.setModels([]);
    invalidate();
  });
  key.addEventListener("input", () => {
    invalidate(false);
  });
  const layout = () => {
    remote.hidden = provider.value !== "compatible";
    effortHint.textContent =
      provider.value === "codex"
        ? "也可在聊天输入框中单独调整模型和思考强度。"
        : "只列出模型报告的档位。";
    verificationHint.textContent =
      provider.value === "codex"
        ? "根据本机模型列表检查能力。"
        : "使用测试材料检查，不发送论文；可能产生少量用量。";
    probe.textContent = provider.value === "codex" ? "检查模型" : "检查输入支持";
  };
  let selectedProvider = provider.value;
  const switchProvider = () => {
    if (provider.value === selectedProvider) return;
    selectedProvider = provider.value;
    const sameService =
      provider.value === saved.provider &&
      (provider.value === "codex" || address.value === saved.baseUrl);
    // Replace the model catalog before painting any capability state for the new service.
    catalog =
      api.cachedModels?.({
        ...saved,
        provider: provider.value as PaperSettings["provider"],
        baseUrl: address.value
      }) ?? [];
    modelPicker.reset(sameService ? saved.model : "");
    modelPicker.setModels(catalog);
    updateEfforts(sameService ? saved.effort : "default");
    layout();
    invalidate();
  };
  // Native selects report the new value on input; change may follow when the popup closes.
  provider.addEventListener("input", switchProvider);
  provider.addEventListener("change", switchProvider);
  const actions = el("div");
  actions.className = "ts-actions";
  const footer = el("footer"),
    footerNote = el("span");
  footer.className = "ps-footer";
  footerNote.className = "ps-footer-note";
  footerNote.textContent = "更改应用于所有文章";
  const probe = button("验证能力", "paper-settings-probe"),
    save = button("保存", "paper-settings-save");
  save.className = "ts-primary";
  const checkRow = el("div");
  checkRow.className = "ps-check-row";
  checkRow.append(summary, probe);
  capabilitySection.append(checkRow);
  actions.append(save);
  footer.append(footerNote, actions);
  root.append(footer);
  const verificationHint = hint(capabilitySection, "");
  const checkFailure = hint(capabilitySection, "");
  checkFailure.setAttribute("role", "status");
  checkFailure.hidden = true;
  const toast = el("div");
  toast.className = "ps-toast";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  toast.setAttribute("aria-atomic", "true");
  toast.hidden = true;
  root.append(toast);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const showToast = (text: string) => {
    if (disposed || !root.isConnected) return;
    clearTimeout(toastTimer);
    toast.textContent = text;
    toast.hidden = false;
    toastTimer = setTimeout(() => {
      toast.hidden = true;
      toast.textContent = "";
      toastTimer = undefined;
    }, 3000);
  };
  let noticeTrigger: HTMLButtonElement | undefined;
  const notice = (title: string, text: string) => {
    if (disposed || !root.isConnected) return;
    const dialog = el("dialog"),
      h = el("h3"),
      p = el("p"),
      close = button("知道了", "paper-settings-notice-close");
    h.textContent = title;
    p.textContent = text;
    dialog.setAttribute("aria-label", title);
    close.className = "ts-primary";
    dialog.append(h, p, close);
    root.append(dialog);
    const dismiss = () => {
      dialog.close();
      dialog.remove();
      (noticeTrigger?.isConnected ? noticeTrigger : save).focus();
    };
    close.addEventListener("click", dismiss);
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      dismiss();
    });
    dialog.showModal();
    close.focus();
  };
  let busy = false;
  const run = async (trigger: HTMLButtonElement, fn: () => Promise<void>) => {
    if (busy || disposed) return;
    busy = true;
    const text = trigger.textContent;
    noticeTrigger = trigger;
    form.inert = true;
    probe.disabled = save.disabled = true;
    root.setAttribute("aria-busy", "true");
    trigger.textContent = "处理中…";
    try {
      await fn();
    } catch (error) {
      if (error instanceof PaperCompatibilityError) {
        compatibilityIssue = true;
        paint();
        showPage("connection");
      }
      notice("操作未完成", error instanceof Error ? error.message : "请重试。");
    } finally {
      form.inert = false;
      probe.disabled = save.disabled = false;
      root.setAttribute("aria-busy", "false");
      trigger.textContent = text;
      layout();
      busy = false;
    }
  };
  refresh.addEventListener("click", () => {
    void run(refresh, async () => {
      const enteredKey = key.value.trim(),
        revision = selectionRevision;
      modelStatus.hidden = false;
      modelStatus.textContent = "正在获取模型…";
      try {
        const models = await api.models(snapshot(true), enteredKey);
        if (disposed || revision !== selectionRevision) return;
        catalog = models;
        modelPicker.setModels(models, true);
        updateEfforts();
        paint();
        modelStatus.textContent = models.length
          ? `已获取 ${String(models.length)} 个模型，保存后用于聊天。`
          : "未返回模型，可选择「手动输入模型 ID…」。";
      } catch (error) {
        if (disposed || revision !== selectionRevision) return;
        modelStatus.textContent =
          (error as { status?: number } | null)?.status === 401
            ? `认证失败（401）：${enteredKey ? "本次使用新填写的 Key" : "本次尝试使用此地址已保存的 Key"}。请核对此地址对应的密钥。`
            : error instanceof Error
              ? error.message
              : "获取失败，请重试。";
      }
      modelStatus.hidden = false;
    });
  });
  const requireModel = () => {
    if (model.value.trim()) return true;
    showPage("connection");
    modelStatus.textContent = "请先点击「获取列表」并选择模型。";
    modelStatus.hidden = false;
    (modelPicker.select.value === "manual" ? model : modelPicker.select).focus();
    return false;
  };
  probe.addEventListener("click", () => {
    if (!requireModel()) return;
    void run(probe, async () => {
      const config = snapshot(),
        revision = selectionRevision,
        code = String(Math.floor(100000 + Math.random() * 900000));
      let image = "",
        pdf = "";
      if (config.provider === "compatible") {
        const canvas = el("canvas");
        canvas.width = 300;
        canvas.height = 100;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("无法生成检测图片。");
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 300, 100);
        ctx.fillStyle = "black";
        ctx.font = "bold 44px sans-serif";
        ctx.fillText(code, 35, 65);
        image = canvas.toDataURL("image/png");
        pdf = testPDF(code, (value) => doc.defaultView?.btoa(value) ?? "");
      }
      capabilityCheck = "incomplete";
      inputChecks = undefined;
      capabilities = { ...UNKNOWN_CAPABILITIES };
      checkError = "";
      checking = true;
      paint();
      try {
        const data = await api.probe(config, key.value.trim(), image, pdf, code, abort.signal);
        if (disposed || revision !== selectionRevision) return;
        const evidence = preserveInputEvidence(config, {
          ...config,
          capabilities: { text: data.text, images: data.images, pdf: data.pdf, tools: data.tools },
          inputChecks: data.inputChecks
        });
        capabilities = evidence.capabilities;
        inputChecks = evidence.inputChecks;
        capabilityCheck = config.provider === "compatible" ? "completed" : undefined;
        conversationSupport = data.conversations ?? "unknown";
        compatibilityIssue = false;
      } catch (error) {
        if (disposed || revision !== selectionRevision) return;
        if (error instanceof PaperCompatibilityError) {
          compatibilityIssue = true;
          showPage("connection");
          checkError = "连接方式未识别，请尝试下方的其他兼容方式。";
        } else checkError = inputCheckLabel(failedInputCheck(error));
      } finally {
        checking = false;
        paint();
      }
    });
  });
  save.addEventListener("click", () => {
    if (!requireModel()) return;
    void run(save, async () => {
      const next = snapshot();
      await api.save(next, key.value.trim());
      saved = next;
      key.value = "";
      showToast("设置已保存，下次提问生效。");
    });
  });
  layout();
  paint();
  return {
    root,
    dispose() {
      disposed = true;
      diagnostics?.dispose();
      clearTimeout(toastTimer);
      abort.abort();
      observer?.disconnect();
      root.remove();
    }
  };
}
export function testPDF(code: string, encode: (text: string) => string): string {
  const stream = `BT /F1 30 Tf 40 100 Td (${code}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${String(stream.length)} >>\nstream\n${stream}\nendstream`
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [i, obj] of objects.entries()) {
    offsets.push(pdf.length);
    pdf += `${String(i + 1)} 0 obj\n${obj}\nendobj\n`;
  }
  const start = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((o) => String(o).padStart(10, "0") + " 00000 n \n")
    .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${String(start)}\n%%EOF`;
  return `data:application/pdf;base64,${encode(pdf)}`;
}
