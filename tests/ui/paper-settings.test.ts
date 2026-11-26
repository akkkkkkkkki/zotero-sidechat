/* @vitest-environment jsdom */
import { afterEach, it, expect, vi } from "vitest";
import { paperSettingsView, testPDF } from "../../src/ui/paper-settings.js";
import { PaperCompatibilityError } from "../../src/providers/paper-conversation-probe.js";
import { defaultPaperSettings } from "../../src/preferences/paper-settings.js";
const cleanup: (() => void)[] = [];
it("checks Codex model metadata without generating API test materials", async () => {
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const probe = vi.fn().mockResolvedValue({ text: "yes", images: "yes", pdf: "no", tools: "yes" });
  const view = paperSettingsView(document, {
    load: () => defaultPaperSettings("codex-model"),
    save: vi.fn(),
    models: vi.fn(),
    probe
  });
  cleanup.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-probe"]')?.click();
  await vi.waitFor(() => {
    expect(view.root.querySelector('[data-input="images"]')?.textContent).toBe(
      "图片支持（模型信息）"
    );
  });
  expect(canvas).not.toHaveBeenCalled();
  expect(probe).toHaveBeenCalledWith(
    expect.objectContaining({ provider: "codex", model: "codex-model" }),
    "",
    "",
    "",
    expect.any(String),
    expect.any(AbortSignal)
  );
  expect(view.root.querySelector("dialog")).toBeNull();
});
it("updates the provider on native input immediately and never restores the previous API check", async () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: vi.fn(),
    fillText: vi.fn()
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,AA==");
  const settings = {
    ...defaultPaperSettings("deepseek-flash"),
    provider: "compatible" as const,
    baseUrl: "https://api.deepseek.com",
    inputModalities: ["text", "image"],
    capabilities: {
      text: "yes" as const,
      images: "yes" as const,
      pdf: "no" as const,
      tools: "unknown" as const
    },
    inputChecks: { text: { outcome: "passed" as const }, images: { outcome: "passed" as const } }
  };
  let finish:
    | ((value: typeof settings.capabilities & { inputChecks: typeof settings.inputChecks }) => void)
    | undefined;
  const probe = vi.fn(
    () =>
      new Promise<typeof settings.capabilities & { inputChecks: typeof settings.inputChecks }>(
        (resolve) => {
          finish = resolve;
        }
      )
  );
  const view = paperSettingsView(document, {
    load: () => settings,
    save: vi.fn(),
    models: vi.fn(),
    probe,
    cachedModels: (config) =>
      config.provider === "codex"
        ? [
            {
              id: "codex-text",
              name: "Text model",
              efforts: [],
              defaultEffort: "default",
              vision: false
            }
          ]
        : []
  });
  cleanup.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  const provider = view.root.querySelector<HTMLSelectElement>('[name="paperProvider"]');
  const choice = view.root.querySelector<HTMLSelectElement>('[name="paperModelChoice"]');
  const check = view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-probe"]');
  if (!provider || !choice || !check) throw new Error("Missing controls");
  check.click();
  expect(probe).toHaveBeenCalledOnce();
  provider.value = "codex";
  provider.dispatchEvent(new Event("input"));
  expect(check.textContent).toBe("检查模型");
  expect(view.root.querySelector(".ps-capabilities")?.textContent).not.toContain("检查通过");
  expect(view.root.querySelector(".ps-capabilities")?.textContent).toContain("请选择模型");
  expect(view.root.textContent).not.toContain("使用测试材料检查");
  choice.value = "model:codex-text";
  choice.dispatchEvent(new Event("input"));
  expect(view.root.querySelector('[data-input="images"]')?.textContent).toBe(
    "图片不支持（模型信息）"
  );
  provider.dispatchEvent(new Event("change"));
  choice.dispatchEvent(new Event("change"));
  expect(choice.value).toBe("model:codex-text");
  finish?.({ ...settings.capabilities, inputChecks: settings.inputChecks });
  await vi.waitFor(() => {
    expect(check.disabled).toBe(false);
  });
  expect(check.textContent).toBe("检查模型");
  expect(view.root.querySelector('[data-input="images"]')?.textContent).toBe(
    "图片不支持（模型信息）"
  );
  expect(view.root.querySelector(".ps-capabilities")?.textContent).not.toContain("检查通过");
  expect(probe).toHaveBeenCalledOnce();
});
it("shows direct input capabilities and clears measured results when changing models without testing automatically", () => {
  const probe = vi.fn();
  const settings = {
    ...defaultPaperSettings("deepseek-flash"),
    provider: "compatible" as const,
    baseUrl: "https://api.deepseek.com",
    capabilityCheck: "completed" as const,
    capabilities: {
      text: "yes" as const,
      images: "yes" as const,
      pdf: "unknown" as const,
      tools: "unknown" as const
    },
    inputChecks: { text: { outcome: "passed" as const }, images: { outcome: "passed" as const } }
  };
  const view = paperSettingsView(document, {
    load: () => settings,
    save: vi.fn(),
    models: vi.fn(),
    probe
  });
  cleanup.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  const row = (kind: string) => view.root.querySelector(`[data-input="${kind}"]`)?.textContent;
  expect(row("images")).toBe("图片支持 · 检查通过");
  expect(row("pdf")).toBe("PDF 直接上传当前接入不支持");
  expect(view.root.querySelector(".ps-capabilities")?.textContent).not.toContain("未确认");
  const model = view.root.querySelector<HTMLInputElement>('[name="paperModel"]');
  if (!model) throw new Error("Missing model");
  model.value = "deepseek-v4-pro";
  model.dispatchEvent(new Event("input"));
  expect(row("images")).toBe("图片不支持");
  expect(row("pdf")).toBe("PDF 直接上传当前接入不支持");
  model.value = "deepseek-flash";
  model.dispatchEvent(new Event("input"));
  expect(row("images")).toBe("图片支持 · 尚未检查");
  expect(probe).not.toHaveBeenCalled();
});
afterEach(() => {
  cleanup.splice(0).forEach((fn) => {
    fn();
  });
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
});
it("saves global reading settings with toast feedback, and allows model discovery before choosing a model", async () => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true;
      }
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false;
      }
    }
  });
  let finishDiscovery: (() => void) | undefined;
  const discovery = new Promise<void>((resolve) => {
    finishDiscovery = resolve;
  });
  const settings = defaultPaperSettings("codex-model"),
    save = vi.fn(() => Promise.resolve()),
    models = vi.fn(async () => {
      await discovery;
      return [
        { id: "api-model", name: "API Model", efforts: [], defaultEffort: "default", vision: true }
      ];
    });
  const view = paperSettingsView(document, { load: () => settings, save, models, probe: vi.fn() });
  cleanup.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  const field = (name: string) =>
    view.root.querySelector<HTMLInputElement | HTMLSelectElement>(`[name=${name}]`);
  const provider = field("paperProvider");
  if (!provider) throw new Error("No provider field");
  provider.value = "compatible";
  provider.dispatchEvent(new Event("change"));
  const enteredKey = field("paperApiKey");
  if (!enteredKey) throw new Error("No API Key input");
  enteredKey.value = "  unsaved-test-key  ";
  view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-models"]')?.click();
  const saveButton = view.root.querySelector<HTMLButtonElement>(
    '[data-action="paper-settings-save"]'
  );
  const probeButton = view.root.querySelector<HTMLButtonElement>(
    '[data-action="paper-settings-probe"]'
  );
  expect(saveButton?.disabled).toBe(true);
  expect(probeButton?.disabled).toBe(true);
  // The footer is outside the inert scroller; it must not start a concurrent operation.
  saveButton?.dispatchEvent(new Event("click"));
  expect(save).not.toHaveBeenCalled();
  finishDiscovery?.();
  await vi.waitFor(() => {
    expect(models).toHaveBeenCalledWith(expect.anything(), "unsaved-test-key");
    expect(
      view.root.querySelector('[name="paperModelChoice"] option[value="model:api-model"]')
        ?.textContent
    ).toBe("API Model");
    expect(saveButton?.disabled).toBe(false);
    expect(probeButton?.disabled).toBe(false);
  });
  view.root
    .querySelector<HTMLButtonElement>('[data-action="paper-settings-notice-close"]')
    ?.click();
  const model = field("paperModelChoice"),
    reading = view.root.querySelector<HTMLInputElement>('[name="paperReading"][value="text"]');
  if (!model || !reading) throw new Error("Fields missing");
  expect(model.value).toBe("model:api-model");
  expect(view.root.querySelector("dialog")).toBeNull();
  reading.click();
  view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-save"]')?.click();
  await vi.waitFor(() => {
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "compatible", model: "api-model", reading: "text" }),
      "unsaved-test-key"
    );
    expect(view.root.querySelector(".ps-toast")?.textContent).toContain("设置已保存");
    expect(view.root.querySelector("dialog")).toBeNull();
  });
});
it("dismisses save feedback automatically, restarts its timer and clears it on disposal", async () => {
  vi.useFakeTimers();
  const view = paperSettingsView(document, {
    load: () => defaultPaperSettings("model"),
    save: vi.fn(() => Promise.resolve()),
    models: vi.fn(),
    probe: vi.fn()
  });
  cleanup.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  const save = view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-save"]');
  const toast = view.root.querySelector<HTMLElement>(".ps-toast");
  save?.focus();
  save?.click();
  await vi.advanceTimersByTimeAsync(0);
  expect(toast?.hidden).toBe(false);
  expect(view.root.querySelector("dialog")).toBeNull();
  expect(document.activeElement).toBe(save);
  expect(save?.disabled).toBe(false);
  await vi.advanceTimersByTimeAsync(2000);
  save?.click();
  await vi.advanceTimersByTimeAsync(1000);
  expect(toast?.hidden).toBe(false);
  await vi.advanceTimersByTimeAsync(2000);
  expect(toast?.hidden).toBe(true);
  save?.click();
  await vi.advanceTimersByTimeAsync(0);
  view.dispose();
  expect(vi.getTimerCount()).toBe(0);
});

