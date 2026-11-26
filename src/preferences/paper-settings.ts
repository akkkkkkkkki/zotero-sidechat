export type ReadingMode = "auto" | "full" | "text";
export type Capability = "yes" | "no" | "unknown";
export type PaperCapabilities = Record<"text" | "images" | "pdf" | "tools", Capability>;
export type PaperInputCheck = {
  outcome: "passed" | "mismatch" | "request-failed";
  status?: number;
};
export type PaperInputChecks = Partial<Record<"text" | "images" | "pdf", PaperInputCheck>>;
export type PaperSettings = {
  version: 1;
  provider: "codex" | "compatible";
  baseUrl: string;
  model: string;
  effort: string;
  reading: ReadingMode;
  initialPages?: number;
  pageBudget?: number;
  prompt: string;
  capabilities: PaperCapabilities;
  capabilityCheck?: "not-run" | "completed" | "incomplete";
  inputChecks?: PaperInputChecks | undefined;
  inputModalities?: string[] | undefined;
  apiProtocol: "auto" | "conversations" | "chat-completions";
  conversationSupport: Capability;
};
export const UNKNOWN_CAPABILITIES: PaperCapabilities = {
  text: "unknown",
  images: "unknown",
  pdf: "unknown",
  tools: "unknown"
};
function validInputChecks(value: unknown): value is PaperInputChecks {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, raw]: [string, unknown]) => {
    if (!["text", "images", "pdf"].includes(key) || !raw || typeof raw !== "object") return false;
    const check = raw as Record<string, unknown>;
    return (
      typeof check.outcome === "string" &&
      ["passed", "mismatch", "request-failed"].includes(check.outcome) &&
      (check.status === undefined ||
        (typeof check.status === "number" &&
          Number.isInteger(check.status) &&
          check.status >= 100 &&
          check.status <= 599))
    );
  });
}
export function defaultPaperSettings(model: string): PaperSettings {
  return {
    version: 1,
    provider: "codex",
    apiProtocol: "auto",
    conversationSupport: "unknown",
    baseUrl: "https://api.openai.com/v1",
    model,
    effort: "high",
    reading: "auto",
    initialPages: -1,
    pageBudget: 8,
    prompt: "默认用中文回答，保留关键英文术语。",
    capabilities: { ...UNKNOWN_CAPABILITIES },
    capabilityCheck: "not-run"
  };
}
export function apiBaseUrl(value: string): string {
  const url = new URL(value.trim());
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error("请填写不含密钥、查询参数的 HTTP(S) 接口地址。");
  if (url.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    throw new Error("远程接口请使用 HTTPS；本机接口可以使用 HTTP。");
  return url.href.replace(/\/+$/u, "");
}
export function parsePaperSettings(raw: string | null, fallbackModel: string): PaperSettings {
  if (!raw) return defaultPaperSettings(fallbackModel);
  const decoded: unknown = JSON.parse(raw);
  if (!decoded || typeof decoded !== "object")
    throw new Error("SideChat 设置格式不正确，原设置已保留。");
  const value = decoded as Partial<PaperSettings>;
  const capabilities = value.capabilities;
  if (
    (value.inputModalities !== undefined &&
      (!Array.isArray(value.inputModalities) ||
        value.inputModalities.length === 0 ||
        value.inputModalities.length > 32 ||
        !value.inputModalities.every(
          (v: unknown) => typeof v === "string" && /^[a-z_-]{1,32}$/.test(v)
        ))) ||
    (value.inputChecks !== undefined && !validInputChecks(value.inputChecks)) ||
    (value.capabilityCheck !== undefined &&
      !["not-run", "completed", "incomplete"].includes(value.capabilityCheck)) ||
    (value.initialPages !== undefined &&
      (!Number.isInteger(value.initialPages) ||
        value.initialPages < -1 ||
        value.initialPages > 40)) ||
    (value.pageBudget !== undefined &&
      (!Number.isInteger(value.pageBudget) || value.pageBudget < 0 || value.pageBudget > 16)) ||
    value.version !== 1 ||
    !["auto", "conversations", "chat-completions"].includes(value.apiProtocol ?? "auto") ||
    !["yes", "no", "unknown"].includes(value.conversationSupport ?? "unknown") ||
    !["codex", "compatible"].includes(value.provider ?? "") ||
    !["auto", "full", "text"].includes(value.reading ?? "") ||
    typeof value.model !== "string" ||
    !value.model.trim() ||
    typeof value.effort !== "string" ||
    typeof value.prompt !== "string" ||
    value.prompt.length > 12000 ||
    typeof value.baseUrl !== "string" ||
    !capabilities ||
    !Object.keys(UNKNOWN_CAPABILITIES).every((key) =>
      ["yes", "no", "unknown"].includes(capabilities[key as keyof PaperCapabilities])
    )
  )
    throw new Error("SideChat 设置格式不正确，原设置已保留。");
  return {
    ...value,
    initialPages: value.initialPages ?? (value.reading === "full" ? -1 : 0),
    pageBudget: value.pageBudget ?? (value.reading === "text" ? 0 : 8),
    apiProtocol: value.apiProtocol ?? "auto",
    conversationSupport: value.conversationSupport ?? "unknown",
    // Older capability checks used Chat Completions; don't assume they cover Responses too.
    capabilities:
      value.provider === "compatible" && value.apiProtocol === undefined
        ? { ...UNKNOWN_CAPABILITIES }
        : capabilities,
    baseUrl: apiBaseUrl(value.baseUrl),
    model: value.model.trim()
  } as PaperSettings;
}
