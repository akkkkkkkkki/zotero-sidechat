import { declaredInputs, failedInputCheck, usesLocalPDF } from "./paper-input-support.js";
import {
  apiBaseUrl,
  type PaperSettings,
  type PaperCapabilities,
  type PaperInputChecks,
  UNKNOWN_CAPABILITIES
} from "../preferences/paper-settings.js";
import type { PaperModel } from "./provider-types.js";
export type PaperFetch = (url: string, init: RequestInit) => Promise<Response>;
export type APIMessage = {
  reasoning_content?: string;
  role: string;
  content: unknown;
  tool_calls?: unknown;
  tool_call_id?: string;
};
export async function apiRequest(
  fetch: PaperFetch,
  settings: PaperSettings,
  key: string,
  path: string,
  body: unknown,
  signal?: AbortSignal,
  method?: "DELETE"
): Promise<Response> {
  const response = await fetch(`${apiBaseUrl(settings.baseUrl)}/${path}`, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { Authorization: `Bearer ${key}` } : {})
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...(signal ? { signal } : {})
  });
  if (!response.ok) {
    // Do not echo arbitrary provider bodies: gateways sometimes include request credentials.
    if (response.status === 400 || response.status === 413) {
      const body = (await response.json().catch(() => null)) as {
        error?: { code?: string; type?: string };
      } | null;
      const code = body?.error?.code ?? body?.error?.type;
      if (
        response.status === 413 ||
        code === "context_length_exceeded" ||
        code === "context_window_exceeded"
      ) {
        const error = new Error(
          "本次材料超过接口的请求或上下文上限。聊天记录已保留，插件不会自动删减或付费生成摘要；请新建聊天缩短上下文，或选择容量更大的模型。"
        );
        Object.assign(error, { status: response.status });
        throw error;
      }
    }
    const operation = path === "models" ? "获取模型列表（GET /models）" : "接口请求";
    const auth = key
      ? "插件已读取 API Key，并设置 Authorization 认证头。"
      : "本次请求没有携带 API Key：插件未取得可用密钥，未设置 Authorization 认证头。";
    const reason =
      response.status === 401
        ? `身份验证未通过（HTTP 401）。\n${auth}\n这不能单独判断密钥是否失效，需要继续核对实际请求。`
        : response.status === 402
          ? "账户余额不足或服务商要求付费（HTTP 402），请检查 API 账户。"
          : response.status === 403
            ? "服务商拒绝访问（HTTP 403），请检查账户、模型或接口访问权限。"
            : response.status === 429
              ? "请求频率或额度受限（HTTP 429），请稍后重试或检查服务商的使用限制。"
              : `接口请求失败（HTTP ${String(response.status)}）。请检查接口配置或稍后重试。`;
    const error = new Error(`${operation}失败：${reason}`);
    Object.assign(error, { status: response.status });
    throw error;
  }
  return response;
}
export async function listAPIModels(
  fetch: PaperFetch,
  settings: PaperSettings,
  key: string,
  signal?: AbortSignal
): Promise<PaperModel[]> {
  const controller = new AbortController();
  const stop = () => {
    controller.abort();
  };
  if (signal?.aborted) stop();
  else signal?.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(() => {
    controller.abort();
  }, 15000);
  try {
    const result = (await (
      await apiRequest(fetch, settings, key, "models", undefined, controller.signal)
    ).json()) as {
      data?: (null | {
        id?: unknown;
        input_modalities?: unknown;
        supported_reasoning_efforts?: unknown;
        effort?: { supported_levels?: unknown; default_level?: unknown };
        reasoning?: { supported_efforts?: unknown };
      })[];
    };
    return (result.data ?? []).flatMap((m) => {
      if (typeof m?.id !== "string" || !m.id.trim()) return [];
      // /models often reports only IDs. Never infer effort levels from a model name.
      const raw: unknown =
        m.effort?.supported_levels ??
        m.supported_reasoning_efforts ??
        m.reasoning?.supported_efforts;
      const efforts = Array.isArray(raw)
        ? [
            ...new Set(
              (raw as unknown[]).filter(
                (v): v is string =>
                  typeof v === "string" && /^[a-z0-9_-]{1,32}$/i.test(v) && v !== "default"
              )
            )
          ]
        : [];
      const defaultEffort =
        typeof m.effort?.default_level === "string" && efforts.includes(m.effort.default_level)
          ? m.effort.default_level
          : "default";
      const inputModalities =
        Array.isArray(m.input_modalities) &&
        m.input_modalities.length > 0 &&
        m.input_modalities.every((v: unknown) => typeof v === "string" && /^[a-z_-]{1,32}$/.test(v))
          ? (m.input_modalities as string[])
          : undefined;
      return [
        {
          id: m.id,
          name: m.id,
          efforts,
          defaultEffort,
          vision: inputModalities?.includes("image") ?? false,
          ...(inputModalities ? { inputModalities } : {})
        }
      ];
    });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}
/** Small generated fixtures test actual reading, not just HTTP acceptance. */
export async function probePaperAPI(
  fetch: PaperFetch,
  settings: PaperSettings,
  key: string,
  image: string,
  pdf: string,
  code: string,
  signal: AbortSignal,
  model?: PaperModel
): Promise<PaperCapabilities & { inputChecks: PaperInputChecks }> {
  const result = { ...UNKNOWN_CAPABILITIES, inputChecks: {} as PaperInputChecks };
  const run = async (kind: "text" | "images" | "pdf", content: unknown) => {
    try {
      const response = await apiRequest(
        fetch,
        settings,
        key,
        "chat/completions",
        { model: settings.model, stream: false, messages: [{ role: "user", content }] },
        signal
      );
      const json = (await response.json()) as { choices?: { message?: Record<string, unknown> }[] };
      const message = json.choices?.[0]?.message;
      result[kind] =
        message && typeof message.content === "string" && message.content.includes(code)
          ? "yes"
          : "unknown";
      result.inputChecks[kind] = { outcome: result[kind] === "yes" ? "passed" : "mismatch" };
    } catch (error) {
      if (signal.aborted) throw error;
      const status = (error as { status?: number }).status;
      // Auth, rate limits, model errors and generic 400s do not prove a missing capability.
      result[kind] = status === 415 ? "no" : "unknown";
      result.inputChecks[kind] = failedInputCheck(error);
    }
  };
  await run("text", `Reply with exactly ${code}.`);
  if (result.inputChecks.text?.outcome === "request-failed") return result;
  if (declaredInputs(settings, model).images === "no") result.images = "no";
  else
    await run("images", [
      { type: "text", text: "Read the digits in this image. Reply with the digits only." },
      { type: "image_url", image_url: { url: image } }
    ]);
  if (usesLocalPDF(settings)) result.pdf = "no";
  else
    await run("pdf", [
      { type: "text", text: "Read the digits printed in this PDF. Reply with the digits only." },
      { type: "file", file: { filename: "capability-test.pdf", file_data: pdf } }
    ]);
  return result;
}
