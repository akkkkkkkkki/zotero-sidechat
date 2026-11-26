import { createPaperCapabilityCache } from "../preferences/paper-capability-cache.js";
import { isOfficialDeepSeek, resolveInputCapabilities } from "../providers/paper-input-support.js";
import { createPaperConversations } from "../providers/paper-conversations.js";
import {
  PaperCompatibilityError,
  probeConversations,
  probePaperConnection
} from "../providers/paper-conversation-probe.js";
import type { PDFDocumentRequest } from "../providers/paper-material.js";
import {
  parsePaperSettings,
  UNKNOWN_CAPABILITIES,
  type PaperSettings
} from "../preferences/paper-settings.js";
import { paperSettingsView } from "../ui/paper-settings.js";
import { translationCredentials, type CredentialHost } from "./translation-credentials.js";
import type { TranslationHost } from "./selection-translation.js";
import type { ZoteroUiAdapter, DialogHandle } from "./zotero-ui-types.js";
import type { ModelProvider, ProviderProfile } from "../providers/provider-types.js";
import { createPaperCompatible } from "../providers/paper-compatible.js";
import { listAPIModels, type PaperFetch } from "../providers/paper-api-client.js";
export function createPaperSettings(deps: {
  zotero: TranslationHost;
  ui: ZoteroUiAdapter;
  fetch: PaperFetch;
  codex: ModelProvider;
  legacyProfile: () => ProviderProfile;
  bridge: () => string;
  auth: (base: string) => Record<string, string> | undefined;
  changed: () => void;
  diagnostics?: Parameters<typeof paperSettingsView>[1]["diagnostics"];
}) {
  const pref = "extensions.zotero-ai-explain.paper-settings";
  const epochPref = `${pref}.connection-epoch`;
  let compatibilityIssue = false;
  const rawLoad = (): PaperSettings => {
    const raw = deps.zotero.Prefs.get(pref, true);
    return parsePaperSettings(typeof raw === "string" ? raw : null, deps.legacyProfile().model);
  };
  const cache = createPaperCapabilityCache({
    read: () => deps.zotero.Prefs.get(`${pref}.capability-cache`, true),
    write: (raw) => {
      deps.zotero.Prefs.set(`${pref}.capability-cache`, raw, true);
    }
  });
  cache.seed(rawLoad());
  const load = () => cache.restore(rawLoad());
  const credentials = (url: string) =>
    translationCredentials(
      deps.zotero.getMainWindow?.() as unknown as CredentialHost,
      `Paper Chat API: ${url}`
    );
  const key = (url: string) => credentials(url).load()?.key ?? "";
  const profile = (): ProviderProfile => {
    const c = load();
    return {
      ...deps.legacyProfile(),
      id: `paper-${c.provider}`,
      kind: c.provider === "codex" ? "local-agent-bridge" : "openai-compatible",
      baseUrl: c.provider === "codex" ? `${deps.bridge()}/codex` : c.baseUrl,
      model: c.model
    };
  };
  const catalogs = new Map<string, Awaited<ReturnType<typeof listAPIModels>>>();
  const catalogKey = (c: PaperSettings) => (c.provider === "codex" ? "codex" : c.baseUrl);
  const discover = async (c: PaperSettings, newKey = "", signal?: AbortSignal) => {
    const models =
      c.provider === "codex"
        ? ((await deps.codex.listPaperModels?.({
            ...profile(),
            baseUrl: `${deps.bridge()}/codex`
          })) ?? [])
        : await listAPIModels(deps.fetch, c, newKey || key(c.baseUrl), signal);
    catalogs.set(catalogKey(c), models);
    return models;
  };
  const provider: ModelProvider = {
    id: "paper-settings",
    displayName: "SideChat",
    listPaperModels: () => discover(load()),
    async *streamChat(request, signal) {
      const savedConfig = load();
      let config = {
        ...savedConfig,
        model: request.profile.model || savedConfig.model,
        effort: request.paperOptions?.effort ?? savedConfig.effort
      };
      if (config.model !== savedConfig.model) {
        config.capabilities = { ...UNKNOWN_CAPABILITIES };
        config.capabilityCheck = "not-run";
        config.inputChecks = undefined;
        config.inputModalities = undefined;
      }
      config = cache.restore(config);
      config.capabilities = resolveInputCapabilities(
        config,
        catalogs.get(catalogKey(config))?.find((m) => m.id === config.model)
      );
      if (config.provider === "codex") {
        const epoch = deps.zotero.Prefs.get(epochPref, true);
        yield* deps.codex.streamChat(
          typeof epoch === "string" && request.correlationId
            ? { ...request, correlationId: `${request.correlationId}:connection:${epoch}` }
            : request,
          signal
        );
        return;
      }
      if (config.effort !== "default") {
        let catalog = catalogs.get(catalogKey(config));
        if (!catalog) {
          yield { type: "progress", text: "正在获取模型档位…" };
          catalog = await discover(config, "", signal).catch(() => []);
          if (signal.aborted) throw new Error("请求已停止。");
        }
        if (!catalog.find((m) => m.id === config.model)?.efforts.includes(config.effort))
          config.effort = "default";
      }
      const common = {
        fetch: deps.fetch,
        settings: () => config,
        key,
        document: (async (path, action, pages, signal) => {
          const base = deps.bridge();
          const response = await deps.fetch(`${base}/api/paper-document`, {
            method: "POST",
            headers: { "content-type": "application/json", ...deps.auth(`${base}/codex`) },
            body: JSON.stringify({ path, action, pages }),
            signal
          });
          if (!response.ok) {
            const result = (await response.json()) as { error?: string };
            throw new Error(result.error ?? "无法读取 PDF 页面，请检查本地桥接服务与 Poppler。");
          }
          return (await response.json()) as {
            pages?: number;
            dataUrl?: string;
            content?: { type: string; text?: string; imageUrl?: string }[];
          };
        }) as PDFDocumentRequest
      };
      let support =
        isOfficialDeepSeek(config) && config.apiProtocol === "auto"
          ? "no"
          : config.conversationSupport;
      if (config.apiProtocol === "auto" && support === "unknown") {
        yield { type: "progress", text: "正在验证接口能否保存并续接会话…" };
        const check = new AbortController();
        const stop = () => {
          check.abort();
        };
        signal.addEventListener("abort", stop, { once: true });
        if (signal.aborted) check.abort();
        const timer = setTimeout(stop, 45000);
        try {
          support = await probeConversations(deps.fetch, config, key(config.baseUrl), check.signal);
        } finally {
          clearTimeout(timer);
          signal.removeEventListener("abort", stop);
        }
        // Do not overwrite settings changed while detection was in flight.
        if (JSON.stringify(load()) === JSON.stringify(savedConfig)) {
          compatibilityIssue = support === "unknown";
          deps.zotero.Prefs.set(
            pref,
            JSON.stringify({ ...savedConfig, conversationSupport: support }),
            true
          );
        }
        if (support === "unknown") throw new PaperCompatibilityError();
      }
      const useConversation =
        config.apiProtocol === "conversations" ||
        (config.apiProtocol === "auto" && support === "yes");
      const api = useConversation
        ? createPaperConversations({
            ...common,
            hash: (text) => deps.zotero.Utilities.Internal.md5(text),
            epoch: () => {
              const value = deps.zotero.Prefs.get(epochPref, true);
              return typeof value === "string" ? value : "";
            }
          })
        : createPaperCompatible(common);
      yield* api.streamChat(request, signal);
    }
  };
  let dialog: DialogHandle | null = null,
    view: ReturnType<typeof paperSettingsView> | null = null;
  const clearCapabilities = () => {
    const saved = load();
    cache.remove(saved);
    deps.zotero.Prefs.set(
      pref,
      JSON.stringify({
        ...saved,
        capabilities: { ...UNKNOWN_CAPABILITIES },
        capabilityCheck: "not-run",
        inputChecks: undefined,
        inputModalities: undefined
      }),
      true
    );
  };
  const open = (model?: string) => {
    const doc = deps.zotero.getMainWindow?.().document;
    if (!doc) return;
    view?.dispose();
    dialog?.close();
    view = paperSettingsView(doc, {
      ...(deps.diagnostics ? { diagnostics: deps.diagnostics } : {}),
      compatibilityIssue,
      load: () => {
        const saved = load();
        return model && model !== saved.model
          ? cache.restore({
              ...saved,
              model,
              capabilities: { ...UNKNOWN_CAPABILITIES },
              capabilityCheck: "not-run",
              inputChecks: undefined,
              inputModalities: undefined
            })
          : saved;
      },
      save: async (settings, newKey) => {
        let checked = parsePaperSettings(JSON.stringify(settings), deps.legacyProfile().model);
        if (newKey && checked.provider === "compatible") {
          await credentials(checked.baseUrl).save({ appid: checked.baseUrl, key: newKey });
          cache.clearAddress(checked);
          catalogs.delete(catalogKey(checked));
        }
        checked = cache.remember(checked);
        if (
          load().provider !== checked.provider ||
          load().baseUrl !== checked.baseUrl ||
          load().apiProtocol !== checked.apiProtocol ||
          newKey
        ) {
          compatibilityIssue = false;
          // Rebuild provider context from local history after a connection switch.
          // Otherwise Codex would resume a thread that missed intervening API turns.
          deps.zotero.Prefs.set(
            epochPref,
            `${String(Date.now())}-${Math.random().toString(36).slice(2)}`,
            true
          );
        }
        deps.zotero.Prefs.set(pref, JSON.stringify(checked), true);
        deps.changed();
      },
      cachedCapabilities: cache.restore,
      cachedModels: (settings) => catalogs.get(catalogKey(settings)) ?? [],
      models: discover,
      probe: async (settings, newKey, image, pdf, code, signal) => {
        if (settings.provider === "codex") {
          const models =
            (await deps.codex.listPaperModels?.({
              ...profile(),
              baseUrl: `${deps.bridge()}/codex`
            })) ?? [];
          const model = models.find((m) => m.id === settings.model);
          if (!model) throw new Error("该模型不在 Codex 可用列表中。");
          const checked = cache.remember({
            ...settings,
            capabilities: {
              text: "yes",
              images: model.vision ? "yes" : "no",
              pdf: "no",
              tools: model.vision ? "yes" : "unknown"
            },
            inputChecks: undefined
          });
          return checked.capabilities;
        }
        const controller = new AbortController();
        const stop = () => {
          controller.abort();
        };
        signal.addEventListener("abort", stop, { once: true });
        const timer = setTimeout(stop, 90000);
        if (signal.aborted) controller.abort();
        try {
          const result = await probePaperConnection(
            deps.fetch,
            settings,
            newKey || key(settings.baseUrl),
            image,
            pdf,
            code,
            controller.signal,
            catalogs.get(catalogKey(settings))?.find((m) => m.id === settings.model)
          );
          compatibilityIssue = false;
          if (!newKey) {
            const checked = cache.remember({
              ...settings,
              capabilities: {
                text: result.text,
                images: result.images,
                pdf: result.pdf,
                tools: result.tools
              },
              inputChecks: result.inputChecks,
              capabilityCheck: "completed"
            });
            return {
              ...result,
              ...checked.capabilities,
              ...(checked.inputChecks ? { inputChecks: checked.inputChecks } : {})
            };
          }
          return result;
        } catch (error) {
          if (error instanceof PaperCompatibilityError) compatibilityIssue = true;
          throw error;
        } finally {
          clearTimeout(timer);
          signal.removeEventListener("abort", stop);
        }
      }
    });
    dialog = deps.ui.openDialog("SideChat 设置", view.root);
    const frame = view.root.closest<HTMLElement>(".zotero-ai-dialog");
    if (frame) {
      Object.assign(frame.style, {
        width: "940px",
        height: "min(660px, calc(100vh - 48px))",
        maxHeight: "calc(100vh - 32px)",
        minWidth: "0",
        maxWidth: "calc(100vw - 32px)",
        borderRadius: "14px",
        boxShadow: "0 16px 48px #0003"
      });
      const header = frame.querySelector<HTMLElement>(".zotero-ai-dialog__header");
      if (header) Object.assign(header.style, { flexShrink: "0", padding: "16px 24px" });
      const body = frame.querySelector<HTMLElement>(".zotero-ai-dialog__body");
      if (body)
        Object.assign(body.style, {
          padding: "0",
          display: "flex",
          flex: "1",
          minHeight: "0",
          overflow: "hidden"
        });
    }
  };
  return {
    load,
    clearCapabilities,
    resolve: (model: string): PaperSettings => {
      const saved = load();
      const config = cache.restore(
        model === saved.model
          ? saved
          : {
              ...saved,
              model,
              capabilities: { ...UNKNOWN_CAPABILITIES },
              inputChecks: undefined,
              inputModalities: undefined,
              capabilityCheck: "not-run"
            }
      );
      return {
        ...config,
        capabilities: resolveInputCapabilities(
          config,
          catalogs.get(catalogKey(config))?.find((m) => m.id === model)
        )
      };
    },
    profile,
    provider,
    open,
    shutdown() {
      view?.dispose();
      dialog?.close();
    }
  };
}