it("allows manual model entry after failed discovery and preserves it when the list refreshes", async () => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value: vi.fn() },
    close: { configurable: true, value: vi.fn() }
  });
  const save = vi.fn().mockResolvedValue(undefined);
  const models = vi
    .fn()
    .mockRejectedValueOnce(new Error("HTTP 401"))
    .mockResolvedValue([
      {
        id: "listed-model",
        name: "Listed Model",
        efforts: [],
        defaultEffort: "default",
        vision: false
      }
    ]);
  const view = paperSettingsView(document, {
    load: () => ({ ...defaultPaperSettings("saved-model"), provider: "compatible" }),
    save,
    models,
    probe: vi.fn()
  });
  cleanup.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  const choice = view.root.querySelector<HTMLSelectElement>('[name="paperModelChoice"]');
  const input = view.root.querySelector<HTMLInputElement>('[name="paperModel"]');
  const refresh = view.root.querySelector<HTMLButtonElement>(
    '[data-action="paper-settings-models"]'
  );
  if (!choice || !input || !refresh) throw new Error("Missing model controls");
  const dismiss = () =>
    view.root
      .querySelector<HTMLButtonElement>('[data-action="paper-settings-notice-close"]')
      ?.click();
  refresh.click();
  await vi.waitFor(() => {
    expect(view.root.querySelector('[role="status"]')?.textContent).toContain("401");
    expect(view.root.querySelector("dialog")).toBeNull();
  });
  dismiss();
  expect(choice.disabled).toBe(false);
  expect(view.root.querySelector<HTMLElement>(".ps-layout")?.inert).toBe(false);
  choice.value = "manual";
  choice.dispatchEvent(new Event("change"));
  expect(input.closest<HTMLElement>("label")?.hidden).toBe(false);
  expect(input.readOnly).toBe(false);
  expect(input.disabled).toBe(false);
  input.value = "my-custom-model";
  input.dispatchEvent(new Event("input"));
  refresh.click();
  await vi.waitFor(() => {
    expect(view.root.querySelector('[role="status"]')?.textContent).toContain("已获取 1 个模型");
    expect(view.root.querySelector("dialog")).toBeNull();
  });
  dismiss();
  expect(choice.value).toBe("manual");
  expect(input.value).toBe("my-custom-model");
  expect(choice.querySelector('option[value="model:listed-model"]')).not.toBeNull();
  view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-save"]')?.click();
  await vi.waitFor(() => {
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ model: "my-custom-model" }), "");
  });
});

