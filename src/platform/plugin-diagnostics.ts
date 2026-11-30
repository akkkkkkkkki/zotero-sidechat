/** Content-free diagnostics: only fixed event names and numeric/boolean fields are retained. */
const events = [
  "startup",
  "chat.start",
  "chat.done",
  "chat.failed",
  "chat.stopped",
  "chat.storage_failed",
  "note.request",
  "note.explicit",
  "note.inserted",
  "note.failed",
  "note.save_failed",
  "note.no_change",
  "note.no_target",
  "note.unregistered",
  "note.wrong_paper",
  "note.readonly",
  "note.deleted",
  "note.core_changed",
  "note.document_changed",
  "note.invalid_position",
  "note.selection_exception",
  "note.editor_probe"
] as const;
export type DiagnosticEvent = (typeof events)[number];
const fields = [
  "editorCount",
  "explicit",
  "hasActiveEditor",
  "hasCore",
  "hasSelection",
  "selectionInside",
  "documentFocused",
  "editorFocused",
  "position",
  "samePaper",
  "retry",
  "messageCount",
  "httpStatus",
  "imageCount"
] as const;
type Details = Partial<Record<(typeof fields)[number], number | boolean>>;
type Entry = { time: string; event: DiagnosticEvent; details: Details };
export type DiagnosticRecord = (event: DiagnosticEvent, details?: Details) => void;
export function createPluginDiagnostics(io?: {
  read(): Promise<string>;
  write(text: string): Promise<void>;
}) {
  let entries: Entry[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing = Promise.resolve();
  let writeFailed = false;
  const clean = (value: unknown): Entry | null => {
    if (!value || typeof value !== "object") return null;
    const v = value as Partial<Entry>;
    if (
      !v.event ||
      !events.includes(v.event) ||
      typeof v.time !== "string" ||
      !/^\d{4}-\d\d-\d\dT[\d:.]+Z$/u.test(v.time)
    )
      return null;
    const details: Details = {};
    for (const k of fields) {
      const x = v.details?.[k];
      if (typeof x === "boolean" || (typeof x === "number" && Number.isFinite(x))) details[k] = x;
    }
    return { time: v.time, event: v.event, details };
  };
  const ready = (async () => {
    if (!io) return;
    try {
      const text = await io.read();
      if (text.length > 250000) return;
      const data: unknown = JSON.parse(text);
      if (Array.isArray(data))
        entries = [
          ...data
            .slice(-300)
            .map(clean)
            .filter((x): x is Entry => x !== null),
          ...entries
        ].slice(-300);
    } catch {
      /* A missing or damaged log must not block the plugin. */
    }
  })();
  const flush = async (): Promise<void> => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    await ready;
    writing = writing.then(async () => {
      if (!io) return;
      try {
        await io.write(JSON.stringify(entries));
        writeFailed = false;
      } catch {
        writeFailed = true;
      }
    });
    await writing;
  };
  const record: DiagnosticRecord = (event, details = {}) => {
    const entry = clean({ time: new Date().toISOString(), event, details });
    if (!entry) return;
    entries.push(entry);
    entries = entries.slice(-300);
    timer ??= setTimeout(() => {
      void flush();
    }, 300);
  };
  return {
    record,
    flush,
    async clear() {
      await ready;
      entries = [];
      await flush();
      if (writeFailed) throw new Error("Could not clear diagnostic log");
    },
    async exportReport(version = "unknown") {
      await flush();
      return JSON.stringify(
        {
          schemaVersion: 1,
          build: "sidechat-diagnostics-20261130.1",
          zoteroVersion: /^[\w.+-]{1,40}$/u.test(version) ? version : "unknown",
          exportedAt: new Date().toISOString(),
          persistence: io ? (writeFailed ? "failed" : "ok") : "unavailable",
          events: entries
        },
        null,
        2
      );
    }
  };
}
