import { createBaiduTranslator, type TranslationStore } from "../translation/baidu.js";
import { translationSelection, translationSettings } from "../ui/translation-view.js";
import { translationCredentials, type CredentialHost } from "./translation-credentials.js";
import type { ZoteroGlobal } from "./zotero-ui-adapter.js";
import type { DialogHandle, ZoteroUiAdapter } from "./zotero-ui-types.js";

export type TranslationHost = ZoteroGlobal & {
  Prefs: {
    get(name: string, global: boolean): unknown;
    set(name: string, value: string, global: boolean): void;
  };
  Utilities: { Internal: { md5(text: string): string } };
};
export function createSelectionTranslation(
  zotero: TranslationHost,
  ui: ZoteroUiAdapter,
  pluginId: string
) {
  const prefix = "extensions.zotero-ai-explain.translation.";
  const store: TranslationStore = {
    get: (key) => {
      const value = zotero.Prefs.get(prefix + key, true);
      return typeof value === "string" ? value : null;
    },
    set: (key, value) => {
      zotero.Prefs.set(prefix + key, value, true);
    }
  };
  const credentialStore = () =>
    translationCredentials(zotero.getMainWindow?.() as unknown as CredentialHost);
  const load = () => credentialStore().load();
  const api = createBaiduTranslator({
    store,
    credentials: load,
    md5: (value) => zotero.Utilities.Internal.md5(value),
    fetch: globalThis.fetch.bind(globalThis)
  });
  const view = {
    ...api,
    store,
    load,
    test: async (credentials: { appid: string; key: string }) => {
      const probe = createBaiduTranslator({
        store: {
          get: (name) => (name === "cache" ? null : store.get(name)),
          set: (name, value) => {
            if (name !== "cache") store.set(name, value);
          }
        },
        credentials: () => credentials,
        md5: (value) => zotero.Utilities.Internal.md5(value),
        fetch: globalThis.fetch.bind(globalThis)
      });
      return probe.translate("salient");
    },
    save: async (value: Parameters<ReturnType<typeof translationCredentials>["save"]>[0]) => {
      await credentialStore().save(value);
    }
  };
  let stopped = false,
    dialog: DialogHandle | null = null;
  const openSettings = (): void => {
    try {
      const doc = zotero.getMainWindow?.().document;
      if (!doc) return;
      dialog?.close();
      const content = translationSettings(doc, view);
      dialog = ui.openDialog("划词翻译设置", content);
      const frame = content.closest<HTMLElement>(".zotero-ai-dialog");
      if (frame) {
        Object.assign(frame.style, {
          width: "780px",
          minWidth: "0",
          maxWidth: "calc(100vw - 32px)",
          maxHeight: "calc(100vh - 48px)",
          borderRadius: "14px",
          boxShadow: "0 16px 48px #0003"
        });
        const header = frame.querySelector<HTMLElement>(".zotero-ai-dialog__header");
        if (header)
          Object.assign(header.style, {
            background: "transparent",
            padding: "16px 20px",
            borderBottom: "0"
          });
        const body = frame.querySelector<HTMLElement>(".zotero-ai-dialog__body");
        if (body) body.style.padding = "0 20px 20px";
      }
    } catch {
      zotero.debug("Zotero AI Explain: could not open translation settings.");
    }
  };
  const handler: Parameters<NonNullable<ZoteroGlobal["Reader"]>["registerEventListener"]>[1] = (
    event
  ) => {
    const text = event.params?.annotation?.text?.trim();
    if (!text || stopped || store.get("enabled") === "false") return;
    try {
      event.append(translationSelection(event.doc, text, view, openSettings, () => !stopped));
    } catch {
      zotero.debug("Zotero AI Explain: could not mount selection translation.");
    }
  };
  const removeMenu = ui.addMenuItem("划词翻译设置…", openSettings);
  zotero.Reader?.registerEventListener("renderTextSelectionPopup", handler, pluginId);
  return {
    shutdown(): void {
      stopped = true;
      removeMenu();
      dialog?.close();
      zotero.Reader?.unregisterEventListener("renderTextSelectionPopup", handler);
    }
  };
}
