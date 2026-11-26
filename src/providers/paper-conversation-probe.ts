import type { PaperModel } from "./provider-types.js";
import {
  declaredInputs,
  failedInputCheck,
  isOfficialDeepSeek,
  usesLocalPDF
} from "./paper-input-support.js";
import type {
  Capability,
  PaperCapabilities,
  PaperInputChecks,
  PaperSettings
} from "../preferences/paper-settings.js";
import { remoteID } from "../conversation/paper-api-session.js";
import { apiRequest, probePaperAPI, type PaperFetch } from "./paper-api-client.js";
import { completeResponse } from "./paper-responses-wire.js";
export class PaperCompatibilityError extends Error {
  constructor() {
    super(
      "未能自动确认此接口的连接方式。请到SideChat 设置的「连接与模型」中选择「尝试其他兼容方式」。"
    );
    this.name = "PaperCompatibilityError";
  }
}
export type PaperConnectionProbe = PaperCapabilities & {
  conversations?: Capability;
  inputChecks?: PaperInputChecks;
};
/** A two-turn synthetic recall test detects gateways that silently ignore `conversation`. */
export async function probeConversations(
  fetch: PaperFetch,
  settings: PaperSettings,
  key: string,
  signal: AbortSignal
): Promise<Capability> {
  let id: string | undefined;
  try {
    let created: { id?: unknown };
    try {
      created = (await (
        await apiRequest(fetch, settings, key, "conversations", {}, signal)
      ).json()) as { id?: unknown };
    } catch (error) {
      if (signal.aborted) throw error;
      if ([404, 405, 501].includes((error as { status?: number }).status ?? 0)) return "no";
      throw error;
    }
    if (!remoteID(created.id)) return "unknown";
    id = created.id;
    const code = `paper-${Math.random().toString(36).slice(2, 12)}`;
    const ask = async (text: string) =>
      completeResponse(
        await (
          await apiRequest(
            fetch,
            settings,
            key,
            "responses",
            {
              model: settings.model,
              conversation: id,
              stream: false,
              input: [{ role: "user", content: text }]
            },
            signal
          )
        ).json()
      );
    await ask(`Remember this exact test token for the next turn: ${code}. Reply only OK.`);
    const answer = await ask("Return only the exact test token from my previous message.");
    return answer.text.trim() === code ? "yes" : "unknown";
  } finally {
    // This is only a generated probe conversation; never delete a user's paper conversation here.
    if (id) {
      const cleanup = new AbortController();
      const timer = setTimeout(() => {
        cleanup.abort();
      }, 5000);
      try {
        await apiRequest(
          fetch,
          settings,
          key,
          `conversations/${id}`,
          undefined,
          cleanup.signal,
          "DELETE"
        );
      } catch {
        /* A failed cleanup must not turn a successful capability check into a negative. */
      } finally {
        clearTimeout(timer);
      }
    }
  }
}
export async function probePaperConnection(
  fetch: PaperFetch,
  settings: PaperSettings,
  key: string,
  image: string,
  pdf: string,
  code: string,
  signal: AbortSignal,
  model?: PaperModel
): Promise<PaperConnectionProbe> {
  const conversations =
    settings.apiProtocol === "chat-completions" ||
    (settings.apiProtocol === "auto" && isOfficialDeepSeek(settings))
      ? isOfficialDeepSeek(settings)
        ? "no"
        : "unknown"
      : await probeConversations(fetch, settings, key, signal);
  if (settings.apiProtocol === "conversations" && conversations !== "yes")
    throw new PaperCompatibilityError();
  if (conversations !== "yes") {
    if (settings.apiProtocol === "auto" && conversations === "unknown")
      throw new PaperCompatibilityError();
    return {
      ...(await probePaperAPI(fetch, settings, key, image, pdf, code, signal, model)),
      conversations
    };
  }
  const inputChecks: PaperInputChecks = { text: { outcome: "passed" } };
  const caps: PaperConnectionProbe = {
    text: "yes",
    images: "unknown",
    pdf: "unknown",
    tools: "unknown",
    conversations,
    inputChecks
  };
  const run = async (kind: "images" | "pdf", content: unknown) => {
    try {
      const result = completeResponse(
        await (
          await apiRequest(
            fetch,
            settings,
            key,
            "responses",
            {
              model: settings.model,
              store: false,
              stream: false,
              input: [{ role: "user", content }]
            },
            signal
          )
        ).json()
      );
      caps[kind] = result.text.includes(code) ? "yes" : "unknown";
      inputChecks[kind] = { outcome: caps[kind] === "yes" ? "passed" : "mismatch" };
    } catch (error) {
      if (signal.aborted) throw error;
      caps[kind] = (error as { status?: number }).status === 415 ? "no" : "unknown";
      inputChecks[kind] = failedInputCheck(error);
    }
  };
  if (declaredInputs(settings, model).images === "no") caps.images = "no";
  else
    await run("images", [
      { type: "input_text", text: "Read the digits in this image. Reply with the digits only." },
      { type: "input_image", image_url: image }
    ]);
  if (usesLocalPDF(settings)) caps.pdf = "no";
  else
    await run("pdf", [
      { type: "input_text", text: "Read the digits in this PDF. Reply with the digits only." },
      { type: "input_file", filename: "capability-test.pdf", file_data: pdf }
    ]);
  return caps;
}
