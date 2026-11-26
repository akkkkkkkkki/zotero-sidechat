import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export const defaultPaperSessionsRoot = () =>
  join(homedir(), "Zotero", "ai-explain", "codex-paper-sessions");

const validCursor = (value) =>
  value === undefined ||
  (value !== null &&
    typeof value === "object" &&
    Number.isSafeInteger(value.count) &&
    value.count >= 0 &&
    typeof value.digest === "string" &&
    /^[a-f0-9]{64}$/u.test(value.digest));

/** IDs are hashed, never interpreted as paths. Only this plugin's isolated sessions are resumed. */
export async function openPaperSession(root, conversationId) {
  if (typeof conversationId !== "string" || !conversationId || conversationId.length > 512)
    throw new Error("论文聊天标识无效，请重新打开聊天。");
  const key = createHash("sha256").update(conversationId).digest("hex");
  const directory = join(root, key);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, "session.json");
  let state = null;
  try {
    state = JSON.parse(await readFile(path, "utf8"));
    if (
      state?.version !== 1 ||
      typeof state.threadId !== "string" ||
      typeof state.pdfFingerprint !== "string" ||
      !Number.isSafeInteger(state.turnCount) ||
      state.turnCount < 0 ||
      typeof state.pending !== "boolean" ||
      (state.lastRequestId !== undefined && typeof state.lastRequestId !== "string") ||
      (state.lastAnswer !== undefined && typeof state.lastAnswer !== "string") ||
      !validCursor(state.historyCursor) ||
      !validCursor(state.previousHistoryCursor)
    )
      throw new Error("invalid session");
  } catch (error) {
    if (error.code !== "ENOENT")
      throw new Error("论文会话记录损坏，未覆盖原记录。请新建 chat 后重试。");
  }
  return {
    directory: join(directory, "runtime"),
    state,
    async save(next) {
      const temp = `${path}.${randomUUID()}.tmp`;
      await writeFile(temp, JSON.stringify(next), { mode: 0o600 });
      await rename(temp, path);
      this.state = next;
    }
  };
}