it("clears model choices when the endpoint changes without erasing the manual ID", async () => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value: vi.fn()
  });
  const view = paperSettingsView(document, {
    load: () => ({ ...defaultPaperSettings("saved-model"), provider: "compatible" }),
    save: vi.fn(),
    probe: vi.fn(),
    models: vi.fn().mockResolvedValue([{ id: "old-endpoint-model", name: "Old model" }])
  });
  cleanup.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-models"]')?.click();
  await vi.waitFor(() => {
    expect(view.root.querySelector('option[value="model:old-endpoint-model"]')).not.toBeNull();
  });
  const address = view.root.querySelector<HTMLInputElement>('[name="paperBaseUrl"]');
  if (!address) throw new Error("Missing endpoint input");
  address.value = "https://another.example/v1";
  address.dispatchEvent(new Event("input"));
  expect(view.root.querySelector('option[value="model:old-endpoint-model"]')).toBeNull();
  expect(view.root.querySelector<HTMLInputElement>('[name="paperModel"]')?.value).toBe(
    "saved-model"
  );
});
it("explains actual reading availability and preserves hidden advanced choices", () => {
  const settings = {
    ...defaultPaperSettings("model"),
    provider: "compatible" as const,
    apiProtocol: "chat-completions" as const,
    reading: "full" as const,
    capabilities: { ...defaultPaperSettings("model").capabilities, tools: "yes" as const }
  };
  const view = paperSettingsView(document, {
    load: () => settings,
    save: vi.fn(),
    models: vi.fn(),
    probe: vi.fn()
  });
  cleanup.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  const choose = (value: string) =>
    view.root.querySelector<HTMLInputElement>(`[name="paperReading"][value="${value}"]`)?.click();
  const status = view.root.querySelector<HTMLElement>(".ps-reading-status");
  const badges = () =>
    Array.from(view.root.querySelectorAll(".ps-capabilities span"), (el) => el.textContent);
  expect(badges()).toEqual(["文字", "尚未检查", "图片", "尚未检查", "PDF 直接上传", "尚未检查"]);
  expect(view.root.textContent).not.toContain("工具调用");
  expect(view.root.querySelector('[name="paperCapability-tools"]')).toBeNull();
  expect(view.root.querySelector(".ps-capabilities [title]")).toBeNull();
  expect(view.root.querySelector(".ps-capabilities")?.textContent).not.toContain("按需补看");
  const protocol = view.root.querySelector<HTMLSelectElement>('[name="paperApiProtocol"]');
  expect(view.root.querySelector<HTMLInputElement>('[name="paperReading"]:checked')?.value).toBe(
    "full"
  );
  expect(status?.textContent).toContain("支持的输入");
  expect(protocol?.closest<HTMLElement>('[role="tabpanel"]')?.hidden).toBe(true);
  expect(protocol?.value).toBe("chat-completions");
  choose("auto");
  expect(status?.textContent).toContain("图片输入尚未确认");
  expect(view.root.textContent).not.toContain("手动覆盖模型能力");
  expect(view.root.querySelector('[name^="paperCapability-"]')).toBeNull();
  choose("text");
  expect(status?.hidden).toBe(false);
  const budget = view.root.querySelector<HTMLInputElement>('[name="paperPageBudget"]');
  if (!budget) throw new Error("Missing budget");
  budget.value = "0";
  budget.dispatchEvent(new Event("change"));
  expect(status?.hidden).toBe(true);
  expect(protocol?.value).toBe("chat-completions");
});
it("makes a self-contained PDF capability fixture without any user document", () => {
  const pdf = atob(testPDF("123456", btoa).split(",")[1] ?? "");
  expect(pdf).toContain("%PDF-1.4");
  expect(pdf).toContain("(123456) Tj");
  const offset = Number(/startxref\n(\d+)/u.exec(pdf)?.[1]);
  expect(pdf.slice(offset)).toMatch(/^xref/u);
});
it("separates the visible per-question allowance from advanced initial material", async () => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    }
  });
  const save = vi.fn().mockResolvedValue(undefined);
  const view = paperSettingsView(document, {
    load: () => defaultPaperSettings("model"),
    save,
    models: vi.fn(),
    probe: vi.fn()
  });
  cleanup.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  const budget = view.root.querySelector<HTMLInputElement>('[name="paperPageBudget"]');
  if (!budget) throw new Error("Missing budget");
  expect(budget.closest("details")).toBeNull();
  const initial = view.root.querySelector<HTMLInputElement>('[name="paperReading"][value="auto"]');
  if (!initial) throw new Error("Missing initial choice");
  expect(initial.closest<HTMLElement>('[role="tabpanel"]')?.hidden).toBe(true);
  view.root.querySelector<HTMLButtonElement>('[data-settings-page="advanced"]')?.click();
  expect(initial.closest<HTMLElement>('[role="tabpanel"]')?.hidden).toBe(false);
  initial.click();
  const count = view.root.querySelector<HTMLInputElement>('[name="paperInitialPages"]');
  if (!count) throw new Error("Missing count");
  count.value = "3";
  budget.value = "6";
  budget.dispatchEvent(new Event("change"));
  view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-save"]')?.click();
  await vi.waitFor(() => {
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ initialPages: 3, pageBudget: 6 }),
      ""
    );
  });
});

