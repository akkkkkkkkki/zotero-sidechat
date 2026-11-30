import { describe, expect, it, vi, afterEach } from "vitest";
import { createPluginDiagnostics } from "../../src/platform/plugin-diagnostics.js";
afterEach(() => {
  vi.useRealTimers();
});
type Report = { events: { event: string; details: unknown }[]; persistence: string };
const reportOf = (s: string): Report => JSON.parse(s) as Report;
describe("content-free plugin diagnostics", () => {
  it("bounds and persists events across restarts without accepting arbitrary content", async () => {
    vi.useFakeTimers();
    let saved = "[]";
    const io = {
      read: () => Promise.resolve(saved),
      write: (text: string) => {
        saved = text;
        return Promise.resolve();
      }
    };
    const log = createPluginDiagnostics(io);
    for (let n = 0; n < 310; n++) log.record("note.editor_probe", { position: n });
    const untrusted: unknown = JSON.parse(
      '{"position":"private body","extra":"private","editorCount":2}'
    );
    log.record("note.no_target", untrusted as Parameters<typeof log.record>[1]);
    await log.flush();
    expect(JSON.parse(saved)).toHaveLength(300);
    expect(saved).not.toContain("private");
    const reopened = createPluginDiagnostics(io);
    const report = reportOf(await reopened.exportReport("9.0.1"));
    expect(report.events).toHaveLength(300);
    expect(report.events.at(-1)?.details).toEqual({ editorCount: 2 });
    await reopened.clear();
    expect(JSON.parse(saved)).toEqual([]);
  });
  it("filters old malformed logs and preserves events recorded while loading", async () => {
    vi.useFakeTimers();
    const log = createPluginDiagnostics({
      read: () =>
        Promise.resolve(
          JSON.stringify([
            {
              time: "2026-11-30T00:00:00.000Z",
              event: "note.no_target",
              details: { editorCount: 1, body: "private" }
            },
            { time: "private", event: "note.failed" }
          ])
        ),
      write: () => Promise.resolve()
    });
    log.record("startup");
    const result = await log.exportReport("private/path");
    expect(result).not.toContain("private");
    expect(reportOf(result).events.map((x: { event: string }) => x.event)).toEqual([
      "note.no_target",
      "startup"
    ]);
  });
  it("keeps logging usable when disk writes fail and reports that failure", async () => {
    vi.useFakeTimers();
    const log = createPluginDiagnostics({
      read: () => Promise.resolve("[]"),
      write: () => Promise.reject(new Error("secret path"))
    });
    log.record("note.failed");
    const result = await log.exportReport();
    expect(reportOf(result).persistence).toBe("failed");
    expect(result).not.toContain("secret path");
  });
});
