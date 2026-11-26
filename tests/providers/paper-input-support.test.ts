import { expect, it, vi } from "vitest";
import { defaultPaperSettings, type PaperSettings } from "../../src/preferences/paper-settings.js";
import { probePaperConnection } from "../../src/providers/paper-conversation-probe.js";
import {
  declaredInputs,
  resolveInputCapabilities
} from "../../src/providers/paper-input-support.js";

const settings = (model = "deepseek-flash"): PaperSettings => ({
  ...defaultPaperSettings(model),
  provider: "compatible",
  baseUrl: "https://api.deepseek.com"
});

it("checks Flash text and images without sending native PDFs, forced tools or conversation probes", async () => {
  const fetch = vi.fn(() =>
    Promise.resolve(Response.json({ choices: [{ message: { content: "123456" } }] }))
  );
  const result = await probePaperConnection(
    fetch,
    settings(),
    "test-key",
    "image",
    "pdf",
    "123456",
    new AbortController().signal
  );
  expect(result).toMatchObject({
    text: "yes",
    images: "yes",
    pdf: "no",
    conversations: "no",
    inputChecks: { text: { outcome: "passed" }, images: { outcome: "passed" } }
  });
  expect(result.inputChecks?.pdf).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(2);
  const requests = JSON.stringify(fetch.mock.calls);
  expect(requests).toContain("image_url");
  expect(requests).not.toContain("capability-test.pdf");
  expect(requests).not.toContain("tool_choice");
  expect(requests).not.toContain("/conversations");
});

it("does not spend image/PDF tests on a known text-only model, or after authentication fails", async () => {
  const fetch = vi.fn(() =>
    Promise.resolve(Response.json({ choices: [{ message: { content: "123456" } }] }))
  );
  const result = await probePaperConnection(
    fetch,
    settings("deepseek-v4-pro"),
    "",
    "image",
    "pdf",
    "123456",
    new AbortController().signal
  );
  expect(result.images).toBe("no");
  expect(fetch).toHaveBeenCalledTimes(1);
  fetch.mockClear();
  fetch.mockResolvedValue(new Response("do not expose key or provider body", { status: 401 }));
  const failed = await probePaperConnection(
    fetch,
    settings(),
    "",
    "image",
    "pdf",
    "123456",
    new AbortController().signal
  );
  expect(failed.inputChecks).toEqual({ text: { outcome: "request-failed", status: 401 } });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(failed)).not.toContain("provider body");
});

it("scopes declarations to the exact service/model and prefers current model metadata", () => {
  expect(declaredInputs(settings()).images).toBe("yes");
  expect(declaredInputs(settings("deepseek-v4-pro")).images).toBe("no");
  for (const baseUrl of [
    "https://gateway.test",
    "https://api.deepseek.com.evil.test",
    "https://api.deepseek.com/custom"
  ])
    expect(declaredInputs({ ...settings(), baseUrl })).toEqual({});
  expect(declaredInputs(settings("future-model"))).toEqual({});
  expect(declaredInputs({ ...settings(), inputModalities: ["text"] }).images).toBe("no");
  expect(
    declaredInputs({ ...settings("deepseek-v4-pro"), inputModalities: ["text", "image"] }).images
  ).toBe("yes");
  expect(
    declaredInputs(settings("deepseek-v4-pro"), {
      id: "deepseek-v4-pro",
      name: "Pro",
      efforts: [],
      defaultEffort: "default",
      vision: true,
      inputModalities: ["text", "image"]
    }).images
  ).toBe("yes");
  const failed: PaperSettings = { ...settings(), inputChecks: { images: { outcome: "mismatch" } } };
  expect(resolveInputCapabilities(failed).images).toBe("unknown");
});