it("switches categories by keyboard, preserves edits, and keeps connection actions together", () => {
  const view = paperSettingsView(document, {
    load: () => defaultPaperSettings("model"),
    save: vi.fn(),
    models: vi.fn(),
    probe: vi.fn()
  });
  cleanup.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  const tabs = Array.from(view.root.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const reading = tabs[0],
    connection = tabs[1],
    advanced = tabs[2];
  if (!reading || !connection || !advanced) throw new Error("Missing settings categories");
  expect(tabs.map((tab) => tab.textContent)).toEqual(["阅读与回答", "连接与模型", "高级设置"]);
  const visible = () =>
    Array.from(view.root.querySelectorAll<HTMLElement>('[role="tabpanel"]')).filter(
      (panel) => !panel.hidden
    );
  expect(visible()).toHaveLength(1);
  expect(reading.getAttribute("aria-selected")).toBe("true");
  const prompt = view.root.querySelector<HTMLTextAreaElement>('[name="paperPrompt"]');
  if (!prompt) throw new Error("Missing prompt");
  prompt.value = "保留这段尚未保存的指令";
  reading.focus();
  reading.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  expect(document.activeElement).toBe(connection);
  expect(connection.getAttribute("aria-selected")).toBe("true");
  expect(
    visible()[0]?.contains(view.root.querySelector('[data-action="paper-settings-probe"]'))
  ).toBe(true);
  expect(view.root.querySelector('footer [data-action="paper-settings-probe"]')).toBeNull();
  connection.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
  expect(document.activeElement).toBe(advanced);
  expect(visible()).toHaveLength(1);
  reading.click();
  expect(prompt.value).toBe("保留这段尚未保存的指令");
  view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-initial"]')?.click();
  expect(advanced.getAttribute("aria-selected")).toBe("true");
  expect(visible()).toHaveLength(1);
});

it("distinguishes untested, inconclusive and interrupted checks and saves the result", async () => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    }
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: vi.fn(),
    fillText: vi.fn()
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,AA==");
  const settings = { ...defaultPaperSettings("model"), provider: "compatible" as const };
  const probe = vi.fn().mockResolvedValue({
    text: "yes",
    images: "yes",
    pdf: "unknown",
    tools: "unknown",
    inputChecks: {
      text: { outcome: "passed" },
      images: { outcome: "passed" },
      pdf: { outcome: "request-failed", status: 400 }
    }
  });
  const save = vi.fn(() => Promise.resolve());
  const view = paperSettingsView(document, { load: () => settings, models: vi.fn(), probe, save });
  cleanup.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  const badge = () => view.root.querySelector(".ps-capabilities")?.textContent;
  const verify = view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-probe"]');
  expect(badge()).toContain("PDF 直接上传尚未检查");
  verify?.click();
  await vi.waitFor(() => {
    expect(verify?.disabled).toBe(false);
    expect(badge()).toContain("PDF 直接上传检查失败：接口拒绝此请求（400）");
    expect(view.root.querySelector(".ps-capabilities [title]")).toBeNull();
  });
  view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-save"]')?.click();
  await vi.waitFor(() => {
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        capabilityCheck: "completed",
        inputChecks: {
          text: { outcome: "passed" },
          images: { outcome: "passed" },
          pdf: { outcome: "request-failed", status: 400 }
        },
        capabilities: { text: "yes", images: "yes", pdf: "unknown", tools: "unknown" }
      }),
      ""
    );
  });
  await vi.waitFor(() => {
    expect(verify?.disabled).toBe(false);
  });
  // Changing the model invalidates a previous check.
  const model = view.root.querySelector<HTMLInputElement>('[name="paperModel"]');
  if (!model) throw new Error("Missing model");
  model.value = "new-model";
  model.dispatchEvent(new Event("input"));
  expect(badge()).toContain("PDF 直接上传尚未检查");
  probe.mockRejectedValue(new Error("timeout"));
  verify?.click();
  await vi.waitFor(() => {
    expect(verify?.disabled).toBe(false);
  });
  expect(badge()).toContain("PDF 直接上传尚未检查");
  expect(view.root.textContent).toContain("检查失败：连接中断或超时，请重试");
  expect(view.root.querySelector("dialog")).toBeNull();
  expect(view.root.querySelector(".ps-capabilities [title]")).toBeNull();
});

