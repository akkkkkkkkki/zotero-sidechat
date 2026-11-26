import { apiBaseUrl, parsePaperSettings, type PaperSettings } from "./paper-settings.js";

type Evidence = Pick<
  PaperSettings,
  "capabilities" | "inputChecks" | "inputModalities" | "capabilityCheck"
>;
const evidence = (s: PaperSettings): Evidence => ({
  capabilities: { ...s.capabilities },
  inputChecks: s.inputChecks,
  inputModalities: s.inputModalities,
  ...(s.capabilityCheck ? { capabilityCheck: s.capabilityCheck } : {})
});

export function capabilityCacheKey(s: PaperSettings): string {
  return JSON.stringify([
    s.provider,
    s.provider === "codex" ? "local" : apiBaseUrl(s.baseUrl),
    s.model,
    s.provider === "codex" ? "local" : s.apiProtocol
  ]);
}

/** Failed transport checks do not erase previous positive or negative input evidence. */
export function preserveInputEvidence(previous: PaperSettings, next: PaperSettings): PaperSettings {
  const capabilities = { ...next.capabilities };
  if (capabilityCacheKey(previous) === capabilityCacheKey(next)) {
    for (const kind of ["text", "images", "pdf"] as const) {
      const check = next.inputChecks?.[kind];
      if (
        (!check || (check.outcome === "request-failed" && check.status !== 415)) &&
        capabilities[kind] === "unknown"
      )
        capabilities[kind] = previous.capabilities[kind];
    }
  }
  const inputChecks =
    capabilityCacheKey(previous) === capabilityCacheKey(next)
      ? { ...previous.inputChecks, ...next.inputChecks }
      : next.inputChecks;
  return {
    ...next,
    capabilities,
    ...(inputChecks && Object.keys(inputChecks).length ? { inputChecks } : {})
  };
}

export function createPaperCapabilityCache(io: { read(): unknown; write(raw: string): void }) {
  const read = (): Record<string, Evidence> => {
    try {
      const raw: unknown = io.read();
      const parsed: unknown = typeof raw === "string" ? JSON.parse(raw) : null;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, Evidence>)
        : {};
    } catch {
      return {};
    }
  };
  const restore = (settings: PaperSettings): PaperSettings => {
    const stored = read()[capabilityCacheKey(settings)];
    if (!stored) return settings;
    try {
      // Parse only the evidence fields; a corrupt cache must not change the endpoint or model.
      return parsePaperSettings(
        JSON.stringify({ ...settings, ...evidence(stored as PaperSettings) }),
        settings.model
      );
    } catch {
      return settings;
    }
  };
  return {
    restore,
    seed(settings: PaperSettings) {
      if (!read()[capabilityCacheKey(settings)]) this.remember(settings);
    },
    remember(settings: PaperSettings) {
      const next = preserveInputEvidence(restore(settings), settings);
      const entries = read(),
        key = capabilityCacheKey(settings);
      Reflect.deleteProperty(entries, key);
      entries[key] = evidence(next);
      io.write(JSON.stringify(Object.fromEntries(Object.entries(entries).slice(-200))));
      return next;
    },
    remove(settings: PaperSettings) {
      const entries = read();
      Reflect.deleteProperty(entries, capabilityCacheKey(settings));
      io.write(JSON.stringify(entries));
    },
    clearAddress(settings: PaperSettings) {
      const entries = read();
      for (const key of Object.keys(entries)) {
        try {
          const parts: unknown = JSON.parse(key);
          if (
            Array.isArray(parts) &&
            parts[0] === settings.provider &&
            parts[1] === apiBaseUrl(settings.baseUrl)
          )
            Reflect.deleteProperty(entries, key);
        } catch {
          Reflect.deleteProperty(entries, key);
        }
      }
      io.write(JSON.stringify(entries));
    }
  };
}
