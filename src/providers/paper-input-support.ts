import type {
  PaperCapabilities,
  PaperInputCheck,
  PaperSettings
} from "../preferences/paper-settings.js";
import type { PaperModel } from "./provider-types.js";

export function isOfficialDeepSeek(settings: PaperSettings): boolean {
  if (settings.provider !== "compatible") return false;
  try {
    const url = new URL(settings.baseUrl);
    return url.origin === "https://api.deepseek.com" && ["/", "/v1", "/v1/"].includes(url.pathname);
  } catch {
    return false;
  }
}

/** These routes read PDFs locally. This is an adapter choice, not a claim about native PDF support. */
export function usesLocalPDF(settings: PaperSettings): boolean {
  return settings.provider === "codex" || isOfficialDeepSeek(settings);
}

/** Prefer service metadata; use documented model-specific rules only for the official endpoint.
 * Sources: https://api-docs.deepseek.com/api/list-models/ and /guides/vision/
 */
export function declaredInputs(
  settings: PaperSettings,
  model?: PaperModel
): Partial<PaperCapabilities> {
  const modalities =
    model?.id === settings.model ? model.inputModalities : settings.inputModalities;
  if (modalities?.length)
    return {
      text: modalities.includes("text") ? "yes" : "no",
      images: modalities.includes("image") ? "yes" : "no"
    };
  if (settings.provider === "codex" && model?.id === settings.model)
    return { text: "yes", images: model.vision ? "yes" : "no" };
  if (isOfficialDeepSeek(settings)) {
    if (settings.model === "deepseek-flash") return { text: "yes", images: "yes" };
    if (settings.model === "deepseek-v4-pro") return { text: "yes", images: "no" };
  }
  return {};
}

export function resolveInputCapabilities(
  settings: PaperSettings,
  model?: PaperModel
): PaperCapabilities {
  const caps = { ...settings.capabilities };
  const declared = declaredInputs(settings, model);
  for (const kind of ["text", "images"] as const) {
    // A failed real check must not be turned into a passing check by a static declaration.
    const check = settings.inputChecks?.[kind];
    if ((!check || (check.outcome === "request-failed" && check.status !== 415)) && declared[kind])
      caps[kind] = declared[kind];
  }
  if (usesLocalPDF(settings)) caps.pdf = "no";
  return caps;
}

export function failedInputCheck(error: unknown): PaperInputCheck {
  const status = (error as { status?: unknown } | null)?.status;
  return {
    outcome: "request-failed",
    ...(typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599
      ? { status }
      : {})
  };
}

export function inputCheckLabel(check: PaperInputCheck): string {
  if (check.outcome === "passed") return "检查通过";
  if (check.outcome === "mismatch") return "检查未通过：未读对测试内容";
  const reasons: Record<number, string> = {
    400: "接口拒绝此请求",
    401: "认证失败",
    402: "账户余额不足",
    403: "无访问权限",
    404: "接口或模型不存在",
    413: "材料超出上限",
    415: "不接受此格式",
    429: "额度或频率受限"
  };
  return check.status
    ? `检查失败：${reasons[check.status] ?? "服务请求失败"}（${String(check.status)}）`
    : "检查失败：连接中断或超时，请重试";
}