it("keeps automatic connection details hidden and only exposes recovery after a compatibility failure", async () => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    }
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: vi.fn(),
    fillText: vi.fn()
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,AA==");
  const probe = vi.fn().mockRejectedValue(new Error("HTTP 401"));
  const view = paperSettingsView(document, {
    load: () => ({ ...defaultPaperSettings("model"), provider: "compatible" }),
    save: vi.fn(),
    models: vi.fn(),
    probe
  });
  cleanup.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  const help = view.root.querySelector<HTMLDetailsElement>("[data-compatibility-help]");
  const verify = view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-probe"]');
  const protocol = view.root.querySelector<HTMLSelectElement>('[name="paperApiProtocol"]');
  if (!help || !verify || !protocol) throw new Error("Missing connection controls");
  expect(help.hidden).toBe(true);
  expect(protocol.value).toBe("auto");
  verify.click();
  await vi.waitFor(() => {
    expect(verify.disabled).toBe(false);
  });
  expect(help.hidden).toBe(true);
  view.root.querySelector("dialog")?.remove();
  probe.mockRejectedValue(new PaperCompatibilityError());
  verify.click();
  await vi.waitFor(() => {
    expect(help.hidden).toBe(false);
  });
  expect(help.open).toBe(false);
  expect(help.querySelector("summary")?.textContent).toBe("尝试其他兼容方式");
  expect(help.closest<HTMLElement>('[role="tabpanel"]')?.hidden).toBe(false);
  expect(protocol.value).toBe("auto");
  protocol.value = "chat-completions";
  protocol.dispatchEvent(new Event("change"));
  expect(help.hidden).toBe(false);
  expect(help.querySelector("summary")?.textContent).toBe("已手动设置连接方式");
  protocol.value = "auto";
  protocol.dispatchEvent(new Event("change"));
  expect(help.hidden).toBe(true);
});

