import type { TranslationUI } from "./translation-view.js";
import { TRANSLATION_SETTINGS_CSS } from "./translation-settings-styles.js";

export function translationSettings(doc: Document, api: TranslationUI): HTMLElement {
  const root = doc.createElement("div");
  root.dataset.translationSettings = "true";
  root.className = "translation-settings";
  const style = doc.createElement("style");
  style.textContent = TRANSLATION_SETTINGS_CSS;
  const form = doc.createElement("div");
  root.append(style, form);
  const intro = doc.createElement("p");
  intro.className = "ts-intro";
  intro.textContent = "百度机器翻译 · 只翻译选中文字";
  form.append(intro);
  const grid = doc.createElement("div");
  grid.className = "ts-grid";
  form.append(grid);
  const section = (title: string) => {
    const box = doc.createElement("section"),
      heading = doc.createElement("h3");
    box.className = "ts-section";
    heading.textContent = title;
    box.append(heading);
    grid.append(box);
    return box;
  };
  const hint = (parent: HTMLElement, text: string) => {
    const node = doc.createElement("span");
    node.className = "ts-hint";
    node.textContent = text;
    parent.append(node);
    return node;
  };
  const field = (
    parent: HTMLElement,
    name: string,
    title: string,
    type: string,
    value: string,
    help: string
  ) => {
    const label = doc.createElement("label"),
      caption = doc.createElement("span"),
      input = doc.createElement("input");
    label.className = "ts-field";
    caption.className = "ts-label";
    caption.textContent = title;
    input.type = type;
    input.name = name;
    input.value = value;
    input.autocomplete = "off";
    label.append(caption, input);
    if (help) hint(label, help);
    parent.append(label);
    return input;
  };
  let saved = api.load();
  const connection = section("接口");
  connection.classList.add("ts-connection");
  const appid = field(
    connection,
    "translationAppid",
    "APPID",
    "text",
    saved?.appid ?? "",
    "百度控制台 → 开发者信息"
  );
  appid.placeholder = "输入 APPID";
  const key = field(connection, "translationApiKey", "API Key", "password", "", "");
  key.placeholder = saved ? "已保存；留空保留原 Key" : "粘贴 API Key";
  const behaviour = section("划词行为");
  behaviour.classList.add("ts-behaviour");
  const toggle = (name: string, title: string, help: string, checked: boolean) => {
    const label = doc.createElement("label"),
      text = doc.createElement("span"),
      input = doc.createElement("input");
    label.className = "ts-toggle";
    text.textContent = title;
    hint(text, help);
    input.type = "checkbox";
    input.name = name;
    input.checked = checked;
    input.setAttribute("role", "switch");
    input.setAttribute("aria-label", title);
    label.append(text, input);
    behaviour.append(label);
    return input;
  };
  const enabled = toggle(
    "translationEnabled",
    "启用划词翻译",
    "在选词浮窗中显示翻译入口",
    api.store.get("enabled") !== "false"
  );
  const auto = toggle(
    "translationAuto",
    "自动翻译单词",
    "选中英文单词即显示释义，长句手动翻译",
    api.store.get("auto") !== "false"
  );
  const updateAuto = () => {
    auto.disabled = !enabled.checked;
  };
  enabled.addEventListener("change", updateAuto);
  updateAuto();
  const usageSection = section("用量");
  const limit = field(
    usageSection,
    "translationLimit",
    "每月请求上限",
    "number",
    String(api.usage().limit),
    ""
  );
  limit.min = "0";
  limit.max = "50000";
  const limitRow = doc.createElement("div"),
    unit = doc.createElement("span");
  limitRow.className = "ts-limit-row";
  unit.textContent = "字符 / 月";
  limit.replaceWith(limitRow);
  limitRow.append(limit, unit);
  const usageHint = hint(usageSection, "");
  const updateUsage = () => {
    usageHint.textContent = `本机本月已请求约 ${api.usage().used.toLocaleString()} 字符`;
  };
  updateUsage();
  const details = doc.createElement("details"),
    summary = doc.createElement("summary"),
    explanation = doc.createElement("p");
  summary.textContent = "用量说明";
  explanation.textContent =
    "上限可设为 0–50,000 字符，仅统计此插件的请求。账户免费额度和其他应用用量请以百度控制台为准。";
  details.append(summary, explanation);
  usageSection.append(details);
  const actions = doc.createElement("div"),
    save = doc.createElement("button"),
    test = doc.createElement("button");
  actions.className = "ts-actions ts-footer";
  save.type = test.type = "button";
  save.dataset.action = "save-translation";
  test.dataset.action = "test-translation";
  save.className = "ts-primary";
  save.textContent = "保存";
  test.textContent = "测试连接";
  actions.append(save);
  const testRow = doc.createElement("div"),
    testStatus = doc.createElement("span");
  testRow.className = "ts-test-row";
  testStatus.className = "ts-hint";
  testStatus.setAttribute("role", "status");
  testRow.append(test, testStatus);
  connection.append(testRow);
  form.append(actions);

  const notice = (title: string, message: string, returnFocus: HTMLButtonElement) => {
    if (!root.isConnected) return;
    const overlay = doc.createElement("div"),
      panel = doc.createElement("section"),
      heading = doc.createElement("h3"),
      body = doc.createElement("p"),
      footer = doc.createElement("div"),
      close = doc.createElement("button");
    overlay.className = "ts-notice-overlay";
    panel.className = "ts-notice";
    panel.setAttribute("role", "alertdialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", title);
    body.id = `translation-notice-${Math.random().toString(36).slice(2)}`;
    panel.setAttribute("aria-describedby", body.id);
    heading.textContent = title;
    body.textContent = message;
    footer.className = "ts-actions";
    close.type = "button";
    close.className = "ts-primary";
    close.textContent = "知道了";
    const dismiss = () => {
      overlay.remove();
      form.inert = false;
      returnFocus.focus();
    };
    close.addEventListener("click", dismiss);
    overlay.addEventListener("keydown", (event) => {
      if (event.key === "Escape" || event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      } else if (event.key === "Tab") {
        event.preventDefault();
        close.focus();
      }
    });
    footer.append(close);
    panel.append(heading, body, footer);
    overlay.append(panel);
    form.inert = true;
    root.append(overlay);
    close.focus();
    // Gecko chrome may still consider the just-mounted button outside its focus tree.
    doc.defaultView?.requestAnimationFrame(() => {
      if (overlay.isConnected) close.focus();
    });
  };
  const readCredentials = () => {
    const secret = key.value.trim() || (saved?.appid === appid.value.trim() ? saved.key : "");
    if (!/^\d+$/u.test(appid.value.trim()) || !secret || /\s/u.test(secret))
      throw new Error("请填写正确的 APPID 和 API Key。");
    return { appid: appid.value.trim(), key: secret };
  };
  const commit = async (): Promise<void> => {
    if (save.disabled) return;
    save.disabled = test.disabled = true;
    const trigger = save;
    trigger.textContent = "保存中…";
    form.setAttribute("aria-busy", "true");
    form.inert = true;
    let title = "保存失败",
      message = "请重试。";
    try {
      const credentials = readCredentials();
      const max = Number(limit.value);
      if (!limit.value.trim() || !Number.isInteger(max) || max < 0 || max > 50000)
        throw new Error("本机上限请填写 0–50000 的整数。");
      await api.save(credentials);
      saved = credentials;
      api.store.set("limit", String(max));
      api.store.set("enabled", String(enabled.checked));
      api.store.set("auto", String(auto.checked));
      key.value = "";
      key.placeholder = "已保存；留空保留原 Key";
      title = "设置已保存";
      message = enabled.checked
        ? "重新选词即可使用翻译。"
        : "划词翻译已关闭，选词浮窗中不会显示翻译入口。";
    } catch (error) {
      title = "保存失败";
      message = error instanceof Error ? error.message : "请重试。";
    } finally {
      save.disabled = test.disabled = false;
      save.textContent = "保存";
      test.textContent = "测试连接";
      form.removeAttribute("aria-busy");
      form.inert = false;
      updateUsage();
    }
    notice(title, message, trigger);
  };
  save.addEventListener("click", () => {
    void commit();
  });
  test.addEventListener("click", () => {
    if (test.disabled) return;
    void (async () => {
      save.disabled = test.disabled = true;
      form.inert = true;
      test.textContent = "测试中…";
      testStatus.textContent = "";
      try {
        const result = await api.test(readCredentials());
        testStatus.textContent = `连接成功：${result.text}`;
      } catch (error) {
        testStatus.textContent = error instanceof Error ? error.message : "测试失败，请重试。";
      } finally {
        save.disabled = test.disabled = false;
        form.inert = false;
        test.textContent = "测试连接";
        updateUsage();
      }
    })();
  });
  return root;
}
