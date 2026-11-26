import type {
  TranslationCredentials,
  TranslationResult,
  TranslationStore
} from "../translation/baidu.js";

export type TranslationUI = {
  store: TranslationStore;
  load: () => TranslationCredentials | null;
  save: (value: TranslationCredentials) => Promise<void>;
  test: (value: TranslationCredentials) => Promise<TranslationResult>;
  translate: (text: string, active?: () => boolean) => Promise<TranslationResult>;
  usage: () => { used: number; limit: number };
};
export { translationSettings } from "./translation-settings.js";

export function translationSelection(
  doc: Document,
  text: string,
  api: TranslationUI,
  openSettings: () => void,
  alive: () => boolean
): HTMLElement {
  const root = doc.createElement("div");
  root.dataset.translationSelection = "true";
  root.style.cssText = "width:100%;min-width:0;";
  const action = doc.createElement("button"),
    result = doc.createElement("div");
  action.type = "button";
  action.textContent = "翻译";
  // Match the reader's native command buttons. Include the section's 5px vertical
  // padding in the hit area without changing the spacing of adjacent menu rows.
  action.style.cssText = "width:100%;text-align:start;margin:-5px 0;padding:5px 0;";
  action.addEventListener("mousedown", (event) => {
    // Keep the PDF selection intact while clicking the button's padded hit area.
    if (event.button === 0) event.preventDefault();
  });
  result.setAttribute("role", "status");
  result.hidden = true;
  result.style.cssText =
    "align-self:stretch;margin-top:6px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:180px;overflow:auto;user-select:text;-moz-user-select:text;";
  let running = false;
  const active = () => alive() && root.isConnected && api.store.get("enabled") !== "false";
  const run = async (): Promise<void> => {
    if (running || !active()) return;
    if (!api.load()) {
      openSettings();
      return;
    }
    running = true;
    action.disabled = true;
    action.textContent = "翻译中…";
    action.title = "";
    result.textContent = "";
    result.hidden = true;
    try {
      const translated = await api.translate(text, active);
      if (active()) {
        result.textContent = translated.text;
        result.hidden = false;
        action.textContent = "翻译";
        action.title = translated.cached ? "译文已缓存" : "重新翻译";
      }
    } catch (error) {
      if (active()) {
        result.textContent = error instanceof Error ? error.message : "翻译失败，请重试。";
        result.hidden = false;
        action.textContent = "重试";
      }
    } finally {
      running = false;
      action.disabled = false;
    }
  };
  action.addEventListener("click", (event) => {
    event.stopPropagation();
    void run();
  });
  root.append(action, result);
  if (
    api.load() &&
    api.store.get("auto") !== "false" &&
    /^[a-zA-Z]+(?:[-’'][a-zA-Z]+)*$/u.test(text) &&
    text.length <= 64
  ) {
    setTimeout(() => {
      void run();
    }, 350);
  }
  return root;
}