it("guides model selection after switching to Codex before checking or saving", async () => {
  const probe = vi.fn(),
    save = vi.fn();
  const view = paperSettingsView(document, {
    load: () => ({ ...defaultPaperSettings("api-model"), provider: "compatible" }),
    probe,
    save,
    models: vi.fn().mockResolvedValue([
      {
        id: "codex-model",
        name: "Codex model",
        efforts: [],
        defaultEffort: "default",
        vision: true
      }
    ])
  });
  cleanup.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  const provider = view.root.querySelector<HTMLSelectElement>('[name="paperProvider"]');
  if (!provider) throw new Error("Missing provider");
  provider.value = "codex";
  provider.dispatchEvent(new Event("change"));
  const check = view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-probe"]');
  expect(check?.textContent).toBe("检查模型");
  check?.click();
  view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-save"]')?.click();
  expect(probe).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(view.root.querySelector("dialog")).toBeNull();
  expect(view.root.textContent).toContain("请先点击「获取列表」并选择模型。");
  expect(document.activeElement).toBe(view.root.querySelector('[name="paperModelChoice"]'));
  view.root.querySelector<HTMLButtonElement>('[data-action="paper-settings-models"]')?.click();
  await vi.waitFor(() => {
    expect(view.root.querySelector<HTMLInputElement>('[name="paperModel"]')?.value).toBe(
      "codex-model"
    );
  });
  expect(view.root.textContent).not.toContain("请先点击「获取列表」并选择模型。");
});

