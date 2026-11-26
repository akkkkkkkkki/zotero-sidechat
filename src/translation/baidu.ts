export type TranslationCredentials = { appid: string; key: string };
export type TranslationStore = {
  get(key: string): string | null;
  set(key: string, value: string): void;
};
export type TranslationResult = { text: string; cached: boolean };
const errors: Record<string, string> = {
  "52001": "翻译请求超时，请重试。",
  "52002": "百度服务暂时不可用，请稍后重试。",
  "52003": "APPID 无效，请检查翻译设置。",
  "54001": "签名验证失败，请检查 APPID 和 API Key。",
  "54003": "请求过于频繁，请稍后重试。",
  "54004": "百度账户额度或余额不足，请检查百度控制台。",
  "54005": "长文本请求过于频繁，请稍后重试。",
  "58000": "客户端 IP 不符合百度设置，请检查控制台。",
  "58002": "通用翻译服务尚未开通或已停用，请检查百度控制台。",
  "90107": "百度账号认证未通过或未生效，请检查控制台。"
};
export function createBaiduTranslator(deps: {
  store: TranslationStore;
  credentials: () => TranslationCredentials | null;
  md5: (text: string) => string;
  fetch: typeof fetch;
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
}) {
  const now = deps.now ?? Date.now;
  const sleep =
    deps.sleep ??
    ((ms: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      }));
  let queue = Promise.resolve(),
    lastRequest = -Infinity;
  const pending = new Map<string, Promise<TranslationResult>>();
  const month = () =>
    new Date(now()).toLocaleDateString("en-CA", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit"
    });
  const usageKey = (appid: string) => `usage.${deps.md5(appid)}.${month()}`;
  const limit = () => Math.max(0, Math.min(50000, Number(deps.store.get("limit") ?? 50000) || 0));
  const used = (appid: string) => Math.max(0, Number(deps.store.get(usageKey(appid))) || 0);
  const cache = new Map<string, string>();
  try {
    const saved: unknown = JSON.parse(deps.store.get("cache") ?? "[]");
    if (Array.isArray(saved))
      for (const item of saved.slice(-200)) {
        if (Array.isArray(item) && typeof item[0] === "string" && typeof item[1] === "string")
          cache.set(item[0], item[1]);
      }
  } catch {
    /* Invalid cache can be rebuilt from successful translations. */
  }
  const translate = (
    input: string,
    active: () => boolean = () => true
  ): Promise<TranslationResult> => {
    const text = input.trim();
    if (!text) return Promise.reject(new Error("请先选择需要翻译的内容。"));
    if (Array.from(text).length > 1000)
      return Promise.reject(new Error("一次最多翻译 1000 个字符，请缩短选段。"));
    const credentials = deps.credentials();
    if (!credentials) return Promise.reject(new Error("请先填写百度翻译 APPID 和 API Key。"));
    const cacheKey = deps.md5(`${credentials.appid}:nmt:auto:zh:${text}`);
    const cached = cache.get(cacheKey);
    if (cached !== undefined) return Promise.resolve({ text: cached, cached: true });
    const existing = pending.get(cacheKey);
    if (existing) return existing;
    const run = async (): Promise<TranslationResult> => {
      const delay = 1100 - (now() - lastRequest);
      if (delay > 0) await sleep(delay);
      if (!active()) throw new Error("已取消翻译。");
      const live = deps.credentials();
      if (live?.appid !== credentials.appid || live.key !== credentials.key)
        throw new Error("翻译设置已改变，请重试。");
      const count = Array.from(text).length,
        before = used(credentials.appid);
      if (before + count > limit())
        throw new Error("已达到本机本月翻译上限，暂停请求；缓存仍可使用。");
      const body = JSON.stringify({
        q: text,
        from: "auto",
        to: "zh",
        appid: credentials.appid,
        model_type: "nmt"
      });
      const controller = new AbortController();
      const timeout = setTimeout(() => {
        controller.abort();
      }, 15000);
      // Reserve before sending, including uncertain failures, so retries cannot bypass the limit.
      deps.store.set(usageKey(credentials.appid), String(before + count));
      lastRequest = now();
      try {
        const response = await deps.fetch("https://fanyi-api.baidu.com/ait/api/aiTextTranslate", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${credentials.key}`
          },
          body,
          signal: controller.signal,
          credentials: "omit",
          redirect: "error"
        });
        if (!response.ok)
          throw new Error(`翻译服务返回 HTTP ${String(response.status)}，请稍后重试。`);
        const data = (await response.json()) as {
          error_code?: string | number;
          trans_result?: { dst?: string }[];
        };
        if (data.error_code && String(data.error_code) !== "52000")
          throw new Error(
            errors[String(data.error_code)] ?? "百度翻译未成功，请检查服务状态和设置。"
          );
        if (
          !Array.isArray(data.trans_result) ||
          !data.trans_result.length ||
          data.trans_result.some((item) => typeof item.dst !== "string")
        )
          throw new Error("翻译服务返回了无效结果，请重试。");
        const translated = data.trans_result.map((item) => item.dst).join("\n");
        cache.set(cacheKey, translated);
        if (cache.size > 200) {
          const first = cache.keys().next().value;
          if (first !== undefined) cache.delete(first);
        }
        deps.store.set("cache", JSON.stringify([...cache]));
        return { text: translated, cached: false };
      } catch (error) {
        if (
          error instanceof Error &&
          /^(翻译服务|百度|签名|APPID|请求|客户端|通用|长文本)/u.test(error.message)
        )
          throw error;
        throw new Error(
          controller.signal.aborted ? "翻译超时，请重试。" : "无法连接百度翻译，请检查网络后重试。"
        );
      } finally {
        clearTimeout(timeout);
      }
    };
    const result = queue.then(run);
    queue = result.then(
      () => undefined,
      () => undefined
    );
    pending.set(cacheKey, result);
    void result
      .finally(() => {
        pending.delete(cacheKey);
      })
      .catch(() => undefined);
    return result;
  };
  return {
    translate,
    usage: () => ({ used: used(deps.credentials()?.appid ?? ""), limit: limit() })
  };
}
