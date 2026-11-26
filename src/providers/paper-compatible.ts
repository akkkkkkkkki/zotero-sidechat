import {
  preparePaperMaterial,
  PAGE_TOOL,
  documentParts,
  type PDFDocumentRequest
} from "./paper-material.js";
export type { PDFDocumentRequest } from "./paper-material.js";
import { apiBaseUrl, type PaperSettings } from "../preferences/paper-settings.js";
import type { ChatEvent, ModelProvider } from "./provider-types.js";
import { isRecord, readSsePayloads } from "./stream-events.js";
import { apiRequest, type PaperFetch } from "./paper-api-client.js";
type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export function createPaperCompatible(deps: {
  fetch: PaperFetch;
  settings: () => PaperSettings;
  key: (baseUrl: string) => string;
  document: PDFDocumentRequest;
}): ModelProvider {
  return {
    id: "paper-compatible",
    displayName: "OpenAI compatible",
    async *streamChat(request, signal): AsyncIterable<ChatEvent> {
      const pageBudget = request.paperOptions?.pageBudget ?? 16;
      const settings = deps.settings(),
        key = deps.key(settings.baseUrl),
        path = request.paperOptions?.pdfPath;
      const { messages, tools } = yield* preparePaperMaterial(
        request,
        settings,
        deps.document,
        signal
      );
      let readPages = 0;
      for (let round = 0; round < 6; round++) {
        yield { type: "progress", text: "等待模型回复…" };
        const response = await apiRequest(
          deps.fetch,
          settings,
          key,
          "chat/completions",
          {
            model: settings.model,
            messages,
            stream: true,
            ...(settings.effort && settings.effort !== "default"
              ? { reasoning_effort: settings.effort }
              : {}),
            ...(tools && readPages < pageBudget && round < 5 ? { tools: [PAGE_TOOL] } : {})
          },
          signal
        );
        yield { type: "progress", text: "接口已响应，等待正文…" };
        let phase = "",
          reported = "";
        const calls = new Map<number, ToolCall>();
        let answer = "";
        let reasoning: string | undefined;
        const state = { finished: false };
        const consume = (payload: unknown): string => {
          if (!isRecord(payload)) return "";
          if (payload.error) throw new Error("接口返回生成错误，请检查模型配置。");
          const choices = payload.choices as
            | {
                delta?: Record<string, unknown>;
                message?: Record<string, unknown>;
                finish_reason?: string;
              }[]
            | undefined;
          const choice = choices?.[0],
            delta = choice?.delta ?? choice?.message;
          if (delta?.reasoning_content || delta?.reasoning) phase = "模型正在思考…";
          if (typeof delta?.reasoning_content === "string")
            reasoning = (reasoning ?? "") + delta.reasoning_content;
          if (Array.isArray(delta?.tool_calls) && delta.tool_calls.length)
            phase = "正在准备读取论文页面…";
          if (choice?.finish_reason) {
            if (!["stop", "tool_calls"].includes(choice.finish_reason))
              throw new Error(`回复未完成（${choice.finish_reason}）。请调整模型限制后重试。`);
            state.finished = true;
          }
          const pieces = delta?.tool_calls as
            | { index?: number; id?: string; function?: { name?: string; arguments?: string } }[]
            | undefined;
          for (const [fallback, piece] of (pieces ?? []).entries()) {
            const index = piece.index ?? fallback;
            if (index > 3) throw new Error("模型请求了过多读页工具。");
            const call = calls.get(index) ?? {
              id: "",
              type: "function",
              function: { name: "", arguments: "" }
            };
            if (piece.id) call.id = piece.id;
            call.function.name += piece.function?.name ?? "";
            call.function.arguments += piece.function?.arguments ?? "";
            calls.set(index, call);
          }
          return typeof delta?.content === "string" ? delta.content : "";
        };
        if (response.headers.get("content-type")?.includes("application/json")) {
          const delta = consume(await response.json());
          answer += delta;
          if (delta) yield { type: "delta", text: delta };
        } else {
          if (!response.body) throw new Error("接口没有返回回复流。");
          const reader = response.body.getReader();
          try {
            for await (const payload of readSsePayloads(reader)) {
              const delta = consume(payload);
              if (!answer && !delta && phase && reported !== phase) {
                reported = phase;
                yield { type: "progress", text: phase };
              }
              answer += delta;
              if (delta) yield { type: "delta", text: delta };
            }
          } finally {
            await reader.cancel().catch(() => undefined);
            reader.releaseLock();
          }
        }
        if (signal.aborted) throw new Error("请求已停止。");
        if (!state.finished) throw new Error("回复连接提前结束，请重试。");
        if (reasoning !== undefined)
          yield {
            type: "reasoning",
            reasoning: {
              baseUrl: apiBaseUrl(settings.baseUrl),
              model: settings.model,
              content: reasoning
            }
          };
        if (!calls.size) {
          if (!answer.trim()) throw new Error("模型未返回回答。");
          yield { type: "message_end" };
          return;
        }
        if (!tools || !path) throw new Error("此模式未启用读页工具。");
        messages.push({
          role: "assistant",
          content: answer || null,
          ...(reasoning !== undefined ? { reasoning_content: reasoning } : {}),
          tool_calls: [...calls.values()]
        });
        const pageParts: unknown[] = [];
        for (const call of calls.values()) {
          if (call.function.name !== "read_pdf_pages" || !call.id)
            throw new Error("模型返回了不支持的工具。");
          const args = JSON.parse(call.function.arguments) as { pages?: unknown };
          if (
            !Array.isArray(args.pages) ||
            !args.pages.length ||
            args.pages.length > 4 ||
            !args.pages.every((p) => Number.isInteger(p) && p > 0)
          )
            throw new Error("模型请求的页码无效。");
          const pages = args.pages as number[];
          if (readPages + pages.length > pageBudget) {
            messages.push({
              role: "tool",
              tool_call_id: call.id,
              content: `Page allowance exhausted (${String(pageBudget)}); answer using existing material and state missing evidence.`
            });
            readPages = pageBudget;
            continue;
          }
          readPages += pages.length;
          yield { type: "progress", text: `正在读取 PDF 第 ${pages.join("、")} 页…` };
          const data = await deps.document(path, "pages", pages, signal);
          messages.push({
            role: "tool",
            tool_call_id: call.id,
            content: `Requested page images follow: ${pages.join(", ")}.`
          });
          // Chat Completions tool messages cannot portably contain image parts.
          pageParts.push(...documentParts(data.content ?? []));
        }
        if (pageParts.length) messages.push({ role: "user", content: pageParts });
      }
      throw new Error("读页次数达到上限，请缩小问题范围。");
    }
  };
}
