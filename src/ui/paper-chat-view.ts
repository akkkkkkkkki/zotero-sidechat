import { resolveQuoteRange, createQuoteFlash } from "./paper-chat-quote-position.js";
import { confirmPaperChatRemoval } from "./paper-chat-delete.js";
import {
  preparePaperImage,
  MAX_PAPER_IMAGES,
  type PaperImage
} from "../conversation/paper-image.js";
import type { PaperModel } from "../providers/provider-types.js";
import type { PaperQuote, PaperRecord } from "../conversation/paper-chat-store.js";
import { renderPaperMarkdown } from "./paper-chat-math.js";
import { linkPaperPages } from "./paper-page-citations.js";
import { paperChatModel } from "../conversation/paper-chat-model.js";
import { createPaperMessageActions } from "./paper-message-actions.js";
import { PAPER_CHAT_CSS } from "./paper-chat-styles.js";
import { createAnswerSelection } from "./paper-chat-selection.js";
import { createPaperChatResize } from "./paper-chat-resize.js";

export type PaperChatActions = {
  openSettings?: (() => void) | undefined;
  openDiagnostics?: () => void;
  addImages?: (chatId: string, images: PaperImage[]) => Promise<void>;
  removeImage?: (id: string) => void;
  moveImage?: (chatId: string, imageId: string, targetId: string) => Promise<void>;
  listModels?: () => Promise<PaperModel[]>;
  configure?: (model: string, effort: string, reading?: "text") => void;
  modelInput?: (model: string) => "yes" | "no" | "unknown";
  readingNeedsImages?: () => boolean;
  create: () => void;
  select: (id: string) => void;
  rename: (title: string) => void;
  remove?: (chatId: string) => Promise<void>;
  draft: (text: string) => void;
  send: () => void;
  retry: () => void;
  regenerate?: () => void;
  copyText?: (text: string) => void | Promise<void>;
  stop: () => void;
  removeQuote: (index: number) => void;
  jump: (quote: PaperQuote) => void;
  jumpPage?: (page: number) => void;
  quoteAnswer?: (messageId: string, text: string, sourceRange?: PaperQuote["sourceRange"]) => void;
  noteAnswer?: (messageId: string, text: string) => void;
  copySelection?: (text: string) => void;
};

export type PaperChatProgress = {
  detail?: string;
  phase: "preparing" | "waiting" | "responding" | "stopping";
  startedAt: number;
};

