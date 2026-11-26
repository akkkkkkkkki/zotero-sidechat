import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createBaiduTranslator, type TranslationCredentials } from "../../src/translation/baidu.js";
function fixture() {
  const data = new Map<string, string>();
  const store = {
    get: (key: string) => data.get(key) ?? null,
    set: (key: string, value: string) => {
      data.set(key, value);
    }
  };
  let time = Date.UTC(2026, 9, 19),
    credentials: TranslationCredentials | null = { appid: "123456789", key: "test-only-key" };
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      new Response(JSON.stringify({ trans_result: [{ dst: "显著的" }] }), { status: 200 })
    );
  const deps = {
    store,
    credentials: () => credentials,
    fetch: fetcher,
    md5: (s: string) => createHash("md5").update(s).digest("hex"),
    now: () => time,
    sleep: vi.fn((ms: number) => {
      time += ms;
      return Promise.resolve();
    })
  };
  return {
    api: createBaiduTranslator(deps),
    deps,
    data,
    fetcher,
    setCredentials: (value: TranslationCredentials | null) => {
      credentials = value;
    },
    advance: (ms: number) => {
      time += ms;
    }
  };
}
describe("Baidu selection translation", () => {
  it("uses official bearer API with explicit nmt mode and caches without repeating requests", async () => {
    const f = fixture();
    const [a, b] = await Promise.all([f.api.translate("salient"), f.api.translate("salient")]);
    expect(a.text).toBe("显著的");
    expect(b.text).toBe(a.text);
    expect(f.fetcher).toHaveBeenCalledOnce();
    const [url, request] = f.fetcher.mock.calls[0] ?? [];
    expect(url).toBe("https://fanyi-api.baidu.com/ait/api/aiTextTranslate");
    expect(JSON.parse(typeof request?.body === "string" ? request.body : "{}")).toEqual({
      appid: "123456789",
      q: "salient",
      from: "auto",
      to: "zh",
      model_type: "nmt"
    });
    expect(request?.headers).toMatchObject({ Authorization: "Bearer test-only-key" });
    expect(request?.redirect).toBe("error");
    expect(f.api.usage().used).toBe(7);
    expect((await f.api.translate("salient")).cached).toBe(true);
    expect((await createBaiduTranslator(f.deps).translate("salient")).cached).toBe(true);
    expect(JSON.stringify([...f.data])).not.toContain("test-only-key");
  });
  it("enforces persistent budget before network calls and resets by calendar month", async () => {
    const f = fixture();
    f.deps.store.set("limit", "7");
    await f.api.translate("salient");
    await expect(f.api.translate("word")).rejects.toThrow("上限");
    expect(f.fetcher).toHaveBeenCalledOnce();
    expect((await f.api.translate("salient")).cached).toBe(true);
    f.advance(32 * 86400000);
    expect(f.api.usage().used).toBe(0);
  });
  it("does not send absent credentials, long text or abandoned selections", async () => {
    const f = fixture();
    await expect(f.api.translate("x".repeat(1001))).rejects.toThrow("1000");
    await expect(f.api.translate("gone", () => false)).rejects.toThrow("取消");
    f.setCredentials(null);
    await expect(f.api.translate("word")).rejects.toThrow("API Key");
    expect(f.fetcher).not.toHaveBeenCalled();
  });
  it("does not expose raw upstream error messages or cache failed translations", async () => {
    const f = fixture();
    f.fetcher.mockResolvedValue(
      new Response(JSON.stringify({ error_code: "54001", error_msg: "test-only-key secret" }))
    );
    await expect(f.api.translate("word")).rejects.toThrow("API Key");
    expect(f.data.get("cache")).toBeUndefined();
    f.fetcher.mockRejectedValue(new Error("test-only-key transport details"));
    await expect(f.api.translate("another")).rejects.toThrow("无法连接百度");
    expect(f.deps.sleep).toHaveBeenCalled();
  });
});
