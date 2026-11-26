import type { PaperChat } from "./paper-chat-store.js";
import type { PaperSettings } from "../preferences/paper-settings.js";

export function paperModelScope(settings?: PaperSettings): string | undefined {
  if (!settings) return undefined;
  return settings.provider === "codex"
    ? "codex"
    : `compatible:${settings.baseUrl.replace(/\/+$/u, "")}`;
}

/** Legacy overrides came from the Codex-only composer. Never apply them to an API. */
export function paperChatModel(
  chat: PaperChat | null | undefined,
  scope?: string
): { model?: string; effort?: string } {
  if (!chat || (scope && chat.modelScope !== scope && !(scope === "codex" && !chat.modelScope)))
    return {};
  return {
    ...(chat.model ? { model: chat.model } : {}),
    ...(chat.effort ? { effort: chat.effort } : {})
  };
}
