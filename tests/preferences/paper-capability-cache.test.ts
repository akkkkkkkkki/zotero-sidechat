import { expect, it } from "vitest";
import { createPaperCapabilityCache } from "../../src/preferences/paper-capability-cache.js";
import { defaultPaperSettings, type PaperSettings } from "../../src/preferences/paper-settings.js";
import { resolveInputCapabilities } from "../../src/providers/paper-input-support.js";

const settings = (model: string): PaperSettings => ({
  ...defaultPaperSettings(model),
  provider: "compatible",
  baseUrl: "https://fixture.test/v1"
});
it("persists independent model evidence across restarts and isolates address, protocol and credential changes", () => {
  let raw: unknown;
  const io = {
    read: () => raw,
    write: (value: string) => {
      raw = value;
    }
  };
  const cache = createPaperCapabilityCache(io);
  const a = settings("A"),
    b = settings("B");
  cache.remember({
    ...a,
    capabilities: { ...a.capabilities, images: "yes" },
    inputChecks: { images: { outcome: "passed" } }
  });
  cache.remember({ ...b, capabilities: { ...b.capabilities, images: "no" } });
  const reopened = createPaperCapabilityCache(io);
  expect(reopened.restore(a).capabilities.images).toBe("yes");
  expect(reopened.restore(b).capabilities.images).toBe("no");
  expect(reopened.restore({ ...a, baseUrl: "https://other.test/v1" }).capabilities.images).toBe(
    "unknown"
  );
  expect(reopened.restore({ ...a, apiProtocol: "chat-completions" }).capabilities.images).toBe(
    "unknown"
  );
  reopened.clearAddress(a);
  expect(reopened.restore(a).capabilities.images).toBe("unknown");
  expect(reopened.restore(b).capabilities.images).toBe("unknown");
  raw = '{"broken":';
  expect(reopened.restore(a)).toEqual(a);
});

it("keeps real evidence after 429 but does not invent support when there was no prior evidence", () => {
  let raw: unknown;
  const cache = createPaperCapabilityCache({
    read: () => raw,
    write: (value) => {
      raw = value;
    }
  });
  const a = settings("A");
  cache.remember({
    ...a,
    capabilities: { ...a.capabilities, images: "yes" },
    inputChecks: { images: { outcome: "passed" } }
  });
  const limited = cache.remember({
    ...a,
    inputChecks: { images: { outcome: "request-failed", status: 429 } }
  });
  expect(limited.capabilities.images).toBe("yes");
  expect(limited.inputChecks?.images).toEqual({ outcome: "request-failed", status: 429 });
  expect(resolveInputCapabilities(limited).images).toBe("yes");
  const firstCheck = cache.remember({
    ...settings("new-model"),
    inputChecks: { images: { outcome: "request-failed", status: 429 } }
  });
  expect(resolveInputCapabilities(firstCheck).images).toBe("unknown");
  const failedBeforeImages = cache.remember({
    ...a,
    inputChecks: { text: { outcome: "request-failed", status: 429 } }
  });
  expect(failedBeforeImages.capabilities.images).toBe("yes");
  const rejected = cache.remember({
    ...a,
    capabilities: { ...a.capabilities, images: "no" },
    inputChecks: { images: { outcome: "request-failed", status: 415 } }
  });
  expect(rejected.capabilities.images).toBe("no");
});
