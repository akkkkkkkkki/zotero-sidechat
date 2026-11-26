import { isRecord, readSsePayloads } from "./stream-events.js";
import type { APIMessage } from "./paper-api-client.js";
import type { ChatEvent } from "./provider-types.js";
export type ResponseItem = Record<string, unknown>;
export type PaperResponse = { id: string; output: ResponseItem[]; text: string };
export function responseText(output: ResponseItem[]): string {
  return output
    .filter((item) => item.type === "message" && item.role === "assistant")
    .flatMap((item): unknown[] => (Array.isArray(item.content) ? (item.content as unknown[]) : []))
    .filter(isRecord)
    .map((part) =>
      part.type === "output_text" && typeof part.text === "string"
        ? part.text
        : part.type === "refusal" && typeof part.refusal === "string"
          ? part.refusal
          : ""
    )
    .join("");
}
export function completeResponse(value: unknown): PaperResponse {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    value.status !== "completed" ||
    !Array.isArray(value.output)
  )
    throw new Error("Responses 回复未完成或格式无效，请重试。");
  const output = value.output.filter(isRecord);
  return { id: value.id, output, text: responseText(output) };
}
/** Convert known internal Chat Completions parts to the Responses input schema. */
export function responseInput(messages: APIMessage[]): ResponseItem[] {
  return messages.map((m) => {
    if (typeof m.content === "string") return { role: m.role, content: m.content };
    if (!Array.isArray(m.content)) throw new Error("论文消息内容无效。");
    return {
      role: m.role,
      content: m.content.filter(isRecord).map((part) => {
        if (part.type === "text") return { type: "input_text", text: part.text };
        if (part.type === "image_url" && isRecord(part.image_url))
          return { type: "input_image", image_url: part.image_url.url };
        if (part.type === "file" && isRecord(part.file))
          return { type: "input_file", ...part.file };
        throw new Error("无法转换论文附件。");
      })
    };
  });
}
export async function* readPaperResponse(
  response: Response,
  signal: AbortSignal
): AsyncGenerator<ChatEvent, PaperResponse> {
  if (response.headers.get("content-type")?.includes("application/json")) {
    const completed = completeResponse(await response.json());
    if (signal.aborted) throw new Error("请求已停止。");
    if (completed.text) yield { type: "delta", text: completed.text };
    return completed;
  }
  if (!response.body) throw new Error("接口没有返回回复流。");
  const reader = response.body.getReader();
  let completed: PaperResponse | undefined,
    streamed = "",
    phase = "";
  try {
    for await (const event of readSsePayloads(reader)) {
      if (signal.aborted) throw new Error("请求已停止。");
      if (!isRecord(event)) continue;
      const item =
        event.type === "response.output_item.added" && isRecord(event.item) ? event.item : null;
      const next =
        item?.type === "reasoning" ||
        event.type === "response.reasoning_summary_text.delta" ||
        event.type === "response.reasoning_text.delta"
          ? "模型正在思考…"
          : item?.type === "function_call" ||
              event.type === "response.function_call_arguments.delta"
            ? "正在准备读取论文页面…"
            : "";
      if (!streamed && next && next !== phase) {
        phase = next;
        yield { type: "progress", text: phase };
      }
      if (["error", "response.failed", "response.incomplete"].includes(String(event.type)))
        throw new Error("Responses 生成失败或未完成，请检查接口配置后重试。");
      if (
        (event.type === "response.output_text.delta" || event.type === "response.refusal.delta") &&
        typeof event.delta === "string"
      ) {
        streamed += event.delta;
        yield { type: "delta", text: event.delta };
      }
      if (event.type === "response.completed") {
        completed = completeResponse(event.response);
        break;
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  if (!completed || signal.aborted) throw new Error("回复连接提前结束，请重试。");
  if (streamed && !completed.text.startsWith(streamed))
    throw new Error("回复流与最终结果不一致，请重试。");
  if (completed.text.length > streamed.length)
    yield { type: "delta", text: completed.text.slice(streamed.length) };
  return completed;
}
