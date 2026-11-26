/* @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  translationSelection,
  translationSettings,
  type TranslationUI
} from "../../src/ui/translation-view.js";
function fixture() {
  const data = new Map<string, string>();
  let credentials: { appid: string; key: string } | null = null;
  const api: TranslationUI = {
    store: {
      get: (key) => data.get(key) ?? null,
      set: (key, value) => {
        data.set(key, value);
      }
    },
    load: () => credentials,
    save: (value) => {
      credentials = value;
      return Promise.resolve();
    },
    translate: vi.fn().mockResolvedValue({ text: "显著的", cached: false }),
    test: vi.fn().mockResolvedValue({ text: "显著的", cached: false }),
    usage: () => ({ used: 0, limit: 50000 })
  };
  return api;
}
afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});
describe("selection translation UI", () => {
  it("saves API Key locally and allows a second save with a blank password field", async () => {
    const api = fixture(),
      root = translationSettings(document, api);
    document.body.append(root);
    const fields = root.querySelectorAll("input");
    const appid = fields[0],
      key = fields[1];
    if (!appid || !key) throw new Error("missing inputs");
    appid.value = "12345";
    key.value = "fake-key";
    root.querySelector<HTMLButtonElement>("[data-action=save-translation]")?.click();
    await vi.waitFor(() => {
      expect(root.querySelector("[role=alertdialog]")?.textContent).toContain("设置已保存");
    });
    expect(root.querySelector(".ts-test-row [role=status]")?.textContent).toBe("");
    root.querySelector<HTMLButtonElement>("[role=alertdialog] button")?.click();
    expect(root.querySelector("[role=alertdialog]")).toBeNull();
    expect(document.activeElement).toBe(root.querySelector("[data-action=save-translation]"));
    expect(key.type).toBe("password");
    expect(key.value).toBe("");
    expect(root.textContent).not.toContain("fake-key");
    root.querySelector<HTMLButtonElement>("[data-action=save-translation]")?.click();
    await vi.waitFor(() => {
      expect(root.querySelector("[role=alertdialog]")?.textContent).toContain("设置已保存");
    });
    expect(api.load()?.key).toBe("fake-key");
  });
  it("tests draft credentials without saving and reports results beside the interface button", async () => {
    const api = fixture();
    await api.save({ appid: "12345", key: "saved-key" });
    api.store.set("enabled", "false");
    const root = translationSettings(document, api);
    document.body.append(root);
    const appid = root.querySelector<HTMLInputElement>("[name=translationAppid]");
    const key = root.querySelector<HTMLInputElement>("[name=translationApiKey]");
    const button = root.querySelector<HTMLButtonElement>("[data-action=test-translation]");
    if (!appid || !key || !button) throw new Error("Missing controls");
    appid.value = "67890";
    key.value = "draft-key";
    expect(button.closest(".ts-connection")).not.toBeNull();
    expect(root.querySelector(".ts-footer")?.textContent).toBe("保存");
    button.click();
    await vi.waitFor(() => {
      expect(root.querySelector(".ts-test-row [role=status]")?.textContent).toContain("连接成功");
    });
    expect(api.test).toHaveBeenCalledWith({ appid: "67890", key: "draft-key" });
    expect(api.load()).toEqual({ appid: "12345", key: "saved-key" });
    expect(api.store.get("enabled")).toBe("false");
    expect(root.querySelector("[role=alertdialog]")).toBeNull();
    vi.mocked(api.test).mockRejectedValue(new Error("连接超时"));
    button.click();
    await vi.waitFor(() => {
      expect(root.querySelector(".ts-test-row [role=status]")?.textContent).toBe("连接超时");
    });
    expect(api.load()?.key).toBe("saved-key");
    appid.value = "12345";
    key.value = "";
    button.click();
    await vi.waitFor(() => {
      expect(api.test).toHaveBeenLastCalledWith({ appid: "12345", key: "saved-key" });
    });
  });
  it("automatically translates one word, but long selections require an explicit click", async () => {
    vi.useFakeTimers();
    const api = fixture();
    await api.save({ appid: "123", key: "fake" });
    const word = translationSelection(document, "salient", api, vi.fn(), () => true);
    document.body.append(word);
    await vi.advanceTimersByTimeAsync(350);
    expect(api.translate).toHaveBeenCalledOnce();
    expect(word.textContent).toContain("显著的");
    const phrase = translationSelection(document, "salient landmarks", api, vi.fn(), () => true);
    document.body.append(phrase);
    await vi.advanceTimersByTimeAsync(500);
    expect(api.translate).toHaveBeenCalledOnce();
    phrase.querySelector("button")?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.translate).toHaveBeenCalledTimes(2);
  });
  it("does not translate a dismissed popup, or when automatic lookup is disabled", async () => {
    vi.useFakeTimers();
    const api = fixture();
    await api.save({ appid: "123", key: "fake" });
    const root = translationSelection(document, "salient", api, vi.fn(), () => true);
    document.body.append(root);
    root.remove();
    await vi.advanceTimersByTimeAsync(500);
    expect(api.translate).not.toHaveBeenCalled();
    api.store.set("auto", "false");
    document.body.append(translationSelection(document, "test", api, vi.fn(), () => true));
    await vi.advanceTimersByTimeAsync(500);
    expect(api.translate).not.toHaveBeenCalled();
  });
});