export function createPaperChatView(
  doc: Document,
  actions: PaperChatActions,
  options: {
    mathStylesheet?: string;
    defaultModel?: string;
    defaultEffort?: string;
    modelControls?: boolean;
    modelScope?: string | undefined;
  } = {}
) {
  const element = <K extends keyof HTMLElementTagNameMap>(name: K): HTMLElementTagNameMap[K] =>
    doc.createElementNS("http://www.w3.org/1999/xhtml", name) as HTMLElementTagNameMap[K];
  const root = element("div");
  root.className = "zotero-ai-paper-chat";
  const style = element("style");
  style.textContent = PAPER_CHAT_CSS;
  if (options.mathStylesheet) {
    const mathStyle = element("link");
    mathStyle.rel = "stylesheet";
    mathStyle.href = options.mathStylesheet;
    root.append(mathStyle);
  }
  const icon = (name: "chat" | "edit" | "send" | "check" | "trash"): SVGSVGElement => {
    const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "zotero-ai-paper-chat-icon");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.7");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    const paths = {
      chat: ["M4 4h16v12H9l-5 4V4Z", "M8 8h8M8 12h5"],
      edit: ["m14 5 5 5", "M4 20l5-1 11-11-5-5L4 14v6Z"],
      send: ["M12 19V5m-6 6 6-6 6 6"],
      check: ["m5 12 4 4L19 6"],
      trash: ["M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"]
    };
    for (const d of paths[name]) {
      const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    return svg;
  };
  const title = element("div");
  title.className = "zotero-ai-paper-chat-title";
  // Zotero already displays this title above the native section.
  title.hidden = true;
  const toolbar = element("div");
  toolbar.className = "zotero-ai-paper-chat-toolbar";
  const select = element("select");
  select.setAttribute("aria-label", "切换当前文章的对话");
  const button = (label: string, action: string, callback: () => void): HTMLButtonElement => {
    const node = element("button");
    node.type = "button";
    node.textContent = label;
    node.dataset.action = action;
    node.addEventListener("click", callback);
    return node;
  };
  const renameRow = element("div");
  renameRow.className = "zotero-ai-paper-chat-rename";
  const renameInput = element("input");
  renameInput.setAttribute("aria-label", "对话名称");
  renameInput.hidden = true;
  const setRenaming = (editing: boolean): void => {
    select.hidden = editing;
    renameInput.hidden = !editing;
    rename.hidden = editing;
    saveName.hidden = !editing;
  };
  const create = button("＋ 新建", "new-paper-chat", () => {
    setRenaming(false);
    actions.create();
  });
  const rename = button("", "rename-paper-chat", () => {
    renameInput.value = select.selectedOptions[0]?.textContent ?? "";
    setRenaming(true);
    renameInput.focus();
    renameInput.select();
  });
  rename.setAttribute("aria-label", "重命名对话");
  rename.title = "重命名对话";
  rename.append(icon("edit"));
  const commitName = (): void => {
    const name = renameInput.value.trim();
    if (!name) {
      renameInput.focus();
      return;
    }
    actions.rename(name);
    setRenaming(false);
    rename.focus();
  };
  const saveName = button("", "save-chat-name", commitName);
  saveName.setAttribute("aria-label", "保存对话名称");
  saveName.title = "保存对话名称（Enter）";
  saveName.append(icon("check"));
  saveName.hidden = true;
  select.addEventListener("change", () => {
    actions.select(select.value);
  });
  let closeRemoval: (() => void) | undefined;
  const remove = button("", "delete-paper-chat", () => {
    const chatId = select.value;
    const removeChat = actions.remove;
    if (!chatId || !removeChat || closeRemoval) return;
    closeRemoval = confirmPaperChatRemoval(
      root,
      select.title,
      () => removeChat(chatId),
      () => {
        closeRemoval = undefined;
        if (!disposed) remove.focus();
      }
    );
  });
  remove.setAttribute("aria-label", "删除对话");
  remove.title = "删除对话";
  remove.append(icon("trash"));
  remove.hidden = !actions.remove;
  renameRow.append(select, renameInput);
  toolbar.append(renameRow, create, rename, saveName, remove);
  renameInput.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      commitName();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setRenaming(false);
      rename.focus();
    }
  });
  const messages = element("div");
  messages.className = "zotero-ai-paper-chat-messages";
  messages.setAttribute("aria-label", "聊天记录");
  const pending = element("div");
  pending.className = "zotero-ai-paper-chat-pending";
  const form = element("form");
  form.className = "zotero-ai-paper-chat-composer";
  const textarea = element("textarea");
  // This field is styled as part of the composer, rather than a standalone
  // native Zotero textbox (whose focus ring uses an additional box-shadow).
  textarea.setAttribute("no-native", "");
  textarea.name = "paperChatQuestion";
  textarea.placeholder = "Ask question";
  textarea.setAttribute("aria-label", "关于当前文章的问题");
  let pasteBusy = false;
  let disposed = false;
  const isDisposed = (): boolean => disposed;
  let imageCount = 0;
  let currentCanSend = false;
  let modelConflict: { model: string; effort: string; chatId: string | null } | null = null;
  const pastedImages = element("div");
  pastedImages.className = "zotero-ai-paper-chat-images";
  let lastImages = "";
  textarea.addEventListener("paste", (event) => {
    const files = Array.from(event.clipboardData?.items ?? [])
      .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
      .map((item) => item.getAsFile())
      .filter((file): file is File => file !== null);
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();
    const chatId = lastChatId;
    const showPasteError = (message: string): void => {
      status.textContent = message;
      status.hidden = false;
      status.dataset.error = "true";
      status.setAttribute("role", "alert");
    };
    if (!chatId || textarea.disabled || pasteBusy) return;
    if (!actions.addImages) {
      showPasteError("当前服务暂不支持截图提问，请选择 Codex。");
      return;
    }
    if (imageCount + files.length > MAX_PAPER_IMAGES) {
      showPasteError("每次最多添加 3 张截图。");
      return;
    }
    pasteBusy = true;
    send.disabled = true;
    status.hidden = false;
    status.textContent = "正在准备截图…";
    status.dataset.error = "false";
    void (async () => {
      try {
        const images: PaperImage[] = [];
        for (const file of files) images.push(await preparePaperImage(doc, file));
        if (disposed) return;
        await actions.addImages?.(chatId, images);
        if (!isDisposed() && lastChatId === chatId) status.hidden = true;
      } catch (error) {
        if (!disposed) showPasteError(error instanceof Error ? error.message : String(error));
      } finally {
        pasteBusy = false;
        if (!disposed) send.disabled = !currentCanSend || Boolean(modelConflict);
      }
    })();
  });
  textarea.addEventListener("input", () => {
    actions.draft(textarea.value);
    resizeInput();
  });
  textarea.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (currentCanSend && !pasteBusy && !modelConflict) actions.send();
    }
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (currentCanSend && !pasteBusy && !modelConflict) actions.send();
  });
  const controls = element("div");
  controls.className = "zotero-ai-paper-chat-actions";
  const send = element("button");
  send.type = "submit";
  send.setAttribute("aria-label", "发送问题");
  send.title = "发送问题（Enter）";
  send.className = "zotero-ai-paper-chat-primary";
  send.append(icon("send"));
  send.dataset.action = "send-paper-question";
  const stop = button("停止", "stop-paper-reply", actions.stop);
  const settingsButton = button("更多设置", "open-paper-settings", () => {
    more.open = false;
    actions.openSettings?.();
  });
  settingsButton.title = "SideChat 设置：首次提供内容、补看页数与模型";
  settingsButton.hidden = !actions.openSettings;
  controls.append(stop, send);
  const modelRow = element("div");
  modelRow.className = "zotero-ai-paper-chat-models";
  modelRow.hidden = !options.modelControls;
  const modelPicker = element("select");
  modelPicker.setAttribute("aria-label", "模型");
  const effortPicker = element("select");
  effortPicker.setAttribute("aria-label", "思考强度");
  const refreshModels = button("刷新模型列表", "refresh-paper-models", () => {
    more.open = false;
    void loadModels();
  });
  refreshModels.title = "刷新模型列表";
  refreshModels.hidden = !options.modelControls;
  const more = element("details");
  more.className = "zotero-ai-paper-chat-more";
  more.hidden = !options.modelControls && !actions.openSettings && !actions.openDiagnostics;
  const moreToggle = element("summary");
  moreToggle.textContent = "···";
  moreToggle.setAttribute("aria-label", "更多聊天选项");
  moreToggle.title = "更多聊天选项";
  const morePanel = element("div");
  morePanel.className = "zotero-ai-paper-chat-more-panel";
  morePanel.append(refreshModels, settingsButton);
  if (actions.openDiagnostics)
    morePanel.append(
      button("诊断日志", "open-diagnostics", () => {
        more.open = false;
        actions.openDiagnostics?.();
      })
    );
  more.append(moreToggle, morePanel);
  const closeMore = (event: Event): void => {
    if (!more.contains(event.target as Node)) more.open = false;
  };
  const escapeMore = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && more.open) {
      more.open = false;
      moreToggle.focus();
      event.stopPropagation();
    }
  };
  doc.addEventListener("pointerdown", closeMore);
  more.addEventListener("keydown", escapeMore);
  const modelError = element("span");
  modelError.className = "zotero-ai-paper-chat-model-error";
  modelError.hidden = true;
  modelError.setAttribute("role", "status");
  let catalogEpoch = 0;
  let models: PaperModel[] = [];
  let selectedModel = options.defaultModel ?? "gpt-5.5",
    selectedEffort = "high",
    textOnlyActive = false,
    modelBusy = false;
  const paintModels = (): void => {
    modelPicker.replaceChildren();
    const entries = models.some((m) => m.id === selectedModel)
      ? models
      : [
          {
            id: selectedModel,
            name: selectedModel,
            efforts: [],
            defaultEffort: "default",
            vision: true
          },
          ...models
        ];
    for (const m of entries) {
      const o = element("option");
      o.value = m.id;
      o.textContent = m.id === selectedModel && textOnlyActive ? `${m.name} · 仅文字` : m.name;
      modelPicker.append(o);
    }
    modelPicker.value = selectedModel;
    const modelName = entries.find((m) => m.id === selectedModel)?.name ?? selectedModel;
    modelPicker.title = `模型：${modelName}`;
    modelPicker.style.width = `calc(${String(Math.min(24, Math.max(8, modelName.length)))}ch + 30px)`;
    const capability = models.find((m) => m.id === selectedModel);
    effortPicker.replaceChildren();
    const supported =
      capability?.efforts ??
      (options.modelScope?.startsWith("compatible:") ? [] : [selectedEffort]);
    const efforts = ["default", ...new Set(supported.filter((e) => e !== "default"))];
    const shownEffort = efforts.includes(selectedEffort) ? selectedEffort : "default";
    for (const e of efforts) {
      const o = element("option");
      o.value = e;
      o.textContent = e === "default" ? "Default" : e.charAt(0).toUpperCase() + e.slice(1);
      effortPicker.append(o);
    }
    effortPicker.value = shownEffort;
    effortPicker.title = `思考强度：${shownEffort}`;
    effortPicker.style.width = `calc(${String(Math.max(5, shownEffort.length))}ch + 30px)`;
  };
  const loadModels = async (): Promise<void> => {
    if (modelBusy) return;
    const epoch = catalogEpoch;
    modelBusy = true;
    refreshModels.disabled = true;
    try {
      const incoming = (await actions.listModels?.()) ?? [];
      if (epoch !== catalogEpoch || disposed) return;
      models = incoming;
      paintModels();
      modelError.hidden = true;
    } catch (error) {
      if (epoch !== catalogEpoch || disposed) return;
      modelError.textContent = error instanceof Error ? error.message : String(error);
      modelError.hidden = false;
    } finally {
      if (epoch === catalogEpoch) {
        modelBusy = false;
        refreshModels.disabled = false;
        effortPicker.disabled = modelPicker.disabled || effortPicker.options.length < 2;
      }
    }
  };
  const conflict = element("div"),
    conflictText = element("p"),
    conflictActions = element("div");
  conflict.className = "zotero-ai-paper-chat-model-conflict";
  conflict.hidden = true;
  conflict.setAttribute("role", "status");
  const clearConflict = () => {
    modelConflict = null;
    conflict.hidden = true;
    send.disabled = !currentCanSend || pasteBusy;
  };
  const textContinue = button("仅文字继续", "paper-model-text-only", () => {
    const next = modelConflict;
    if (next?.chatId !== lastChatId) {
      clearConflict();
      return;
    }
    selectedModel = next.model;
    selectedEffort = next.effort;
    textOnlyActive = true;
    clearConflict();
    paintModels();
    actions.configure?.(selectedModel, selectedEffort, "text");
  });
  const cancelSwitch = button("取消切换", "paper-model-switch-cancel", () => {
    clearConflict();
    paintModels();
    modelPicker.focus();
  });
  conflictActions.append(textContinue, cancelSwitch);
  conflict.append(conflictText, conflictActions);
  modelPicker.addEventListener("change", () => {
    const nextModel = modelPicker.value;
    const m = models.find((m) => m.id === nextModel);
    let nextEffort = selectedEffort;
    if (m && !m.efforts.includes(nextEffort) && nextEffort !== "default")
      nextEffort = m.efforts.includes("high") ? "high" : "default";
    const supported =
      actions.modelInput?.(nextModel) ??
      (m?.inputModalities
        ? m.inputModalities.includes("image")
          ? "yes"
          : "no"
        : options.modelScope === "codex" && m
          ? m.vision
            ? "yes"
            : "no"
          : "unknown");
    if (nextModel !== selectedModel && supported === "no" && actions.readingNeedsImages?.()) {
      modelConflict = { model: nextModel, effort: nextEffort, chatId: lastChatId };
      conflictText.textContent = `${m?.name ?? nextModel} 只支持文字。继续后将不发送论文页面和截图。`;
      conflict.hidden = false;
      send.disabled = true;
      paintModels();
      return;
    }
    clearConflict();
    if (selectedModel !== nextModel) textOnlyActive = false;
    selectedModel = nextModel;
    selectedEffort = nextEffort;
    paintModels();
    actions.configure?.(selectedModel, selectedEffort);
  });
  effortPicker.addEventListener("change", () => {
    selectedEffort = effortPicker.value;
    paintModels();
    actions.configure?.(selectedModel, selectedEffort);
  });
  for (const picker of [modelPicker, effortPicker]) {
    picker.setAttribute("no-native", "");
    const wrapper = element("span");
    wrapper.className = "zotero-ai-paper-chat-picker";
    wrapper.append(picker);
    modelRow.append(wrapper);
  }
  controls.prepend(modelRow, more);
  const attachments = element("div");
  attachments.className = "zotero-ai-paper-chat-attachments";
  attachments.setAttribute("aria-label", "待发送附件");
  attachments.append(pending, pastedImages);
  form.append(attachments, textarea, modelError, conflict, controls);
  paintModels();
  if (options.modelControls) void loadModels();
  const status = element("div");
  status.className = "zotero-ai-paper-chat-status";
  status.setAttribute("role", "status");
  root.append(style, title, toolbar, messages, form, status);
  const resizeInput = (): void => {
    if (form.dataset.resized === "true") {
      textarea.style.height = "";
      return;
    }
    textarea.style.height = "auto";
    textarea.style.height = `${String(Math.min(128, Math.max(40, textarea.scrollHeight)))}px`;
  };
  const resizeControls = createPaperChatResize(root, form, resizeInput);
  form.prepend(resizeControls.input);
  root.append(resizeControls.panel);
  const quoteFlash = createQuoteFlash(messages);
  const answerSelection = createAnswerSelection(root, messages, actions.quoteAnswer, {
    ...(actions.noteAnswer ? { note: actions.noteAnswer } : {}),
    ...(actions.copySelection ? { copy: actions.copySelection } : {})
  });
  let lastChatId: string | null = null;
  let lastMessages = "";
  let pendingFingerprint = "";
  const progressRow = element("div");
  progressRow.className = "zotero-ai-paper-chat-progress";
  const progressLine = element("div");
  progressLine.className = "zotero-ai-paper-chat-progress-line";
  const dots = element("span");
  dots.className = "zotero-ai-paper-chat-progress-dots";
  dots.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 3; i += 1) dots.append(element("span"));
  const progressStage = element("span");
  progressStage.setAttribute("role", "status");
  progressLine.append(dots, progressStage);
  const progressMeta = element("div");
  progressMeta.className = "zotero-ai-paper-chat-progress-meta";
  const elapsed = element("span");
  elapsed.setAttribute("aria-live", "off");
  const progressStop = button("停止", "stop-paper-progress", actions.stop);
  progressStop.setAttribute("aria-label", "停止当前回复");
  progressMeta.append(elapsed, progressStop);
  progressRow.append(progressLine, progressMeta);
  let liveProgress: PaperChatProgress | null = null;
  let progressChatId: string | null = null;
  let clock: number | null = null;
  const updateElapsed = (): void => {
    if (!liveProgress) return;
    const seconds = Math.max(0, Math.floor((Date.now() - liveProgress.startedAt) / 1000));
    elapsed.textContent = `已用时 ${String(seconds)} 秒`;
  };
  const clearClock = (): void => {
    if (clock !== null) doc.defaultView?.clearInterval(clock);
    clock = null;
  };

  const quoteElement = (quote: PaperQuote, remove?: () => void): HTMLElement => {
    const node = element("blockquote");
    node.className = "zotero-ai-paper-chat-quote";
    const heading = element("div");
    heading.className = "zotero-ai-paper-chat-quote-heading";
    const page = button(
      quote.sourceMessageId
        ? "引用 AI 回复 ↗"
        : quote.pageLabel
          ? `第 ${quote.pageLabel} 页 ↗`
          : "查看引用 ↗",
      "jump-paper-quote",
      () => {
        actions.jump(quote);
      }
    );
    if (remove) {
      page.textContent = quote.sourceMessageId
        ? "AI ↗"
        : quote.pageLabel
          ? `p.${quote.pageLabel} ↗`
          : "引用 ↗";
      page.title = quote.sourceMessageId
        ? "查看引用的 AI 回复"
        : quote.pageLabel
          ? `查看原文 · 第 ${quote.pageLabel} 页`
          : "查看原文";
      page.setAttribute("aria-label", page.title);
      node.title = quote.text;
    }
    const text = element("p");
    text.textContent = quote.text;
    heading.append(page);
    if (remove) {
      const removeButton = button("×", "remove-paper-quote", remove);
      removeButton.setAttribute("aria-label", "移除引用");
      removeButton.title = "移除引用";
      heading.append(removeButton);
    }
    node.append(heading, text);
    return node;
  };

  let draggedImage: { chatId: string; id: string } | null = null;
  let movingImage = false;
  const imageElement = (
    image: PaperImage,
    index: number,
    removable: boolean,
    chatId?: string,
    siblings: PaperImage[] = []
  ): HTMLElement => {
    const wrapper = element("div");
    wrapper.className = "zotero-ai-paper-chat-image";
    wrapper.dataset.imageId = image.id;
    const label = `Fig. ${String(index + 1)}`;
    const img = element("img");
    img.src = image.dataUrl;
    img.alt = label;
    img.draggable = false;
    const caption = element("span");
    caption.className = "zotero-ai-paper-chat-image-label";
    caption.textContent = label;
    wrapper.title = `${label} · 本条消息的截图编号，与论文图号无关`;
    wrapper.append(img, caption);
    if (removable) {
      const remove = button("×", "remove-paper-image", () => actions.removeImage?.(image.id));
      remove.setAttribute("aria-label", `移除截图 ${label}`);
      remove.title = `移除 ${label}`;
      wrapper.append(remove);
    }
    if (removable && chatId && actions.moveImage && siblings.length > 1) {
      wrapper.draggable = true;
      wrapper.tabIndex = 0;
      wrapper.setAttribute("aria-label", `${label}，可拖动排序，或按 Alt 加左右方向键移动`);
      wrapper.title += "；拖动排序 / Alt + ← →";
      const move = (sourceId: string, targetId: string): void => {
        if (movingImage || sourceId === targetId) return;
        movingImage = true;
        void actions
          .moveImage?.(chatId, sourceId, targetId)
          .then(() => {
            if (disposed || lastChatId !== chatId) return;
            Array.from(pastedImages.querySelectorAll<HTMLElement>("[data-image-id]"))
              .find((node) => node.dataset.imageId === sourceId)
              ?.focus();
          })
          .catch((error: unknown) => {
            if (disposed || lastChatId !== chatId) return;
            status.textContent = `调整图片顺序失败：${error instanceof Error ? error.message : String(error)}`;
            status.hidden = false;
            status.dataset.error = "true";
            status.setAttribute("role", "alert");
          })
          .finally(() => {
            movingImage = false;
          });
      };
      wrapper.addEventListener("dragstart", (event) => {
        if ((event.target as Element).closest("button") || movingImage) {
          event.preventDefault();
          return;
        }
        draggedImage = { chatId, id: image.id };
        event.dataTransfer?.setData("text/plain", label);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
        wrapper.classList.add("is-dragging");
      });
      wrapper.addEventListener("dragend", () => {
        draggedImage = null;
        wrapper.classList.remove("is-dragging");
        pastedImages.querySelectorAll(".is-drop-target").forEach((node) => {
          node.classList.remove("is-drop-target");
        });
      });
      wrapper.addEventListener("dragover", (event) => {
        if (draggedImage?.chatId !== chatId || draggedImage.id === image.id) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
        wrapper.classList.add("is-drop-target");
      });
      wrapper.addEventListener("dragleave", () => {
        wrapper.classList.remove("is-drop-target");
      });
      wrapper.addEventListener("drop", (event) => {
        wrapper.classList.remove("is-drop-target");
        if (draggedImage?.chatId !== chatId) return;
        event.preventDefault();
        event.stopPropagation();
        const source = draggedImage.id;
        draggedImage = null;
        move(source, image.id);
      });
      wrapper.addEventListener("keydown", (event) => {
        if (
          event.target !== wrapper ||
          !event.altKey ||
          !["ArrowLeft", "ArrowRight"].includes(event.key)
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        const target = siblings[index + (event.key === "ArrowLeft" ? -1 : 1)];
        if (target) move(image.id, target.id);
      });
    }
    return wrapper;
  };
  return {
    root,
    textarea,
    configure(next: {
      defaultModel: string;
      defaultEffort: string;
      modelControls: boolean;
      modelScope?: string | undefined;
    }) {
      clearConflict();
      catalogEpoch++;
      modelBusy = false;
      models = [];
      Object.assign(options, next);
      paintModels();
      modelRow.hidden = refreshModels.hidden = !next.modelControls;
      more.hidden = !next.modelControls && !actions.openSettings && !actions.openDiagnostics;
      if (next.modelControls) void loadModels();
    },
    update(record: PaperRecord, contextStatus = "", saveError = "", progress?: PaperChatProgress) {
      const chat = record.chats.find((candidate) => candidate.id === record.activeChatId) ?? null;
      const streaming = chat?.status === "streaming";
      const chatModel = paperChatModel(chat, options.modelScope);
      const nextTextOnly = Boolean(chat?.textOnly && chatModel.model);
      const nextModel = chatModel.model ?? options.defaultModel ?? "gpt-5.5",
        nextEffort = chatModel.effort ?? options.defaultEffort ?? "high";
      if (modelConflict && (modelConflict.chatId !== chat?.id || nextModel !== selectedModel))
        clearConflict();
      if (
        nextModel !== selectedModel ||
        nextEffort !== selectedEffort ||
        textOnlyActive !== nextTextOnly
      ) {
        textOnlyActive = nextTextOnly;
        selectedModel = nextModel;
        selectedEffort = nextEffort;
        paintModels();
      }
      modelPicker.disabled = chat === null;
      modelRow.title = streaming ? "更改从下次提问生效" : "";
      effortPicker.disabled = modelPicker.disabled || effortPicker.options.length < 2;
      title.textContent = record.paper.title;
      root.setAttribute("aria-label", `SideChat：${record.paper.title}`);
      const optionsFingerprint = JSON.stringify(record.chats.map((c) => [c.id, c.title]));
      if (select.dataset.options !== optionsFingerprint) {
        select.replaceChildren();
        if (!record.chats.length) {
          const option = element("option");
          option.textContent = "暂无对话";
          option.value = "";
          select.append(option);
        }
        for (const c of record.chats) {
          const option = element("option");
          option.value = c.id;
          option.textContent = c.title;
          select.append(option);
        }
        select.dataset.options = optionsFingerprint;
      }
      select.value = chat?.id ?? "";
      select.disabled = record.chats.length === 0;
      select.title = chat?.title ?? "当前文章的对话";
      rename.disabled = chat === null;
      remove.disabled = chat === null || streaming;
      remove.title = streaming ? "请先停止回复，再删除对话" : "删除对话";
      const changed = lastChatId !== (chat?.id ?? null);
      if (changed) {
        draggedImage = null;
        lastChatId = chat?.id ?? null;
        setRenaming(false);
        textarea.value = chat?.draft ?? "";
        renameInput.value = chat?.title ?? "";
      } else if (
        (streaming || doc.activeElement !== textarea) &&
        textarea.value !== (chat?.draft ?? "")
      ) {
        textarea.value = chat?.draft ?? "";
      }
      if (renameInput.hidden) renameInput.value = chat?.title ?? "";
      const fingerprint = JSON.stringify([chat?.messages ?? [], chat?.status]);
      if (changed || fingerprint !== lastMessages) {
        const nearBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 70;
        answerSelection.hide();
        quoteFlash.clear();
        messages.replaceChildren();
        if (!chat && !streaming) {
          const start = button("开始新对话", "start-paper-chat", actions.create);
          messages.append(start);
        }
        const latestQuestion = chat?.messages.filter((m) => m.role === "user").at(-1);
        const latestAnswer = chat?.messages.at(-1);
        const canRetry =
          !streaming &&
          latestQuestion &&
          (chat?.status === "error" ||
            chat?.status === "interrupted" ||
            latestAnswer?.role === "user");
        for (const message of chat?.messages ?? []) {
          if (message.role === "assistant" && !message.content.trim()) continue;
          const row = element("div");
          row.className = "zotero-ai-paper-chat-message";
          row.dataset.role = message.role;
          row.dataset.messageId = message.id;
          row.setAttribute("aria-label", message.role === "assistant" ? "助手回复" : "你的问题");
          if (message.images?.length) {
            const images = element("div");
            images.className = "zotero-ai-paper-chat-images";
            message.images.forEach((image, index) => {
              images.append(imageElement(image, index, false));
            });
            row.append(images);
          }
          for (const quote of message.quotes) row.append(quoteElement(quote));
          const body = element("div");
          body.className = "zotero-ai-paper-chat-body";
          renderPaperMarkdown(body, message.content);
          if (message.role === "assistant" && actions.jumpPage)
            linkPaperPages(body, actions.jumpPage);
          row.append(body);
          if (message.superseded) {
            const previous = element("span");
            previous.className = "zotero-ai-paper-chat-hint";
            previous.textContent = "上一版回答";
            row.prepend(previous);
          }
          const retryAction =
            canRetry && message.id === latestQuestion.id
              ? { label: "重试", action: "retry-paper-reply", run: actions.retry }
              : !streaming &&
                  chat?.status === "idle" &&
                  message.role === "assistant" &&
                  message.id === latestAnswer?.id &&
                  actions.regenerate
                ? { label: "重新生成", action: "regenerate-paper-reply", run: actions.regenerate }
                : undefined;
          if (!streaming || message.role === "user" || message.id !== latestAnswer?.id)
            row.append(
              createPaperMessageActions(doc, message.content, retryAction, actions.copyText)
            );
          messages.append(row);
        }
        if (changed || nearBottom) messages.scrollTop = messages.scrollHeight;
        lastMessages = fingerprint;
      }
      if (streaming) {
        liveProgress = progress ??
          (progressChatId === chat.id ? liveProgress : null) ?? {
            phase: "waiting",
            startedAt: Date.now()
          };
        progressChatId = chat.id;
        const labels: Record<PaperChatProgress["phase"], string> = {
          preparing: "正在准备文章上下文…",
          waiting: "等待模型回复…",
          responding: "正在生成回复…",
          stopping: "正在停止…"
        };
        progressRow.dataset.phase = liveProgress.phase;
        progressStage.textContent = liveProgress.detail ?? labels[liveProgress.phase];
        progressStage.classList.toggle(
          "zotero-ai-paper-chat-progress-stage-hidden",
          liveProgress.phase === "responding" && !liveProgress.detail
        );
        progressStop.disabled = liveProgress.phase === "stopping";
        const last = messages.lastElementChild;
        const container = last?.getAttribute("data-role") === "assistant" ? last : messages;
        if (progressRow.parentElement !== container) {
          const nearBottom =
            messages.scrollHeight - messages.scrollTop - messages.clientHeight < 90;
          container.append(progressRow);
          if (changed || nearBottom) messages.scrollTop = messages.scrollHeight;
        }
        updateElapsed();
        clock ??= doc.defaultView?.setInterval(updateElapsed, 1000) ?? null;
      } else {
        clearClock();
        liveProgress = null;
        progressChatId = null;
        progressRow.remove();
      }
      const nextPending = JSON.stringify(chat?.pendingQuotes ?? []);
      if (changed || nextPending !== pendingFingerprint) {
        pending.replaceChildren();
        chat?.pendingQuotes.forEach((q, index) => {
          pending.append(
            quoteElement(q, () => {
              actions.removeQuote(index);
            })
          );
        });
        pendingFingerprint = nextPending;
      }
      imageCount = chat?.pendingImages?.length ?? 0;
      const imageFingerprint = JSON.stringify([chat?.pendingImages ?? [], streaming]);
      if (changed || imageFingerprint !== lastImages) {
        pastedImages.replaceChildren();
        (chat?.pendingImages ?? []).forEach((image, index, siblings) => {
          pastedImages.append(imageElement(image, index, !streaming, chat?.id, siblings));
        });
        lastImages = imageFingerprint;
      }
      pastedImages.hidden = !imageCount;
      attachments.hidden = !imageCount && !chat?.pendingQuotes.length;
      textarea.disabled = chat === null;
      textarea.placeholder = "Ask question";
      resizeInput();
      currentCanSend = chat !== null && !streaming && Boolean(chat.draft.trim() || imageCount);
      send.disabled = !currentCanSend || pasteBusy || Boolean(modelConflict);
      stop.hidden = !streaming;
      const chatError =
        chat?.status === "interrupted" && chat.error === "回复已停止；现有记录已保存。"
          ? null
          : chat?.error;
      status.dataset.error = String(Boolean(saveError || chatError));
      const documentReady = contextStatus.startsWith("已读取当前 PDF 正文（");
      let statusText = documentReady ? "" : contextStatus;
      if (chatError) statusText = chatError;
      if (saveError) statusText = saveError;
      status.textContent = statusText;
      status.hidden = !statusText;
      status.setAttribute("role", saveError || chatError ? "alert" : "status");
    },
    jumpToMessage(messageId: string, quote?: PaperQuote) {
      const row = Array.from(messages.children).find(
        (node) => (node as HTMLElement).dataset.messageId === messageId
      ) as HTMLElement | undefined;
      if (!row) return;
      answerSelection.hide();
      const body = row.querySelector(".zotero-ai-paper-chat-body");
      const range = body && quote ? resolveQuoteRange(body, quote) : null;
      const bounds = range?.getBoundingClientRect() ?? row.getBoundingClientRect();
      messages.scrollTop += bounds.top - messages.getBoundingClientRect().top - 24;
      if (range) quoteFlash.show(range);
      row.tabIndex = -1;
      row.focus({ preventScroll: true });
    },
    setError(message: string) {
      status.dataset.error = "true";
      status.hidden = false;
      status.setAttribute("role", "alert");
      status.textContent = message;
    },
    focus() {
      if (!textarea.disabled) textarea.focus();
    },
    dispose() {
      disposed = true;
      closeRemoval?.();
      doc.removeEventListener("pointerdown", closeMore);
      more.removeEventListener("keydown", escapeMore);
      answerSelection.dispose();
      quoteFlash.dispose();
      resizeControls.dispose();
      clearClock();
      liveProgress = null;
      progressRow.remove();
    }
  };
}

export type PaperChatView = ReturnType<typeof createPaperChatView>;
