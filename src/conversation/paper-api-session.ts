/** Remote references are saved with the local chat, never credentials or remote reasoning. */
export type PaperAPISession = {
  version: 1;
  id: string;
  fingerprint: string;
  pending: boolean;
  lastRequestId?: string;
  lastAnswer?: string;
};
export function remoteID(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,256}$/u.test(value);
}
export function validPaperAPISession(value: unknown): value is PaperAPISession {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<PaperAPISession>;
  return (
    s.version === 1 &&
    remoteID(s.id) &&
    typeof s.fingerprint === "string" &&
    s.fingerprint.length > 0 &&
    typeof s.pending === "boolean" &&
    (s.lastRequestId === undefined || typeof s.lastRequestId === "string") &&
    (s.lastAnswer === undefined || typeof s.lastAnswer === "string")
  );
}
export type PaperAPISessionStore = {
  load(): PaperAPISession | undefined;
  save(state: PaperAPISession): Promise<void>;
};
