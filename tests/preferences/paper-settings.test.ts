import { it, expect } from "vitest";
import {
  defaultPaperSettings,
  parsePaperSettings,
  apiBaseUrl
} from "../../src/preferences/paper-settings.js";
it("persists input check outcomes and rejects malformed diagnostics", () => {
  const settings = defaultPaperSettings("model");
  expect(
    parsePaperSettings(JSON.stringify({ ...settings, inputModalities: ["text", "image"] }), "model")
      .inputModalities
  ).toEqual(["text", "image"]);
  for (const inputModalities of [null, [], "image", [1], ["image", null]])
    expect(() =>
      parsePaperSettings(JSON.stringify({ ...settings, inputModalities }), "model")
    ).toThrow();
  const inputChecks = {
    text: { outcome: "passed" },
    pdf: { outcome: "request-failed", status: 400 }
  };
  expect(
    parsePaperSettings(JSON.stringify({ ...settings, inputChecks }), "model").inputChecks
  ).toEqual(inputChecks);
  for (const invalid of [
    null,
    [],
    { pdf: null },
    { tools: { outcome: "passed" } },
    { pdf: { outcome: "supported" } },
    { pdf: { outcome: "request-failed", status: 900 } }
  ])
    expect(() =>
      parsePaperSettings(JSON.stringify({ ...settings, inputChecks: invalid }), "model")
    ).toThrow();
});
it("defaults to global automatic reading and validates without silently replacing corrupt settings", () => {
  const settings = defaultPaperSettings("my-model");
  expect(parsePaperSettings(null, "my-model")).toEqual(settings);
  expect(
    parsePaperSettings(JSON.stringify({ ...settings, reading: "text" }), "fallback").reading
  ).toBe("text");
  for (const raw of ["null", "{}", JSON.stringify({ ...settings, reading: "wrong" })])
    expect(() => parsePaperSettings(raw, "model")).toThrow();
  for (const url of [
    "file:///private/file",
    "http://remote.test/v1",
    "https://user:key@example.test/v1", // pragma: allowlist secret — deliberately invalid fixture
    "https://example.test/v1?key=secret"
  ])
    expect(() => apiBaseUrl(url)).toThrow();
  expect(apiBaseUrl("http://127.0.0.1:8888/v1/")).toBe("http://127.0.0.1:8888/v1");
});

it("migrates existing global settings to automatic session detection", () => {
  const old = defaultPaperSettings("model");
  const { apiProtocol, conversationSupport, ...legacy } = old;
  expect(apiProtocol).toBe("auto");
  expect(conversationSupport).toBe("unknown");
  expect(parsePaperSettings(JSON.stringify(legacy), "model")).toMatchObject({
    apiProtocol: "auto",
    conversationSupport: "unknown"
  });
  expect(
    parsePaperSettings(
      JSON.stringify({
        ...legacy,
        provider: "compatible",
        capabilities: { text: "yes", images: "yes", pdf: "yes", tools: "yes" }
      }),
      "model"
    ).capabilities
  ).toEqual({ text: "unknown", images: "unknown", pdf: "unknown", tools: "unknown" });
  expect(() =>
    parsePaperSettings(JSON.stringify({ ...old, apiProtocol: "bad" }), "model")
  ).toThrow();
});

it("validates independent initial and follow-up allowances and migrates legacy choices", () => {
  const settings = defaultPaperSettings("model");
  expect(settings).toMatchObject({ initialPages: -1, pageBudget: 8 });
  const { initialPages, pageBudget, ...legacy } = settings;
  expect(initialPages).toBe(-1);
  expect(pageBudget).toBe(8);
  expect(parsePaperSettings(JSON.stringify({ ...legacy, reading: "text" }), "model")).toMatchObject(
    { initialPages: 0, pageBudget: 0 }
  );
  for (const pageBudget of [0, 1, 6, 15, 16])
    expect(
      parsePaperSettings(JSON.stringify({ ...settings, pageBudget }), "model").pageBudget
    ).toBe(pageBudget);
  for (const bad of [
    { initialPages: -2 },
    { initialPages: 41 },
    { initialPages: 1.5 },
    { pageBudget: -1 },
    { pageBudget: 1.5 },
    { pageBudget: "6" },
    { pageBudget: 17 },
    { pageBudget: 32 }
  ])
    expect(() => parsePaperSettings(JSON.stringify({ ...settings, ...bad }), "model")).toThrow();
});

it("preserves whether a capability check ran without inventing history for old settings", () => {
  const settings = defaultPaperSettings("model");
  for (const capabilityCheck of ["not-run", "completed", "incomplete"] as const) {
    expect(
      parsePaperSettings(JSON.stringify({ ...settings, capabilityCheck }), "model").capabilityCheck
    ).toBe(capabilityCheck);
  }
  expect(
    parsePaperSettings(JSON.stringify({ ...settings, capabilityCheck: undefined }), "model")
      .capabilityCheck
  ).toBeUndefined();
  expect(() =>
    parsePaperSettings(JSON.stringify({ ...settings, capabilityCheck: "bogus" }), "model")
  ).toThrow();
});
