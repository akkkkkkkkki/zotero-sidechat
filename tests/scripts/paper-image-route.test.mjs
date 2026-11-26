import { afterEach, expect, it, vi } from "vitest";
import { createProxyServer } from "../../scripts/llm-proxy/server.mjs";
const proxies = [];
afterEach(async () => {
  await Promise.all(proxies.splice(0).map((p) => p.close()));
  vi.unstubAllEnvs();
});
async function fixture() {
  vi.stubEnv("LLM_PROXY_AUTH_TOKEN", "image-route-test");
  const runTurn = vi.fn(async ({ onEvent }) => {
    onEvent({ message: { content: "Seen" }, done: false });
    onEvent({ done: true });
  });
  const proxy = createProxyServer({ paperBackend: { runTurn } });
  proxies.push(proxy);
  const port = await proxy.listen(0);
  const post = (path, body, token = "image-route-test", origin) =>
    fetch(`http://127.0.0.1:${port}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(origin ? { Origin: origin } : {})
      },
      body: JSON.stringify(body)
    });
  return { runTurn, post };
}
it("passes only paper images through the scoped larger endpoint in streaming and non-streaming modes", async () => {
  const f = await fixture();
  const images = ["data:image/png;base64," + "A".repeat(1_100_000)];
  for (const stream of [true, false]) {
    const response = await f.post("/codex/api/paper-chat", {
      stream,
      messages: [{ role: "user", content: "Explain" }],
      paper_options: { images, requestId: "q" }
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Seen");
    expect(f.runTurn.mock.calls.at(-1)[0].images).toEqual(images);
  }
  const legacy = await f.post("/codex/api/chat", { messages: [], paper_options: { images } });
  expect(legacy.status).toBe(413);
  await legacy.text();
  const oversized = await f.post("/codex/api/paper-chat", {
    messages: [],
    paper_options: { images: ["A".repeat(8 * 1_048_576)] }
  });
  expect(oversized.status).toBe(413);
  await oversized.text();
});
it("retains authentication, origin checks and rejects large generic requests", async () => {
  const f = await fixture();
  for (const [body, token, origin, status] of [
    [{ messages: [] }, "image-route-test", undefined, 400],
    [{ messages: [], paper_options: {} }, "bad", undefined, 401],
    [{ messages: [], paper_options: {} }, "image-route-test", "https://untrusted.example", 403]
  ]) {
    const response = await f.post("/codex/api/paper-chat", body, token, origin);
    expect(response.status).toBe(status);
    await response.text();
  }
  expect(f.runTurn).not.toHaveBeenCalled();
});

it("protects the local PDF helper with the same bearer and origin policy", async () => {
  const f = await fixture();
  for (const [token, origin, status] of [
    ["bad", undefined, 401],
    ["image-route-test", "https://untrusted.example", 403]
  ]) {
    const response = await f.post(
      "/api/paper-document",
      { action: "file", path: "/paper.pdf" },
      token,
      origin
    );
    expect(response.status).toBe(status);
    await response.text();
  }
  const response = await f.post("/api/paper-document", { action: "file", path: "../../secret" });
  expect(response.status).toBe(400);
  expect(await response.text()).toContain("路径");
});

it("forwards initial material and follow-up budgets on both paper request routes", async () => {
  const f = await fixture();
  for (const route of ["/codex/api/chat", "/codex/api/paper-chat"]) {
    const response = await f.post(route, {
      messages: [{ role: "user", content: "Q" }],
      paper_options: {
        requestId: "q",
        initialPages: 3,
        pageBudget: 0,
        historyPath: "/Zotero/ai-explain/chats/1-PAPER001.json"
      }
    });
    expect(response.status).toBe(200);
    await response.text();
    expect(f.runTurn.mock.calls.at(-1)[0]).toMatchObject({
      initialPages: 3,
      pageBudget: 0,
      historyPath: "/Zotero/ai-explain/chats/1-PAPER001.json"
    });
  }
});