it("scopes reasoning levels to the selected model and labels materials by transport", () => {
  const saved = {
    ...defaultPaperSettings("a"),
    provider: "compatible" as const,
    effort: "low",
    apiProtocol: "chat-completions" as const
  };
  const models = [
    { id: "a", name: "A", efforts: ["low", "high"], defaultEffort: "default", vision: false },
    { id: "b", name: "B", efforts: [], defaultEffort: "default", vision: false }
  ];
  const view = paperSettingsView(document, {
    load: () => saved,
    cachedModels: () => models,
    models: vi.fn(),
    probe: vi.fn(),
    save: vi.fn()
  });
  cleanup.push(() => {
    view.dispose();
  });
  const select = (name: string) => {
    const field = view.root.querySelector<HTMLSelectElement>(`[name="${name}"]`);
    if (!field) throw new Error("Missing field: " + name);
    return field;
  };
  const effort = select("paperEffort"),
    model = select("paperModelChoice");
  expect(Array.from(effort.options).map((o) => o.value)).toEqual(["default", "low", "high"]);
  expect(effort.value).toBe("low");
  model.value = "model:b";
  model.dispatchEvent(new Event("change"));
  expect(Array.from(effort.options).map((o) => o.value)).toEqual(["default"]);
  expect(effort.disabled).toBe(true);
  const heading = () => Array.from(view.root.querySelectorAll("h3")).map((h) => h.textContent);
  expect(heading()).toContain("每次提问附带的论文素材");
  const protocol = select("paperApiProtocol");
  protocol.value = "conversations";
  protocol.dispatchEvent(new Event("change"));
  expect(heading()).toContain("新聊天首次提供");
});

it("places connection diagnostics in Advanced and disposes them when settings close", () => {
  const root = document.createElement("div");
  root.textContent = "本机服务运行中";
  const dispose = vi.fn();
  const view = paperSettingsView(document, {
    load: () => defaultPaperSettings("model"),
    save: vi.fn(),
    models: vi.fn(),
    probe: vi.fn(),
    diagnostics: () => ({ root, dispose })
  });
  document.body.append(view.root);
  expect(root.closest<HTMLElement>('[role="tabpanel"]')?.hidden).toBe(true);
  view.root.querySelector<HTMLButtonElement>('[data-settings-page="advanced"]')?.click();
  expect(root.closest<HTMLElement>('[role="tabpanel"]')?.hidden).toBe(false);
  expect(root.closest("section.ts-section")?.textContent).toContain("连接诊断");
  view.dispose();
  expect(dispose).toHaveBeenCalled();
});
